import type { GameState } from "./state";
import { CONFIG } from "./config";
import { commandMult } from "./leaders";
import { yearOf } from "./leaderNames";
import { constructionBlock, payConstruction } from "./goods";
import { msg } from "./state";
import { missileReach } from "./missiles";
import { recordMilitaryLoss } from "./demographics";

/** Air power: wings fly only from airports, scale with country size and era, and need fuel.
 * Each country may focus its air force on one patrol sector (a cell; the sector's owner is the patrolled enemy). */
export const AIR = { firstYear: 1914, jetYear: 1950, maxBonus: 0.25, patrolBonus: 0.4, spreadShare: 0.6, airportCost: 15, airportMax: 10, planesPerRunway: 5, raidEvery: 8, raidLoss: 0.05, airportSteel: 20, airportDollars: 60 };

export function airEra(year: number): number {
  if (year < AIR.firstYear) return 0;
  if (year < 1939) return 0.4; // biplanes
  if (year < AIR.jetYear) return 0.8; // WW2 propeller wings
  return 1; // jets
}
export const yearNow = (s: GameState) => yearOf(s.sc.startDate) + Math.floor(s.tick / 365);

/** Airports still on own land (captured airfields stop counting). */
export function airportsOf(s: GameState, id: number): number[] {
  const e = s.empires[id];
  return (e?.airports ?? []).filter((c) => s.owner[c] === id);
}

/** Aircraft a country can field: five per operational runway, nothing without one. */
export function planesOf(s: GameState, id: number): number {
  return airportsOf(s, id).length * AIR.planesPerRunway;
}

/** Air wings a country can keep aloft right now. */
export function airPower(s: GameState, id: number): number {
  const e = s.empires[id];
  if (!e || !e.alive || e.cells <= 0) return 0;
  const era = airEra(yearNow(s));
  if (era === 0 || s.goods.stock.fuel[id] === 0) return 0;
  const n = airportsOf(s, id).length;
  if (!n) return 0;
  return era * Math.sqrt(e.cells) * Math.min(1, 0.5 + 0.25 * n);
}

/** Share of a's wings over its front with b: full when patrolling b, reduced elsewhere while patrolling someone else. */
function focus(s: GameState, a: number, b: number): number {
  const p = s.empires[a]?.airPatrol;
  if (p === undefined || p < 0) return 1;
  return s.owner[p] === b ? 1 : AIR.spreadShare;
}

/** Attack multiplier of `a` against `b` from air superiority over their front (1 before aircraft). */
export function airMult(s: GameState, a: number, b: number): number {
  if (a < 0 || b < 0) return 1;
  const pa = airPower(s, a) * focus(s, a, b), pb = airPower(s, b) * focus(s, b, a);
  if (pa + pb <= 0) return 1;
  const p = s.empires[a]?.airPatrol, max = p !== undefined && p >= 0 && s.owner[p] === b ? AIR.patrolBonus : AIR.maxBonus;
  return 1 + max * (pa / (pa + pb) - 0.5) * 2;
}

/** Leader command plus air support — the attack multiplier the combat engines use. */
export function combatMult(s: GameState, a: number, b: number): number {
  return commandMult(s, a, b) * airMult(s, a, b);
}

/** Build an airport on `at` (any own land cell), or near the capital/cities when no cell is given. Returns the cell or an error message. */
export function buildAirport(s: GameState, id: number, at?: number): number | string {
  const e = s.empires[id];
  if (s.phase !== "play" || !e?.alive || e.cells <= 0) return "Game not running";
  if (airEra(yearNow(s)) === 0) return `Aircraft arrive in ${AIR.firstYear}`;
  const mine = airportsOf(s, id); e.airports = mine;
  if (mine.length >= AIR.airportMax) return `Max ${AIR.airportMax} airports`;
  if (e.troops < AIR.airportCost) return `Need ${(AIR.airportCost * 1000).toLocaleString("en-US")} troops`;
  const block = constructionBlock(s, id, AIR.airportSteel, AIR.airportDollars); if (block) return block;
  const w = s.t.w, n = s.owner.length;
  const inner = (c: number) => [c + 1, c - 1, c + w, c - w].every((d) => d >= 0 && d < n && s.owner[d] === id);
  const far = (c: number) => mine.every((m) => Math.abs((m % w) - (c % w)) + Math.abs(((m / w) | 0) - ((c / w) | 0)) > 12);
  const cities: number[] = [];
  if (s.capital[id] >= 0) cities.push(s.capital[id]);
  for (const c of s.importantCities[id] ?? []) cities.push(c.cell);
  let cell = -1;
  if (at !== undefined) {
    if (!(at >= 0 && at < n) || s.owner[at] !== id) return "Place the runway on your own land";
    if (mine.includes(at)) return "A runway is already there";
    cell = at;
  }
  if (at === undefined) for (const c of cities) { if (s.owner[c] !== id) continue; for (const d of [c + 2, c - 2, c + 2 * w, c - 2 * w, c]) if (d >= 0 && d < n && s.owner[d] === id && inner(d) && far(d)) { cell = d; break; } if (cell >= 0) break; }
  if (cell < 0 && at === undefined) for (let c = 0; c < n; c += 7) if (s.owner[c] === id && inner(c) && far(c)) { cell = c; break; }
  if (cell < 0) return "No land for an airport";
  e.airports = [...mine, cell];
  e.troops -= AIR.airportCost;
  payConstruction(s, id, AIR.airportSteel, AIR.airportDollars);
  msg(s, `${e.name} builds an airport`);
  return cell;
}

