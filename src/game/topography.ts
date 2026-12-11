import { LAND, type Terrain } from "./terrain";
import { biomeAt, BIOME_RGB } from './biomes';

type RGB = [number, number, number];

const cache = new WeakMap<Terrain, Float32Array>();
const noise = (x: number, y: number) => {
  const hash = (a: number, b: number) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const a = Math.floor(x), b = Math.floor(y);
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const u = smooth(x - a), v = smooth(y - b);
  return (hash(a, b) * (1 - u) + hash(a + 1, b) * u) * (1 - v) + (hash(a, b + 1) * (1 - u) + hash(a + 1, b + 1) * u) * v;
};

/** Visual elevation only. Historical ridges stay in their original geographic locations. */
export function elevation(t: Terrain): Float32Array {
  const hit = cache.get(t);
  if (hit) return hit;
  const out = new Float32Array(t.w * t.h);
  for (let i = 0; i < out.length; i++) {
    if (t.terrain[i] !== LAND || t.bridge?.[i]) continue;
    const x = i % t.w, y = Math.floor(i / t.w);
    const inland = Math.min(1, t.landDist[i] / 18);
    const rolling = noise(x / 24, y / 24) * 0.7 + noise(x / 8, y / 8) * 0.3;
    // Synthetic peaks only on image/procedural maps; do not invent Alps in historical lowlands.
    out[i] = t.mountain ? Math.min(1, t.mountain[i] / 255 + inland * rolling * 0.12) : inland * (0.1 + rolling * 0.75);
  }
  cache.set(t, out);
  return out;
}

/** Coalesce dirty tiles into rectangles, avoiding dozens of tiny GPU uploads per frame. */
export function dirtyTiles(cells: Iterable<number>, w: number, h: number, size = 32) {
  const columns = Math.ceil(w / size), rows = Math.ceil(h / size), keys = new Set<number>();
  for (const c of cells) if (c >= 0 && c < w * h) keys.add(Math.floor(c / w / size) * columns + Math.floor((c % w) / size));
  const used = new Set<number>(), out: { x: number; y: number; w: number; h: number }[] = [];
  for (const key of [...keys].sort((a, b) => a - b)) {
    if (used.has(key)) continue;
    const tx = key % columns, ty = Math.floor(key / columns);
    let tw = 1;
    while (tx + tw < columns && keys.has(key + tw) && !used.has(key + tw)) tw++;
    let th = 1;
    outer: while (ty + th < rows) {
      const row = key + th * columns;
      for (let x = 0; x < tw; x++) if (!keys.has(row + x) || used.has(row + x)) break outer;
      th++;
    }
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) used.add(key + y * columns + x);
    const x = tx * size, y = ty * size;
    out.push({ x, y, w: Math.min(tw * size, w - x), h: Math.min(th * size, h - y) });
  }
  return out;
}

/** Endian-safe pixel packer with clamped colour channels. */
const littleEndian = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;
const clampByte = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
export function packPixel(r: number, g: number, b: number) {
  r = clampByte(r); g = clampByte(g); b = clampByte(b);
  return littleEndian ? ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | 255) >>> 0;
}
const lerp = (a: RGB, b: RGB, f: number): RGB => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];

/** Terrain and biome view use the same reference-calibrated ecological geography. */
export function biomeColor(t: Terrain, i: number, height: number): RGB {
  let c: RGB = [...(BIOME_RGB[biomeAt(t,i)] ?? BIOME_RGB[0])];
  // High ground: rock, then snow caps.
  if (height > 0.3) c = lerp(c, [150, 146, 138], Math.min(1, (height - 0.3) / 0.35));
  if (height > 0.7) c = lerp(c, [240, 242, 244], Math.min(1, (height - 0.7) / 0.25));
  return c;
}
