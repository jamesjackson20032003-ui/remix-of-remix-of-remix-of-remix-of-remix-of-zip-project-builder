import type { GameState } from '@/game/state';
import type { Terrain } from '@/game/terrain';
import type { CustomMapData } from '@/game/customMap';

type Grid = Int16Array | Int32Array | Uint8Array | Uint16Array | Uint32Array | Float32Array | Float64Array | Uint8ClampedArray;
type State = Record<string, unknown>;
export type Snapshot = { kind: 'snapshot'; seq: number; base: number; state: State; patches: Record<string, { indices: Uint32Array; values: ArrayLike<number> }>; terrain?: Terrain; map?: CustomMapData; screenTokens?: { garrisons: NonNullable<GameState['tokens']>['garrisons']; guards: NonNullable<GameState['tokens']>['guards'] } };
const isGrid = (value: unknown): value is Grid => ArrayBuffer.isView(value) && !(value instanceof DataView);
const isRecord = (value: unknown): value is State => !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
type ArrayDelta = { __arrayDelta: true; length: number; entries: State };
const isArrayDelta = (value: unknown): value is ArrayDelta => isRecord(value) && value['__arrayDelta'] === true && isRecord(value['entries']) && Number.isSafeInteger(value['length']);
function atPath(state: State, path: string): unknown {
  let value: unknown = state;
  for (const part of path.split('.')) {
    if (Array.isArray(value)) value = value[Number(part)];
    else if (isRecord(value)) value = value[part];
    else return undefined;
  }
  return value;
}
function merge(state: State, patch: State) {
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__removedKeys' && Array.isArray(value)) {
      for (const removed of value) if (typeof removed === 'string') delete state[removed];
      continue;
    }
    const old = state[key];
    if (isArrayDelta(value)) {
      const array = Array.isArray(old) ? old : [];
      merge(array as unknown as State, value.entries);
      array.length = value.length;
      state[key] = array;
    } else if (isRecord(value) && isRecord(old)) merge(old, value);
    else state[key] = value;
  }
}

/** The hot loop of every screen update, kept tiny and single-typed so the engine compiles it to plain memory compares. */
function nextDifference(a: Uint32Array, b: Uint32Array, from: number): number {
  for (let w = from, n = a.length; w < n; w++) if (a[w] !== b[w]) return w;
  return -1;
}