/** Focus the air force on the sector around `cell` (an enemy's land), or clear with -1. */
export function setAirPatrol(s: GameState, id: number, cell: number): string {
  const e = s.empires[id];
  if (!e?.alive) return "Game not running";
  if (cell < 0) { delete e.airPatrol; return "Air force on general cover"; }
  if (cell >= s.owner.length) return "Off the map";
  if (!airportsOf(s, id).length) return "Build an airport first";
  const o = s.owner[cell];
  if (o < 0 || o === id) return "Choose enemy land";
  e.airPatrol = cell;
  return `Air patrol over ${s.empires[o]?.name ?? "the front"}`;
}

/** Front-line cell of `b` that `a` bombs next: a division in contact (nearest the patrol sector when one is set), else a border cell. */
function raidTarget(s: GameState, a: number, b: number, turn: number): { cell: number; div?: NonNullable<GameState["tokens"]>["divisions"][number] } | null {
  const w = s.t.w, n = s.owner.length, pat = s.empires[a]?.airPatrol ?? -1;
  const dist = (c: number) => Math.abs((c % w) - (pat % w)) + Math.abs(Math.floor(c / w) - Math.floor(pat / w));
  const divs = (s.tokens?.divisions ?? []).filter((d) => d.empire === b && !d.ferry && d.strength > 0 && s.owner[d.cell] !== undefined);
  const front = divs.filter((d) => d.fighting), pool = front.length ? front : divs;
  if (pool.length) {
    let div = pool[(turn + a * 7 + b * 13) % pool.length]!;
    if (pat >= 0 && s.owner[pat] === b) for (const d of pool) if (dist(d.cell) < dist(div.cell)) div = d;
    return { cell: div.cell, div };
  }
  if (!s.flow?.ready) return null;
  const cells: number[] = [];
  for (let i = 0; i < s.flow.count && cells.length < 200; i++) {
    const c = s.flow.border[i] ?? -1;
    if (c < 0 || s.owner[c] !== b) continue;
    if ([c + 1, c - 1, c + w, c - w].some((d) => d >= 0 && d < n && s.owner[d] === a)) cells.push(c);
  }
  if (!cells.length) return null;
  let cell = cells[(turn + a * 7 + b * 13) % cells.length]!;
  if (pat >= 0 && s.owner[pat] === b) for (const c of cells) if (dist(c) < dist(cell)) cell = c;
  return { cell };
}

/** Bombing raids: every `raidEvery` days each air force at war bombs the enemy front line. The bomb lands like a
 * missile (same crater record and blast) and removes `raidLoss` of the struck division's troops from its real pool. */
export function airRaids(s: GameState) {
  if (s.phase !== "play" || s.tick % AIR.raidEvery !== 0 || !s.wars.size) return;
  const w = s.t.w, turn = Math.floor(s.tick / AIR.raidEvery);
  for (const key of s.wars.keys()) {
    const x = Math.floor(key / 4096), y = key % 4096;
    for (const [a, b] of [[x, y], [y, x]] as const) {
      const ea = s.empires[a], eb = s.empires[b];
      if (!ea?.alive || !eb?.alive || planesOf(s, a) <= 0 || airPower(s, a) <= 0) continue;
      const hit = raidTarget(s, a, b, turn);
      if (!hit) continue;
      const army = hit.div ? s.offensives.find((o) => o.id === hit.div!.army && o.from === b) : s.offensives.find((o) => o.from === b && o.target === a);
      const pool = army ?? eb;
      const loss = Math.min(pool.troops, hit.div ? hit.div.strength * AIR.raidLoss : army ? army.troops * AIR.raidLoss : eb.troops * AIR.raidLoss * 0.1);
      if (hit.div) hit.div.strength = Math.max(0, hit.div.strength - loss);
      pool.troops = Math.max(0, pool.troops - loss);
      recordMilitaryLoss(s, b, loss, a);
      const ms = (s.missiles ??= { inFlight: [], craters: [], nextId: 1, lastLaunch: new Map() });
      ms.craters.push({ cell: hit.cell, x: (hit.cell % w) + 0.5, y: Math.floor(hit.cell / w) + 0.5, radius: missileReach(s).craterRadius, owner: a, tick: s.tick, kind: "conventional" });
      ea.airRaid = hit.cell;
    }
  }
}
void CONFIG;
