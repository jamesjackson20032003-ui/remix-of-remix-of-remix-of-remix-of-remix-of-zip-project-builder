import { CONFIG } from "./config";
import { flowNeighbors, flowPassable } from "./flow";
import { canTransit, type GameState, type Offensive } from "./state";
import type { Depot } from "./tokenLogistics";

/** Deterministic hash noise so the random scatter is stable within a rebuild. */
const hash = (a: number, b: number) => ((Math.imul(a ^ Math.imul(b + 0x632be5ab, 0x9e3779b1), 0x85ebca6b) >>> 0) % 1000) / 1000;

/** A country fields about ten bases per 20% of the map it controls (always at least one). */
export function baseQuota(s: GameState, empire: number): number {
  return Math.max(1, Math.round((s.empires[empire]?.cells ?? 0) / Math.max(1, s.t.landCount) * CONFIG.tokens.basesPerShare));
}

/** Bases are dotted randomly over owned land, behind the front; existing bases never move, so a
 * new base appears for every new ~2% of the map taken and border jitter never removes one.
 * Only new bases are returned. */
export function placeBases(s: GameState, armies: Iterable<Offensive>, existing: Depot[] = []): Depot[] {
  const cfg = CONFIG.tokens, bases: Depot[] = [], taken: number[] = existing.map((b) => b.cell);
  const owned = new Map<number, number>();
  for (const b of existing) owned.set(b.empire, (owned.get(b.empire) ?? 0) + 1);
  const far = (c: number) => taken.every((q) => Math.abs(q % s.t.w - c % s.t.w) + Math.abs(Math.floor(q / s.t.w) - Math.floor(c / s.t.w)) >= cfg.baseSpacing);
  const list = [...armies]; // iterators are single-use: materialize before two passes
  for (const o of list) {
    if (!o.beachhead || o.origin < 0 || s.owner[o.origin] !== o.from || taken.includes(o.origin)) continue;
    bases.push({ cell: o.origin, empire: o.from, name: "Beachhead", reserve: 0, kind: "beachhead" });
    taken.push(o.origin);
    owned.set(o.from, (owned.get(o.from) ?? 0) + 1);
  }
  // Scatter random bases up to each country's quota, preferring cells away from the fighting.
  const empires = new Set<number>();
  for (const o of list) empires.add(o.from);
  for (const b of existing) empires.add(b.empire);
  for (const id of empires) {
    const e = s.empires[id];
    if (!e?.alive) continue;
    const quota = baseQuota(s, id);
    let count = owned.get(id) ?? 0;
    for (let attempt = 0; attempt < 400 && count < quota; attempt++) {
      const c = Math.floor(hash(id * 7919 + s.tick, attempt) * s.owner.length);
      if (!flowPassable(s, c) || s.owner[c] !== id || !far(c)) continue;
      // Behind the front: prefer cells with no hostile neighbor, but accept them when space is tight.
      const contested = flowNeighbors(s, c).some((n) => flowPassable(s, n) && s.owner[n] !== id && s.owner[n] >= 0);
      if (contested && attempt < 300) continue;
      bases.push({ cell: c, empire: id, name: "Military base", reserve: 0, kind: "base" }); taken.push(c); count++;
    }
  }
  return bases;
}

export interface Convoy { id: number; army: number; empire: number; division: number; base: number; cell: number; troops: number; route: number[]; cursor: number; repaths: number }

/** Advance a convoy along its route; returns false when hostile ground blocked it (interdicted). */
export function advanceConvoy(s: GameState, c: Convoy): boolean {
  const end = Math.min(c.route.length - 1, c.cursor + CONFIG.tokens.convoyCells);
  for (let i = c.cursor + 1; i <= end; i++) {
    const cell = c.route[i];
    if (!flowPassable(s, cell) || !canTransit(s, c.empire, s.owner[cell])) return false;
  }
  c.cursor = end; c.cell = c.route[end];
  return canTransit(s, c.empire, s.owner[c.cell]);
}