/** Nested simulation grids also use patches; metadata retains its original shape. */
export class SnapshotWriter {
  private seq = 0;
  private previous: State = {};
  private scratch = new Uint32Array(0);
  private wordViews = new WeakMap<Grid, Uint32Array>();
  /** Solo mirrors also need live population grids; network snapshots retain their established keyframe handling. */
  constructor(private readonly includeDemography = false, private readonly includeTokenCaches = false) {}
  private words(grid: Grid, length: number): Uint32Array {
    let view = this.wordViews.get(grid);
    if (!view || view.length !== length || view.buffer !== grid.buffer) {
      view = new Uint32Array(grid.buffer, grid.byteOffset, length);
      this.wordViews.set(grid, view);
    }
    return view;
  }
  /** Adopts `game` as the world the receiver already holds (it sent it): the next snapshot is a delta from it. */
  rebase(game: GameState) { this.next(game, false, true); this.seq = 1; }
  next(game: GameState, full = false, includeDemography = this.includeDemography): Snapshot {
    const { t: _t, sc: _sc, stamp: _stamp, stampN: _stampN, ...source } = game;
    if (!includeDemography) delete source.demography;
    // Border garrisons/guards are derived from state; receivers rebuild them locally (syncGarrisons).
    if (source.tokens && !this.includeTokenCaches) { const { garrisons: _g, guards: _gu, guardTick: _gt, garrisonTick: _gat, garrisonKey: _gk, aiNext: _ai, surge: _su, pocketTick: _pt, pockets: _pk, ...tokens } = source.tokens as typeof source.tokens & Record<string, unknown>; if (tokens.supply) { const { distance: _d, ...supply } = tokens.supply as typeof tokens.supply & Record<string, unknown>; (tokens as Record<string, unknown>)['supply'] = supply; } (source as State)['tokens'] = tokens; }
    const state: State = {}, patches: Snapshot['patches'] = {};
    const base = full || this.seq === 0 ? 0 : this.seq;
    const visit = (source: State, previous: State, output: State, prefix = '') => {
    if (base) {
      const removed = Object.keys(previous).filter(key => !(key in source) && (includeDemography || key !== 'demography'));
      if (removed.length) { output['__removedKeys'] = removed; for (const key of removed) delete previous[key]; }
    }
    for (const [key, value] of Object.entries(source)) {
      const old = previous[key], path = prefix + key;
      if (value === undefined) {
        if (base && key in previous) {
          const removed = output['__removedKeys'];
          if (Array.isArray(removed)) removed.push(key); else output['__removedKeys'] = [key];
        }
        delete previous[key];
        continue;
      }
      if (Array.isArray(value)) {
        // Route cells and other primitive lists need no per-cell objects or path strings.
        if (value.every(item => item === null || (typeof item !== 'object' && typeof item !== 'function'))) {
          let equal = base !== 0 && Array.isArray(old) && old.length === value.length;
          if (equal && Array.isArray(old)) for (let i = 0; i < value.length; i++) {
            if (!Object.is(value[i], old[i])) { equal = false; break; }
          }
          if (!equal) { output[key] = value; previous[key] = value.slice(); }
          continue;
        }
        const saved = Array.isArray(old) ? old : [];
        const entries: State = {};
        // Keep detached metadata, not references to live units: in-place movement must be detected.
        visit(value as unknown as State, saved as unknown as State, entries, `${path}.`);
        const changedLength = saved.length !== value.length;
        saved.length = value.length;
        previous[key] = saved;
        if (!base || !Array.isArray(old)) {
          const array: unknown[] = [];
          merge(array as unknown as State, entries);
          array.length = value.length;
          output[key] = array;
        } else if (changedLength || Object.keys(entries).length) {
          output[key] = { __arrayDelta: true, length: value.length, entries } satisfies ArrayDelta;
        }
        continue;
      }
      if (isRecord(value)) {
        const next: State = {}, saved = isRecord(old) ? old : {};
        visit(value, saved, next, `${path}.`);
        if (!base || !isRecord(old) || Object.keys(next).length) output[key] = next;
        previous[key] = saved;
        continue;
      }
      if (base && isGrid(value) && isGrid(old) && old.constructor === value.constructor && old.length === value.length) {
        // Past this many changes the whole grid is cheaper to send, so the scan stops there.
        const limit = Math.floor(value.byteLength / 12), n = value.length;
        if (this.scratch.length <= limit) this.scratch = new Uint32Array(limit + 1);
        const found = this.scratch;
        let count = 0;
        // Compare four bytes at a time through one fixed view type; only words that differ are inspected per element.
        const size = value.BYTES_PER_ELEMENT, words = value.byteOffset % 4 === 0 && old.byteOffset % 4 === 0 ? value.byteLength >>> 2 : 0;
        const a = words ? this.words(value, words) : this.scratch.subarray(0, 0), b = words ? this.words(old, words) : a;
        for (let w = nextDifference(a, b, 0); w >= 0; w = nextDifference(a, b, w + 1)) {
          const last = Math.min(n - 1, Math.floor((w * 4 + 3) / size));
          for (let i = Math.floor(w * 4 / size); i <= last; i++) if (value[i] !== old[i] && (count === 0 || found[count - 1] !== i)) found[count++] = i;
          if (count > limit - 4) { count = limit + 1; break; }
        }
        if (count <= limit) for (let i = Math.floor(words * 4 / size); i < n; i++) {
          if (value[i] !== old[i] && (count === 0 || found[count - 1] !== i)) found[count++] = i;
          if (count > limit) break;
        }
        if (count > limit) { output[key] = value; (old as Uint8Array).set(value as Uint8Array); }
        else if (count) {
          const indices = found.slice(0, count), values = new (value.constructor as Uint8ArrayConstructor)(count) as Grid;
          for (let k = 0; k < count; k++) { const i = indices[k] ?? 0, v = value[i] ?? 0; values[k] = v; old[i] = v; }
          patches[path] = { indices, values };
        }
        continue;
      }
      if (!base || !Object.is(value, old) || !(key in previous) || (value !== null && typeof value === 'object')) output[key] = value;
      previous[key] = isGrid(value) ? value.slice() : value;
    }
    };
    visit(source, this.previous, state);
    return { kind: 'snapshot', seq: ++this.seq, base, state, patches };
  }
}

export class SnapshotReader {
  private seq = 0;
  private state: State = {};
  get currentSeq() { return this.seq; }
  /** Seeds the reader from a freshly loaded keyframe so the next delta patches directly onto its grids. */
  seed(game: GameState, seq: number, withDemography = false) {
    const { t: _t, sc: _sc, stamp: _stamp, stampN: _stampN, demography, ...source } = game;
    this.state = withDemography && demography ? { ...source, demography } : { ...source };
    this.seq = seq;
  }
  apply(packet: Snapshot): State | null {
    if (!Number.isSafeInteger(packet.seq) || packet.seq <= this.seq) return null;
    if (packet.base !== 0 && packet.base !== this.seq) return null;
    if (packet.base === 0) this.state = { ...packet.state };
    else {
      // Validate every patch before touching the visible world.
      for (const [key, patch] of Object.entries(packet.patches)) {
        const grid = atPath(this.state, key);
        if (!isGrid(grid) || patch.indices.length !== patch.values.length) return null;
        for (const index of patch.indices) if (index >= grid.length) return null;
      }
      merge(this.state, packet.state);
      for (const [key, patch] of Object.entries(packet.patches)) {
        const grid = atPath(this.state, key);
        if (!isGrid(grid)) continue;
        for (let i = 0; i < patch.indices.length; i++) {
          const index = patch.indices[i], value = patch.values[i];
          if (index !== undefined && value !== undefined) grid[index] = value;
        }
      }
    }
    this.seq = packet.seq;
    return this.state;
  }
}

export function playerLabel(country: string, countryId: number, players: readonly { country_id: number | null; name: string }[]): string {
  const player = players.find(p => p.country_id === countryId);
  return player ? `${country} · ${player.name}` : country;
}