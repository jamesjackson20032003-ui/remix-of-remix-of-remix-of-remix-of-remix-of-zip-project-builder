// Boat crossings shared by divisions and leader legions: when water (sea, lakes or an unforded
// river) blocks the road, the unit sails to the reachable shore closest to its goal. Pure; no DOM.
import { flowPassable } from "./flow";
import { LAND } from "./terrain";
import type { GameState } from "./state";

/** Cells a boat can cross: sea, lakes and rivers without a ford. */
export const isWater = (s: GameState, c: number) =>
  c >= 0 && c < s.owner.length && (s.t.terrain[c] !== LAND || (!!s.t.river[c] && !s.t.ford[c]));

export interface Crossing { to: number; sea: number } // landing cell and the water cells sailed

let stamp = new Uint32Array(0), cost = new Int32Array(0), gen = 0;
let heapK = new Float64Array(1024), heapC = new Int32Array(1024);

/** Shore cell to land on when sailing from `from` toward `goal`, or null when no water leads closer.
 *  A* over connected water (seeded within `reach` cells of the start); each landing is scored by the
 *  water sailed plus three times the land still to walk, so boats land as close to the goal as the
 *  water allows. With `friendly`, any other shore costs `hostileCost` extra: troops land on own or
 *  allied coast whenever one comes close, and otherwise on the permitted shore closest to the goal. */
export function findCrossing(s: GameState, from: number, goal: number, canLand: (c: number) => boolean, reach = 3, budget = 250000,
  friendly?: (c: number) => boolean, hostileCost = 0): Crossing | null {
  if (from < 0 || goal < 0 || from === goal) return null;
  const w = s.t.w, n = s.owner.length;
  if (stamp.length !== n) { stamp = new Uint32Array(n); cost = new Int32Array(n); gen = 0; }
  if (++gen >= 0xffffffff) { stamp.fill(0); gen = 1; }
  const g = gen, gx = goal % w, gy = Math.floor(goal / w);
  const md = (c: number) => Math.abs((c % w) - gx) + Math.abs(Math.floor(c / w) - gy);
  let size = 0;
  const push = (k: number, c: number) => {
    if (size === heapK.length) { const k2 = new Float64Array(size * 2); k2.set(heapK); heapK = k2; const c2 = new Int32Array(size * 2); c2.set(heapC); heapC = c2; }
    let i = size++; heapK[i] = k; heapC[i] = c;
    while (i > 0) { const p = (i - 1) >> 1; if (heapK[p]! <= heapK[i]!) break; const tk = heapK[p]!; heapK[p] = heapK[i]!; heapK[i] = tk; const tc = heapC[p]!; heapC[p] = heapC[i]!; heapC[i] = tc; i = p; }
  };
  const pop = () => {
    const top = heapC[0]!; size--;
    if (size > 0) {
      heapK[0] = heapK[size]!; heapC[0] = heapC[size]!;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < size && heapK[l]! < heapK[m]!) m = l; if (r < size && heapK[r]! < heapK[m]!) m = r; if (m === i) break; const tk = heapK[m]!; heapK[m] = heapK[i]!; heapK[i] = tk; const tc = heapC[m]!; heapC[m] = heapC[i]!; heapC[i] = tc; i = m; }
    }
    return top;
  };
  const fx = from % w, fy = Math.floor(from / w);
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const d = Math.abs(dx) + Math.abs(dy), x = fx + dx, y = fy + dy;
    if (d > reach || x < 0 || x >= w || y < 0 || y >= s.t.h) continue;
    const c = y * w + x;
    if (!isWater(s, c)) continue;
    stamp[c] = g; cost[c] = d; push(d + md(c), c);
  }
  if (!size) return null;
  let best = -1, bestScore = Infinity, bestSea = 0;
  for (let k = 0; size > 0 && k < budget; k++) {
    const c = pop(), here = cost[c]!;
    if (here + md(c) >= bestScore) break; // nothing left can beat the best landing
    const x = c % w;
    for (let q = 0; q < 4; q++) {
      const nb = q === 0 ? (x > 0 ? c - 1 : -1) : q === 1 ? (x < w - 1 ? c + 1 : -1) : q === 2 ? c - w : c + w;
      if (nb < 0 || nb >= n) continue;
      if (isWater(s, nb)) {
        if (stamp[nb] === g && cost[nb]! <= here + 1) continue;
        stamp[nb] = g; cost[nb] = here + 1; push(here + 1 + md(nb), nb);
        continue;
      }
      if (!flowPassable(s, nb) || !canLand(nb)) continue;
      const score = here + 1 + md(nb) * 3 + (friendly && !friendly(nb) ? hostileCost : 0);
      if (score < bestScore) { bestScore = score; best = nb; bestSea = here + 1; }
    }
  }
  // A crossing must bring the unit closer to where it is going.
  if (best < 0 || best === from || md(best) >= md(from)) return null;
  return { to: best, sea: bestSea };
}
