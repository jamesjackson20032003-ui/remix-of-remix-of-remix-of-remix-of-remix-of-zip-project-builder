// Freeplay: real maps that start unclaimed. A handful of founders begin with the player, and new
// countries keep settling open land for as long as a viable, uncrowded site exists.
import { CONFIG } from "./config";
import { canAddCountry, chaosIdentity } from "./chaosIdentity";
import { distanceScale } from "./mapSize";
import { ensure } from "./treasury";
import type { EmpireDef, Personality } from "./scenarios";
import { LAND, type Terrain } from "./terrain";
import { claimDisk, msg, randomNames, type GameState } from "./state";

export const FREEPLAY = {
  every: 45, // days between settlement attempts
  maxAlive: 60, // living countries at once; keeps diplomacy and AI cost bounded
  minFounders: 4,
  maxFounders: 12,
  landPerFounder: 14000,
  buffer: 9, // cells (scaled with map size) that must be free of any country around a new capital
  minOpenLand: 40, // open land cells required inside that buffer, so nobody is born on a speck
  tries: 48,
};

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
function tint(random: () => number): [number, number, number] {
  const h = random() * 360, sat = 0.45 + random() * 0.35, l = 0.42 + random() * 0.2;
  const f = (n: number) => { const k = (n + h / 30) % 12, a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
const temper = (random: () => number): Personality => ({ aggression: 0.3 + random() * 0.6, expandBias: 0.3 + random() * 0.6, naval: 0.1 + random() * 0.5 });

/** Starting computer countries, scaled to how much land the map has. */
export function freeplayFounders(t: Terrain, random = Math.random): EmpireDef[] {
  const count = Math.max(FREEPLAY.minFounders, Math.min(FREEPLAY.maxFounders, Math.round(t.landCount / FREEPLAY.landPerFounder)));
  return randomNames(count).map((name) => ({ name, color: hex(...tint(random)), personality: temper(random) }));
}

/** Half the names come from the revolution flag library (with their flag); the rest stay generated. */
function identity(s: GameState, random: () => number): { name: string; flagPick?: string } {
  if (random() < 0.5) return chaosIdentity(s, undefined, random);
  const taken = new Set(s.empires.map((e) => e.name.toLocaleLowerCase()));
  for (const name of randomNames(12)) if (!taken.has(name.toLocaleLowerCase())) return { name };
  return chaosIdentity(s, undefined, random);
}

export function nameFreeplayFounders(s: GameState, random = Math.random) {
  for (const e of s.empires) {
    if (e.isPlayer || random() >= 0.5) continue;
    const id = chaosIdentity(s, undefined, random);
    e.name = id.name; e.flagIdentity = id.name;
    if (id.flagPick) e.flagPick = id.flagPick;
  }
}

const open = (s: GameState, c: number) => s.t.terrain[c] === LAND && s.owner[c] < 0 && !(s.t.river[c] && !s.t.ford[c]) && !s.missiles?.voidCells?.has(c);

/** A free capital site: open land with no country inside the buffer and enough open land around it. */
export function findSettlementSite(s: GameState, random = Math.random): number {
  const { w, h } = s.t, r = Math.round(FREEPLAY.buffer * distanceScale(w, h));
  for (let k = 0; k < FREEPLAY.tries; k++) {
    const x = Math.floor(random() * w), y = Math.floor(random() * h), c = y * w + x;
    if (!open(s, c)) continue;
    let land = 0, clear = true;
    for (let dy = -r; dy <= r && clear; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w || dx * dx + dy * dy > r * r) continue;
        const i = yy * w + xx;
        if (s.owner[i] >= 0) { clear = false; break; }
        if (s.t.terrain[i] === LAND) land++;
      }
    }
    if (clear && land >= FREEPLAY.minOpenLand) return c;
  }
  return -1;
}

/** Found one new computer country on open land. Returns its id, or -1 when no site or slot is free. */
export function settleCountry(s: GameState, random = Math.random): number {
  if (!canAddCountry(s) || s.empires.filter((e) => e.alive && e.cells > 0).length >= FREEPLAY.maxAlive) return -1;
  const cell = findSettlementSite(s, random);
  if (cell < 0) return -1;
  const id = s.empires.length, who = identity(s, random), peer = s.empires.find((e) => e.alive && e.popScale !== undefined);
  s.empires.push({
    id, name: who.name, flagIdentity: who.name, ...(who.flagPick ? { flagPick: who.flagPick } : {}),
    color: tint(random), troops: s.sc.startTroops, cells: 0, alive: true, isPlayer: false,
    personality: temper(random), nextThink: s.tick, reserveShare: CONFIG.reserveShare,
    ...(peer ? { populationCap: peer.populationCap ?? false, popScale: peer.popScale, populationSource: "Estimated" } : {}),
  });
  s.cultures?.core.push(-1);
  const capital = new Int32Array(id + 1).fill(-1);
  capital.set(s.capital);
  s.capital = capital;
  claimDisk(s, cell, id, 2);
  const e = s.empires[id]!;
  if (!e.cells) { e.alive = false; return -1; }
  s.capital[id] = cell;
  s.capitalCities[id] = { cell, name: `${e.name} capital`, x: cell % s.t.w + 0.5, y: Math.floor(cell / s.t.w) + 0.5 };
  e.homeBiome = s.demography?.biome[cell] ?? 0;
  s.capitalAt[cell] = id;
  ensure(s);
  msg(s, `${e.name} is founded on open land`);
  return id;
}

export function stepFreeplay(s: GameState, random = Math.random) {
  if (!s.sc.freeplay || s.tick % FREEPLAY.every !== 0) return;
  settleCountry(s, random);
}
