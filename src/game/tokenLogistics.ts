import { CONFIG } from "./config";
import { areaScale } from "./mapSize";
import { flowPassable } from "./flow";
import { canTransit, type GameState } from "./state";

export interface Depot { cell: number; empire: number; name: string; reserve: number; kind?: "city" | "base" | "beachhead" }
export interface TokenSupply { depot: Int32Array; distance: Int32Array; toward: Int32Array; depots: Depot[]; tick: number }

/** Flood queue kept beside each result's grids so a recycled result brings its queue along. */
const queues = new WeakMap<Int32Array, Int32Array>();

/** Multi-source routes only cross the city's current holder's passable land. */
export function buildTokenSupply(s: GameState, extra: Depot[] = []): TokenSupply {
  const it = buildTokenSupplySteps(s, extra);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

/** Same flood as `buildTokenSupply`, pausing every 32k cells so it can span frames. */
export function* buildTokenSupplySteps(s: GameState, extra: Depot[] = [], recycle?: TokenSupply): Generator<void, TokenSupply> {
  const n = s.owner.length;
  // Big maps: reuse a retired result's grids instead of allocating four fresh full-map arrays per refresh.
  const reuse = recycle && recycle.depot.length === n ? recycle : undefined;
  const depot = reuse ? reuse.depot.fill(-1) : new Int32Array(n).fill(-1);
  const distance = reuse ? reuse.distance.fill(-1) : new Int32Array(n).fill(-1);
  const toward = reuse ? reuse.toward.fill(-1) : new Int32Array(n).fill(-1);
  const depots: Depot[] = [], seen = new Set<number>();
  const cities = [...s.capitalCities, ...s.importantCities.flat(), ...(s.towns ?? [])];
  for (const city of cities) {
    if (!city || seen.has(city.cell) || !flowPassable(s, city.cell)) continue;
    const empire = s.owner[city.cell];
    if (!s.empires[empire]?.alive) continue;
    seen.add(city.cell); depots.push({ cell: city.cell, empire, name: city.name, reserve: 0 });
  }
  for (const b of extra) {
    if (seen.has(b.cell) || s.owner[b.cell] !== b.empire || !flowPassable(s, b.cell)) continue;
    seen.add(b.cell); depots.push({ ...b });
  }
  // Generated starts and small test maps can lack named geographic metadata.
  for (const e of s.empires) {
    if (!e.alive || depots.some((d) => d.empire === e.id)) continue;
    const cell = s.capital[e.id];
    if (cell >= 0 && s.owner[cell] === e.id && flowPassable(s, cell) && !seen.has(cell)) {
      depots.push({ cell, empire: e.id, name: `${e.name} depot`, reserve: 0 }); seen.add(cell);
    }
  }
  let queue = reuse && queues.get(reuse.depot);
  if (!queue || queue.length !== n) queue = new Int32Array(n);
  queues.set(depot, queue);
  let head = 0, tail = 0;
  for (const d of depots) { queue[tail++] = d.cell; depot[d.cell] = d.cell; distance[d.cell] = 0; toward[d.cell] = d.cell; }
  // Hot flood over the whole map: inline neighbours and memoise the treaty check per
  // owner pair (same order and result as flowNeighbors + canTransit, no per-cell arrays).
  const owner = s.owner, w = s.t.w;
  const transit = new Map<number, boolean>();
  const allowed = (a: number, b: number) => {
    if (a < 0 || b < 0) return false;
    if (a === b) return true;
    const k = a * 4096 + b;
    let v = transit.get(k);
    if (v === undefined) { v = canTransit(s, a, b); transit.set(k, v); }
    return v;
  };
  while (head < tail) {
    if ((head & 32767) === 32767) yield;
    const c = queue[head++], x = c % w, from = owner[depot[c]], dist = distance[c] + 1, src = depot[c];
    for (let k = 0; k < 4; k++) {
      const next = k === 0 ? (x > 0 ? c - 1 : -1) : k === 1 ? (x < w - 1 ? c + 1 : -1) : k === 2 ? (c >= w ? c - w : -1) : (c + w < n ? c + w : -1);
      if (next < 0 || distance[next] >= 0 || !allowed(owner[next], from) || !flowPassable(s, next)) continue;
      depot[next] = src; distance[next] = dist; toward[next] = c; queue[tail++] = next;
    }
  }
  updateDepotReserves(s, depots);
  return { depot, distance, toward, depots, tick: s.tick };
}

/** Reserves are a view of existing empire troops, never an additional balance. */
export function updateDepotReserves(s: GameState, depots: Depot[]) {
  const counts = new Map<number, number>();
  for (const d of depots) counts.set(d.empire, (counts.get(d.empire) ?? 0) + 1);
  for (const d of depots) d.reserve = (s.empires[d.empire]?.troops ?? 0) / (counts.get(d.empire) ?? 1);
}

export function supplyStale(s: GameState, previous?: TokenSupply) {
  // The supply flood covers the whole grid: bigger maps refresh it less often (at most 4x) to keep each day's cost flat.
  return !previous || s.tick - previous.tick >= CONFIG.tokens.supplyEvery * Math.min(4, areaScale(s.t.w, s.t.h));
}

export function ensureTokenSupply(s: GameState, previous?: TokenSupply, extra: Depot[] = []) {
  return supplyStale(s, previous) ? buildTokenSupply(s, extra) : previous;
}