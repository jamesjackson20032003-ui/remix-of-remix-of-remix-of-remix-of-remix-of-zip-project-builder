import { compressSync, decompressSync, strToU8, strFromU8 } from 'fflate';

// Binary world packets: a small JSON skeleton plus the raw bytes of every grid, compressed once.
// Grids never pass through text (no base64), which is what made large maps slow to pack and unpack.
const constructors = { Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, Float32Array, Float64Array, Uint8ClampedArray };
type GridName = keyof typeof constructors;
const MAGIC = 0x4c475732; // "LGW2"

/** Long flat integer grids compress before gzip, reducing its working set. */
function packRuns(v: ArrayBufferView): Uint8Array | null {
  if (v.byteLength < 1024 || v instanceof Float32Array || v instanceof Float64Array || v instanceof DataView) return null;
  const grid = v as Int16Array, size = grid.BYTES_PER_ELEMENT;
  let runs = 0;
  for (let i = 0; i < grid.length; i++) if (i === 0 || grid[i] !== grid[i - 1]) {
    runs++;
    if (runs * (4 + size) + 4 >= v.byteLength / 2) return null;
  }
  if (runs * (4 + size) + 4 >= v.byteLength / 2) return null;
  const packed = new Uint8Array(4 + runs * (4 + size)), view = new DataView(packed.buffer);
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  view.setUint32(0, grid.length);
  let offset = 4;
  for (let start = 0; start < grid.length;) {
    let end = start + 1;
    while (end < grid.length && grid[end] === grid[start]) end++;
    view.setUint32(offset, end - start); offset += 4;
    packed.set(bytes.subarray(start * size, (start + 1) * size), offset); offset += size;
    start = end;
  }
  return packed;
}

export function encode(value: unknown): Uint8Array {
  const grids: Uint8Array[] = [];
  const json = strToU8(JSON.stringify(value, (_k, v) => {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
      const runs = packRuns(v);
      grids.push(runs ?? new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      return { __typed: v.constructor.name, i: grids.length - 1, ...(runs ? { runs: true } : {}) };
    }
    if (v instanceof Map) return { __map: [...v] };
    if (v instanceof Set) return { __set: [...v] };
    // Infinity and NaN have no JSON form; unlimited settings must survive the trip.
    if (typeof v === 'number' && !Number.isFinite(v)) return { __num: String(v) };
    return v;
  }));
  const header = 12 + grids.length * 4;
  const raw = new Uint8Array(header + json.length + grids.reduce((n, g) => n + g.length, 0));
  const view = new DataView(raw.buffer);
  view.setUint32(0, MAGIC); view.setUint32(4, json.length); view.setUint32(8, grids.length);
  grids.forEach((g, i) => view.setUint32(12 + i * 4, g.length));
  raw.set(json, header);
  let offset = header + json.length;
  for (const g of grids) { raw.set(g, offset); offset += g.length; }
  // Small deltas skip gzip: compression costs more latency than it saves bytes.
  return raw.length < 2048 ? raw : compressSync(raw, { level: 1 });
}

export function decode<T>(bytes: Uint8Array): T {
  const plain = bytes.length >= 12 && new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0) === MAGIC;
  const raw = plain ? bytes : decompressSync(bytes), view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw.length < 12 || view.getUint32(0) !== MAGIC) throw new Error('Unknown world packet');
  const jsonLength = view.getUint32(4), count = view.getUint32(8), header = 12 + count * 4;
  if (header + jsonLength > raw.length) throw new Error('Damaged world packet');
  const starts: number[] = [], lengths: number[] = [];
  let offset = header + jsonLength;
  for (let i = 0; i < count; i++) { const length = view.getUint32(12 + i * 4); starts.push(offset); lengths.push(length); offset += length; }
  if (offset !== raw.length) throw new Error('Damaged world packet');
  return JSON.parse(strFromU8(raw.subarray(header, header + jsonLength)), (_k, v) => {
    if (v && typeof v === 'object') {
      if (typeof v.__typed === 'string' && v.__typed in constructors) {
        const start = starts[v.i], length = lengths[v.i];
        if (start === undefined || length === undefined) throw new Error('Damaged world packet');
        if (v.runs === true) {
          const Kind = constructors[v.__typed as GridName], size = Kind.BYTES_PER_ELEMENT;
          if (length < 4 || (length - 4) % (4 + size) !== 0) throw new Error('Damaged grid runs');
          const packed = raw.subarray(start, start + length), runView = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
          const cells = runView.getUint32(0);
          // Bound allocation and validate the entire run list before expanding it.
          if (cells * size > 128 * 1024 * 1024) throw new Error('Grid runs too large');
          let total = 0;
          for (let offset = 4; offset < length; offset += 4 + size) {
            const count = runView.getUint32(offset);
            if (!count || total + count > cells) throw new Error('Damaged grid runs');
            total += count;
          }
          if (total !== cells) throw new Error('Damaged grid runs');
          const grid = new Kind(cells);
          let cursor = 0;
          for (let offset = 4; offset < length; offset += 4 + size) {
            const count = runView.getUint32(offset);
            const value = new Kind(packed.slice(offset + 4, offset + 4 + size).buffer)[0];
            if (value === undefined) throw new Error('Damaged grid runs');
            grid.fill(value, cursor, cursor + count); cursor += count;
          }
          return grid;
        }
        // A copy gives each grid its own correctly aligned memory.
        return new constructors[v.__typed as GridName](raw.slice(start, start + length).buffer);
      }
      if (v.__map) return new Map(v.__map);
      if (v.__set) return new Set(v.__set);
      if (typeof v.__num === 'string') return Number(v.__num);
    }
    return v;
  }) as T;
}
