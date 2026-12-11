import { roadCost } from "./customEditing";
// Leaders as units: every country's ruler marches with a Royal Guard legion and every
// star-ranked field marshal commands a corps legion. Legions stand on the map, march exactly
// like divisions (same weighted route search and pace), assault and take enemy land on their
// front like divisions, harden the ground around them and can be overrun — a destroyed legion means a fallen marshal or a royal succession. Pure simulation;
// drawing lives in leaderOverlay.ts.
import { biomeCombat, recordMilitaryLoss } from "./demographics";
import { LAND } from "./terrain";
import { distanceScale } from "./mapSize";
import { CONFIG } from "./config";
import { canTransit, capture, isAtWar, msg, sameRealm, type GameState } from "./state";
import { emitEvent } from "./events";
import { flowNeighbors, flowPassable, rebuildFlowBorder } from "./flow";
import { buildDefenderIndex, marchPath, styleFor, type DefenderIndex } from "./tokens";
import { warfareDefense } from "./warfare";
import { canTakeCity, cityDefense } from "./capitalBattles";
import { findCrossing, isWater } from "./crossings";
import { heirName, leadershipFor, yearOf } from "./leaderNames";
import { hasTrait, TRAIT_FX, type LeaderTrait } from "./leaderTraits";
import { repathInterval } from "./routeTiming";

/** Boats carrying a legion over water: it stays at `from` until it lands at `to` on tick `eta`. */
export interface Ferry { from: number; to: number; start: number; eta: number }

export type RulerStatus = "resident" | "traveling" | "fleeing" | "exiled" | "campaigning";

/** The troops that stay with a leader. A share of the national army, never extra soldiers. */
export interface Legion {
  strength: number;
  engaged: number; // last tick the legion fought; -1 never
}

export interface Ruler {
  name: string;
  title: string;
  cell: number; // where the ruler and the Royal Guard stand; -1 in exile
  city: number; // city the court resides in; -1 while marching or in exile
  dest: number; // destination cell while marching
  path: number[];
  step: number;
  status: RulerStatus;
  manual: boolean; // placed by the player: no automatic return to the capital
  front: number; // enemy the ruler personally campaigns against; -1 at court
  legion: Legion; // Royal Guard
  reign: number; // 1 for the starting ruler, counting up with every succession
  routed?: number | undefined; // tick the current road was planned
  ferry?: Ferry | undefined; // sailing over water like a division's temporary fleet
  stuck?: number | undefined; // days the legion made no progress toward its goal
  traits?: LeaderTrait[] | undefined; // personal traits; an heir starts without them
  size?: number | undefined; // map-maker Royal Guard size multiplier (1 = normal)
}

export interface Marshal {
  id: number;
  empire: number;
  name: string;
  stars: number; // 1..3
  xp: number;
  front: number; // enemy country this marshal commands against; -1 in reserve
  auto: boolean; // assignment follows the wars automatically
  cell: number; // where the corps stands; -1 while waiting for a city to muster in
  goal: number; // cell the corps marches to; -1 none
  path: number[];
  step: number;
  legion: Legion;
  routed?: number | undefined; // tick the current road was planned
  ferry?: Ferry | undefined; // sailing over water like a division's temporary fleet
  stuck?: number | undefined; // days the legion made no progress toward its goal
  traits?: LeaderTrait[] | undefined;
  size?: number | undefined; // map-maker corps size multiplier (1 = normal)
  stirner?: boolean | undefined; // Max Stirner: breaks free instead of falling
}

/** Max Stirner between masters: a wandering band that any country he passes through may hire. */
export interface Nomad {
  name: string; stars: number; xp: number; traits: LeaderTrait[];
  cell: number; goal: number; path: number[]; step: number;
  routed?: number | undefined; ferry?: Ferry | undefined; stuck?: number | undefined;
}
export interface StirnerState {
  rolled: boolean; // the once-per-game appearance roll has happened
  nomad: Nomad | null;
  pending: { empire: number; since: number } | null; // the player is being asked to hire him
  refused: Map<number, number>; // country -> first tick he may offer his services there again
}

export const STIRNER = {
  name: "Max Stirner",
  chance: 0.01, // chance per game that he serves one random country at the start
  stars: 2,
  traits: ["mightIsProperty", "statelessRaider"] as readonly LeaderTrait[],
  hireShare: 0.08, // hiring costs this share of the country's troops
  hireMin: 50,
  hiredShare: 0.6, // a freshly hired corps starts at this share of its full size
  aiHireChance: 0.04, // per day a computer country hires him while he crosses its land
  refuseCooldown: 150, // days before he offers again to a country that refused or lost him
  offerDays: 400, // the player's offer lapses after this many days unanswered
  wander: 30, // tiles (default map size) between his wandering goals
};
let stirnerThisSession = false;
/** Tests: allow another appearance in this page session. */
export function resetStirnerSession() { stirnerThisSession = false; }

export type LeaderRef = { kind: "ruler"; id: number } | { kind: "marshal"; id: number };

export interface LeaderState {
  rulers: (Ruler | null)[];
  marshals: Marshal[];
  bench: string[][]; // unused commander names per country, historical first
  nextId: number;
  gains: Map<number, number>; // attacker*4096+defender -> XP earned since the last award
  command: Float32Array; // n×n attack multipliers from leaders in position
  n: number;
  court: Set<number>; // city cells currently hosting a resident court
  spots: Map<number, number>; // attacker*4096+defender -> own border cell at the middle of that front
  slots: Map<number, number>; // marshal id -> own border cell its corps holds (marshals spread along a shared front)
  span: Map<number, number>; // marshal id -> half-width of its sector along the front, in cells
  guard: Map<number, number>; // cell -> defence multiplier from a legion standing on or beside it
  guardBy: Map<number, Legion>; // cell -> the legion holding it (for battle losses)
  xpPerCell: number;
  stirner?: StirnerState | undefined;
}

export const LEADERS = {
  starBonus: [0, 0.12, 0.22, 0.35] as readonly number[],
  starXp: [0, 0, 120, 400] as readonly number[], // XP needed to reach 2 and 3 stars
  courtDefense: 1.25, // defence multiplier of the city hosting the court
  courtRecruit: 1.1, // recruitment / growth while the court is resident
  maxMarshals: 5,
  threatRadius: 6, // cells (default map size) within which enemy land makes a court flee
  cityXp: 15,
  xpLandShare: 0.015, // conquering this share of the map's land earns 100 XP
  guardShare: 0.05, // Royal Guard size as a share of the national army
  corpsShare: 0.04, // corps size per marshal (grows 20% per star)
  minLegion: 5,
  refill: 0.03, // share of the missing troops replaced each quiet day
  positionRange: 4, // cells (default map size) from the front where a legion counts as in position
  rulerFrontBonus: 0.15, // extra attack and defence while the ruler leads at the front
  legionDefense: 0.4, // ground on and beside a full-strength legion defends this much better
  overrunLoss: 0.3, // share of the legion lost when the enemy overruns its position
  fallShare: 0.15, // a legion below this share of its full size is destroyed with its leader
  battleHit: 0.02, // attackers killed per legion soldier for each cell they take beside the legion
  battleLoss: 0.03, // share of a defending legion lost for each cell taken beside it
  assaultLoss: 0.01, // share of an attacking legion lost for each cell its side takes beside it
  heirGuard: 0.3, // an heir starts with this share of a full guard
  fallXp: 60, // renown for the commanders who destroy an enemy legion
  assaultMin: 0.3, // a legion below this share of its full size stops attacking and refills
};

const pk = (a: number, b: number) => a * 4096 + b;
const isPlayer = (s: GameState, id: number) => id === 0 && !s.spectator && !!s.empires[0]?.isPlayer;
const dist = (s: GameState, a: number, b: number) => Math.abs((a % s.t.w) - (b % s.t.w)) + Math.abs(Math.floor(a / s.t.w) - Math.floor(b / s.t.w));
const positionRange = (s: GameState) => Math.max(LEADERS.positionRange, Math.round(LEADERS.positionRange * distanceScale(s.t.w, s.t.h)));

export interface City { cell: number; name: string; capital: boolean }

/** Cities a country currently holds: its own capital first, then others by size. */
export function citiesOf(s: GameState, id: number): City[] {
  const out: City[] = [];
  const seen = new Set<number>();
  for (let founder = 0; founder < s.capital.length; founder++) {
    const cell = s.capital[founder];
    if (cell < 0 || s.owner[cell] !== id || seen.has(cell)) continue;
    seen.add(cell);
    out.push({ cell, name: s.capitalCities[founder]?.name ?? `${s.empires[founder]?.name ?? "Old"} capital`, capital: founder === id });
  }
  for (const list of s.importantCities) for (const c of list ?? []) {
    if (c.cell < 0 || s.owner[c.cell] !== id || seen.has(c.cell)) continue;
    seen.add(c.cell);
    out.push({ cell: c.cell, name: c.name, capital: false });
  }
  return out.sort((a, b) => Number(b.capital) - Number(a.capital));
}

export function cityName(s: GameState, cell: number): string {
  if (cell < 0) return "";
  const founder = s.capitalAt[cell];
  if (founder >= 0) return s.capitalCities[founder]?.name ?? `${s.empires[founder]?.name} capital`;
  for (const list of s.importantCities) for (const c of list ?? []) if (c.cell === cell) return c.name;
  return "the field";
}

function marshalTarget(s: GameState, cells: number): number {
  const share = cells / Math.max(1, s.t.landCount);
  if (share < 0.003) return 1;
  return Math.min(LEADERS.maxMarshals, 2 + Math.floor(share / 0.06));
}

// ---- Legion size ----

/** Full size of a leader's legion right now: a fixed share of the country's army. */
export function legionTarget(s: GameState, empire: number, ref: { kind: "ruler"; size?: number | undefined } | { kind: "marshal"; stars: number; size?: number | undefined }): number {
  const troops = Math.max(0, s.empires[empire]?.troops ?? 0);
  const share = ref.kind === "ruler" ? LEADERS.guardShare : LEADERS.corpsShare * (0.8 + 0.2 * ref.stars);
  return Math.max(LEADERS.minLegion, troops * share * (ref.size ?? 1));
}

const targetOf = (s: GameState, empire: number, m: Marshal | null) => legionTarget(s, empire, m ? { kind: "marshal", stars: m.stars, size: m.size } : { kind: "ruler", size: s.leaders?.rulers[empire]?.size });

/** Legion strength relative to its full size, 0..1. */
export function legionRatio(s: GameState, empire: number, m: Marshal | null, legion: Legion): number {
  return Math.max(0, Math.min(1, legion.strength / targetOf(s, empire, m)));
}

export function createLeaderState(s: GameState): LeaderState {
  const L: LeaderState = { rulers: [], marshals: [], bench: [], nextId: 1, gains: new Map(), command: new Float32Array(0), n: 0, court: new Set(), spots: new Map(), slots: new Map(), span: new Map(), guard: new Map(), guardBy: new Map(), xpPerCell: 100 / Math.max(1, s.t.landCount * LEADERS.xpLandShare),
    stirner: { rolled: false, nomad: null, pending: null, refused: new Map() } };
  syncEmpires(s, L);
  return L;
}

/** Gives new or revived countries a ruler, commissions marshals as countries grow and drops the dead. */
function syncEmpires(s: GameState, L: LeaderState) {
  const year = yearOf(s.sc.startDate);
  for (const e of s.empires) {
    if (!e.alive || e.cells <= 0) { L.rulers[e.id] = null; continue; }
    let fresh = false;
    const home = citiesOf(s, e.id)[0];
    if (!L.rulers[e.id]) {
      const lead = leadershipFor(e.flagIdentity ?? e.name, year, s.sc.id);
      const def = e.leaderDef;
      if (!L.bench[e.id]) { L.bench[e.id] = [...lead.marshals]; fresh = true; }
      const rd = fresh ? def?.ruler : undefined; // map-maker ruler only for the opening reign
      L.rulers[e.id] = {
        name: rd?.name ?? lead.ruler.name, title: rd?.title ?? lead.ruler.title, cell: home?.cell ?? -1, city: home?.cell ?? -1, dest: -1, path: [], step: 0,
        status: home ? "resident" : "exiled", manual: false, front: -1, reign: 1,
        traits: rd?.traits ? [...rd.traits] : undefined, size: def?.ruler?.size,
        legion: { strength: legionTarget(s, e.id, { kind: "ruler", size: def?.ruler?.size }), engaged: -1 },
      };
      if (fresh && def?.marshals?.length) {
        // The map maker's staff takes the field first, exactly as designed.
        for (const md of def.marshals.slice(0, LEADERS.maxMarshals)) {
          const stars = Math.max(1, Math.min(3, Math.round(md.stars)));
          L.marshals.push({
            id: L.nextId++, empire: e.id, name: md.name, stars, xp: LEADERS.starXp[stars] ?? 0, front: -1, auto: true,
            cell: home?.cell ?? -1, goal: -1, path: [], step: 0, traits: md.traits ? [...md.traits] : undefined, size: md.size,
            legion: { strength: legionTarget(s, e.id, { kind: "marshal", stars, size: md.size }), engaged: -1 },
            // A map maker may place Max Stirner himself; there is only ever one of him in a game.
            ...(md.stirner && !L.marshals.some((x) => x.stirner) && !L.stirner?.nomad ? { stirner: true } : {}),
          });
        }
      } else if (fresh && lead.historical) L.bench[e.id]!.unshift(""); // marker: first commission is renowned
    }
    const have = L.marshals.filter((m) => m.empire === e.id).length;
    const want = marshalTarget(s, e.cells);
    const designed = fresh && !!e.leaderDef?.marshals?.length; // a designed staff is not topped up at the start
    for (let k = have; k < want && (fresh ? !designed : k === have); k++) {
      const bench = (L.bench[e.id] ??= []);
      let renowned = false;
      if (bench[0] === "") { bench.shift(); renowned = true; }
      const name = bench.shift() ?? `Marshal ${L.nextId}`;
      const stars = renowned ? 2 : 1;
      L.marshals.push({
        id: L.nextId++, empire: e.id, name, stars, xp: renowned ? LEADERS.starXp[2]! : 0, front: -1, auto: true,
        cell: home?.cell ?? -1, goal: -1, path: [], step: 0,
        legion: { strength: legionTarget(s, e.id, { kind: "marshal", stars }) * (fresh ? 1 : 0.5), engaged: -1 },
      });
      if (!fresh && isPlayer(s, e.id)) msg(s, `${name} is commissioned as a field marshal and musters a corps`);
    }
    // Marshals without an army muster in the first city the country holds.
    if (home) for (const m of L.marshals) if (m.empire === e.id && m.cell < 0) { m.cell = home.cell; m.path = []; m.step = 0; }
  }
  // Max Stirner outlives the state he served.
  for (const m of [...L.marshals]) if (m.stirner && !s.empires[m.empire]?.alive) stirnerBreaksFree(s, L, m, -1);
  L.marshals = L.marshals.filter((m) => s.empires[m.empire]?.alive);
}

// ---- Routes ----

/** Road planned with the very same weighted march search divisions use (own, realm and allied ground),
 *  boat crossings included; legions land only on own or allied coast. */
export function troopRoute(s: GameState, empire: number, key: number, from: number, to: number): number[] {
  if (from < 0 || to < 0 || from === to) return [];
  return marchPath(s, from, to, styleFor(key), key, undefined, empire, {}).slice(1);
}
const rulerKey = (id: number) => 100000 + id;
type Traited = { traits?: readonly LeaderTrait[] | undefined } | null | undefined;
/** Whether a legion may stand on `c`: like a division, or — Stateless Raider — on any land not at war with it. */
const mayStand = (s: GameState, empire: number, c: number, unit?: Traited) => {
  const o = s.owner[c]!;
  if (canTransit(s, o, empire)) return true;
  return hasTrait(unit, "statelessRaider") && (o < 0 || !isAtWar(s, o, empire));
};

let orPrev = new Int32Array(0), orMark = new Int32Array(0), orStamp = 0;
/** Shortest walk over the land cells `ok` allows (any owner); ends at `to` or the reachable cell closest to it. */
export function openRoute(s: GameState, from: number, to: number, ok: (c: number) => boolean, limit = 400000): number[] {
  if (from < 0 || to < 0 || from === to) return [];
  const n = s.owner.length, w = s.t.w, tx = to % w, ty = Math.floor(to / w);
  if (orPrev.length !== n) { orPrev = new Int32Array(n); orMark = new Int32Array(n); orStamp = 0; }
  const stamp = ++orStamp, queue = [from];
  orMark[from] = stamp;
  let best = from, bestD = Math.abs(from % w - tx) + Math.abs(Math.floor(from / w) - ty);
  for (let qi = 0; qi < queue.length && queue.length < limit && best !== to; qi++) {
    for (const m of flowNeighbors(s, queue[qi]!)) {
      if (m < 0 || orMark[m] === stamp || !ok(m)) continue;
      orMark[m] = stamp; orPrev[m] = queue[qi]!;
      const d = Math.abs(m % w - tx) + Math.abs(Math.floor(m / w) - ty);
      if (d < bestD) { bestD = d; best = m; if (m === to) break; }
      queue.push(m);
    }
  }
  const path: number[] = [];
  for (let c = best; c !== from; c = orPrev[c]!) path.push(c);
  return path.reverse();
}
/** Road for one leader: the division route search, or — Stateless Raider — straight through neutral countries. */
function routeFor(s: GameState, empire: number, key: number, unit: Traited, from: number, to: number): number[] {
  if (!hasTrait(unit, "statelessRaider")) return troopRoute(s, empire, key, from, to);
  return openRoute(s, from, to, (c) => flowPassable(s, c) && mayStand(s, empire, c, unit));
}
const repathDue = (s: GameState, routed: number | undefined, key: number) => s.tick - (routed ?? -Infinity) >= repathInterval(CONFIG.tokens.pathEvery, key);
/** A legion may step onto a cell exactly when a division of its country could. */
const canStep = (s: GameState, empire: number, c: number, unit?: Traited) => flowPassable(s, c) && mayStand(s, empire, c, unit);
type Sailor = { cell: number; ferry?: Ferry | undefined; stuck?: number | undefined; traits?: readonly LeaderTrait[] | undefined };
const ferryDays = (unit: Sailor, d: number) => Math.ceil(CONFIG.tokens.ferrySlow * d * (hasTrait(unit, "amphibious") ? TRAIT_FX.amphibiousFerry : 1) / CONFIG.tokens.marchCells);
/** Blocked by water (sea, lake or river): board boats exactly like a division — double the marching
 *  time across — and land on the own or allied shore closest to the goal. */
function boardBoats(s: GameState, empire: number, unit: Sailor, goal: number, canLand: (c: number) => boolean = (c) => canStep(s, empire, c, unit)): boolean {
  const T = CONFIG.tokens, stuck = unit.stuck ?? 0;
  if (unit.ferry || goal < 0 || unit.cell < 0 || unit.cell === goal || stuck < T.ferryStuckTicks || stuck % T.ferryStuckTicks !== 0) return false;
  const x = findCrossing(s, unit.cell, goal, canLand);
  if (!x) return false;
  unit.ferry = { from: unit.cell, to: x.to, start: s.tick, eta: s.tick + ferryDays(unit, dist(s, unit.cell, x.to)) };
  unit.stuck = 0;
  return true;
}
/** The road reaches the shore: board boats over the water stretch ahead and land where the road resumes. */
function embark(s: GameState, unit: Sailor & { path: number[]; step: number }): boolean {
  let j = unit.step;
  while (j < unit.path.length && isWater(s, unit.path[j]!)) j++;
  if (j === unit.step || j >= unit.path.length) return false;
  unit.ferry = { from: unit.cell, to: unit.path[j]!, start: s.tick, eta: s.tick + ferryDays(unit, j - unit.step + 1) };
  unit.step = j + 1; unit.stuck = 0;
  return true;
}
/** Advances boats: "sea" while still sailing, "landed" on the day they reach the shore. */
function sail(s: GameState, unit: Sailor): "sea" | "landed" | "land" {
  const f = unit.ferry;
  if (!f) return "land";
  if (s.tick < f.eta) return "sea";
  unit.ferry = undefined; unit.cell = f.to; unit.stuck = 0;
  return "landed";
}
/** Whether boats could carry this country's legion from `from` closer to `to`. */
const canSail = (s: GameState, empire: number, from: number, to: number, unit?: Traited) => !!findCrossing(s, from, to, (c) => canStep(s, empire, c, unit));

/** Own cell touching `enemy`'s land. */
function touches(s: GameState, cell: number, enemy: number): boolean {
  for (const n of flowNeighbors(s, cell)) if (n >= 0 && s.owner[n] === enemy) return true;
  return false;
}

let bfsPrev = new Int32Array(0), bfsMark = new Int32Array(0), bfsStamp = 0;

/** Shortest road through the country's own land; falls back to sailing when cities lie on other shores. */
export function rulerRoute(s: GameState, id: number, from: number, to: number): number[] | null {
  if (from < 0 || to < 0) return null;
  if (from === to) return [];
  const n = s.owner.length, w = s.t.w;
  if (bfsPrev.length !== n) { bfsPrev = new Int32Array(n); bfsMark = new Int32Array(n); bfsStamp = 0; }
  for (const sea of [false, true]) {
    const stamp = ++bfsStamp;
    const queue = [from];
    bfsMark[from] = stamp;
    let found = false;
    for (let qi = 0; qi < queue.length && !found; qi++) {
      const c = queue[qi]!, x = c % w;
      const next = [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w];
      for (const m of next) {
        if (m < 0 || m >= n || bfsMark[m] === stamp) continue;
        if (s.t.terrain[m] === LAND ? s.owner[m] !== id : !sea) continue;
        bfsMark[m] = stamp; bfsPrev[m] = c;
        if (m === to) { found = true; break; }
        queue.push(m);
      }
    }
    if (found) {
      const path: number[] = [];
      for (let c = to; c !== from; c = bfsPrev[c]!) path.push(c);
      return path.reverse();
    }
  }
  return null;
}

/** Road over the country's own land to `to`, or — when it is cut off — to the reachable cell closest to it. */
export function landRoute(s: GameState, id: number, from: number, to: number): number[] {
  if (from < 0 || to < 0 || from === to) return [];
  const n = s.owner.length, w = s.t.w, tx = to % w, ty = Math.floor(to / w);
  if (bfsPrev.length !== n) { bfsPrev = new Int32Array(n); bfsMark = new Int32Array(n); bfsStamp = 0; }
  const stamp = ++bfsStamp;
  const queue = [from];
  bfsMark[from] = stamp;
  let best = from, bestD = Math.abs(from % w - tx) + Math.abs(Math.floor(from / w) - ty);
  for (let qi = 0; qi < queue.length && queue.length < 600000; qi++) {
    const c = queue[qi]!, x = c % w;
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w]) {
      if (m < 0 || m >= n || bfsMark[m] === stamp || s.t.terrain[m] !== LAND || s.owner[m] !== id) continue;
      bfsMark[m] = stamp; bfsPrev[m] = c;
      const d = Math.abs(m % w - tx) + Math.abs(Math.floor(m / w) - ty);
      if (d < bestD) { bestD = d; best = m; }
      if (m === to) { qi = queue.length; break; }
      queue.push(m);
    }
  }
  const path: number[] = [];
  for (let c = best; c !== from; c = bfsPrev[c]!) path.push(c);
  return path.reverse();
}

/** Nearest cell of the country's own land within `radius` steps (any terrain may be crossed). */
function nearestOwn(s: GameState, id: number, from: number, radius: number): number {
  const n = s.owner.length, w = s.t.w;
  if (bfsPrev.length !== n) { bfsPrev = new Int32Array(n); bfsMark = new Int32Array(n); bfsStamp = 0; }
  const stamp = ++bfsStamp;
  let layer = [from];
  bfsMark[from] = stamp;
  for (let d = 0; d < radius && layer.length; d++) {
    const next: number[] = [];
    for (const c of layer) {
      const x = c % w;
      for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c - w, c + w]) {
        if (m < 0 || m >= n || bfsMark[m] === stamp) continue;
        bfsMark[m] = stamp;
        if (s.t.terrain[m] === LAND && s.owner[m] === id) return m;
        next.push(m);
      }
    }
    layer = next;
  }
  return -1;
}

function warMap(s: GameState): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (const k of s.wars.keys()) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (!s.empires[a]?.alive || !s.empires[b]?.alive || !isAtWar(s, a, b)) continue;
    (out.get(a) ?? out.set(a, new Set()).get(a)!).add(b);
    (out.get(b) ?? out.set(b, new Set()).get(b)!).add(a);
  }
  return out;
}

// ---- Ruler court ----

/** Enemy land and sieges near a city; 0 means safe. */
export function threatAt(s: GameState, cell: number, enemies: Set<number> | undefined): number {
  let score = s.siegeAttacker[cell]! >= 0 && s.tick - s.siegeLast[cell]! < 20 ? 100 : 0;
  if (!enemies?.size) return score;
  const w = s.t.w, h = s.t.h, x0 = cell % w, y0 = Math.floor(cell / w);
  const r = Math.round(LEADERS.threatRadius * distanceScale(w, h)), step = r > 8 ? 2 : 1;
  for (let y = Math.max(0, y0 - r); y <= Math.min(h - 1, y0 + r); y += step)
    for (let x = Math.max(0, x0 - r); x <= Math.min(w - 1, x0 + r); x += step)
      if (enemies.has(s.owner[y * w + x]!)) score++;
  return score;
}

function safestCity(s: GameState, cities: City[], from: number, enemies: Set<number> | undefined): City | undefined {
  const w = s.t.w;
  let best: City | undefined, bestScore = Infinity;
  for (const c of cities) {
    const d = from >= 0 ? Math.hypot(c.cell % w - from % w, Math.floor(c.cell / w) - Math.floor(from / w)) : 0;
    const score = threatAt(s, c.cell, enemies) * 1000 + (c.capital ? 0 : 500) + d * 0.01;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}

function startJourney(s: GameState, id: number, r: Ruler, dest: number, status: RulerStatus): boolean {
  r.ferry = undefined; r.stuck = 0; // a new order cancels any crossing still waiting to sail
  // March like a division; only a court cut off from its city by water falls back to sailing.
  let path: number[] | null = routeFor(s, id, rulerKey(id), r, r.cell, dest);
  const reaches = path.length ? path[path.length - 1] === dest : r.cell === dest;
  if (!reaches && status !== "campaigning") path = rulerRoute(s, id, r.cell, dest);
  else if (!reaches && !path.length && !canSail(s, id, r.cell, dest, r)) path = null;
  if (!path) return false;
  r.routed = s.tick;
  r.path = path; r.step = 0; r.dest = dest; r.status = status; r.city = -1;
  if (status !== "campaigning") r.front = -1;
  if (!path.length && status !== "campaigning") settle(r, dest);
  return true;
}

function settle(r: Ruler, city: number) {
  r.ferry = undefined; r.stuck = 0;
  r.cell = city; r.city = city; r.dest = -1; r.path = []; r.step = 0; r.status = "resident"; r.front = -1;
}

function exile(s: GameState, id: number, r: Ruler) {
  if (r.status === "exiled") return;
  r.ferry = undefined;
  r.status = "exiled"; r.cell = -1; r.city = -1; r.dest = -1; r.path = []; r.step = 0; r.front = -1;
  if (isPlayer(s, id)) emitEvent(s, "leader", "Court in exile", `${r.title} ${r.name} has no city left and governs from exile`, [id]);
}

/** Send the court somewhere safe: march when a road exists, otherwise slip away by night. */
function flee(s: GameState, id: number, r: Ruler, enemies: Set<number> | undefined, exclude = -1) {
  const cities = citiesOf(s, id).filter((c) => c.cell !== exclude);
  const target = safestCity(s, cities, r.cell, enemies);
  if (!target) { exile(s, id, r); return; }
  const from = cityName(s, r.city >= 0 ? r.city : r.cell);
  if (!startJourney(s, id, r, target.cell, "fleeing")) settle(r, target.cell);
  r.manual = false;
  if (isPlayer(s, id)) msg(s, `${r.title} ${r.name} and the Royal Guard fall back from ${from} to ${target.name}`);
}

function moveRulers(s: GameState, L: LeaderState, wars: () => Map<number, Set<number>>) {
  L.rulers.forEach((r, id) => {
    if (!r || r.status === "exiled" || r.status === "resident") return;
    const speed = marchSpeed(s, r);
    const boats = sail(s, r);
    if (boats === "sea") return;
    if (boats === "landed") r.routed = undefined;
    const before = r.cell;
    // Campaigning rulers re-plan their road on the same schedule as divisions.
    if (r.status === "campaigning" && r.dest >= 0 && r.cell !== r.dest && (r.step >= r.path.length || repathDue(s, r.routed, rulerKey(id)))) {
      r.path = routeFor(s, id, rulerKey(id), r, r.cell, r.dest); r.step = 0; r.routed = s.tick;
    }
    for (let k = 0; k < speed && r.step < r.path.length;) {
      const next = r.path[r.step]!; k += roadCost(s.t.roads, next);
      if (isWater(s, next)) { if (embark(s, r)) return; break; }
      if (s.t.terrain[next] === LAND && !mayStand(s, id, next, r)) {
        if (r.status === "campaigning") { r.path = routeFor(s, id, rulerKey(id), r, r.cell, r.dest); r.step = 0; r.routed = s.tick; if (!r.path.length) return; continue; }
        flee(s, id, r, wars().get(id)); return;
      }
      r.cell = next; r.step++;
    }
    if (r.status === "campaigning") {
      r.stuck = r.cell !== before || r.cell === r.dest ? 0 : (r.stuck ?? 0) + 1;
      if (boardBoats(s, id, r, r.dest)) { r.path = []; r.step = 0; }
      return;
    }
    if (r.step < r.path.length) return;
    if (s.owner[r.dest] !== id) { flee(s, id, r, wars().get(id), r.dest); return; }
    const arrived = r.status === "traveling";
    settle(r, r.dest >= 0 ? r.dest : r.cell);
    if (arrived && isPlayer(s, id)) msg(s, `${r.title} ${r.name} holds court in ${cityName(s, r.city)}`);
  });
}

function guardRulers(s: GameState, L: LeaderState, wars: Map<number, Set<number>>) {
  L.rulers.forEach((r, id) => {
    if (!r) return;
    const enemies = wars.get(id);
    if (r.status === "exiled") {
      const target = safestCity(s, citiesOf(s, id), -1, enemies);
      if (!target) return;
      settle(r, target.cell);
      if (isPlayer(s, id)) msg(s, `${r.title} ${r.name} returns from exile to ${target.name}`);
      return;
    }
    if (r.status === "campaigning") {
      // The war is over: the ruler leads the guard home.
      if (r.front >= 0 && enemies?.has(r.front)) return;
      const home = safestCity(s, citiesOf(s, id), r.cell, enemies);
      if (!home) { exile(s, id, r); return; }
      if (!startJourney(s, id, r, home.cell, "traveling")) settle(r, home.cell);
      r.manual = false;
      if (isPlayer(s, id)) msg(s, `${r.title} ${r.name} leaves the front for ${home.name}`);
      return;
    }
    if (r.status !== "resident") return;
    const lost = s.owner[r.city] !== id;
    const here = lost ? Infinity : threatAt(s, r.city, enemies);
    if (lost || here > 0) {
      const cities = citiesOf(s, id).filter((c) => c.cell !== r.city);
      const target = safestCity(s, cities, r.cell, enemies);
      if (!target) { if (lost) exile(s, id, r); return; }
      if (!lost && threatAt(s, target.cell, enemies) >= here) return; // nowhere safer to go
      flee(s, id, r, enemies, r.city);
      return;
    }
    // Courts that fled return to the capital once it is safe again.
    const home = s.capital[id]!;
    if (!r.manual && s.tick % 50 === 0 && home >= 0 && r.city !== home && s.owner[home] === id && threatAt(s, home, enemies) === 0) {
      startJourney(s, id, r, home, "traveling");
    }
  });
}

/** Player order: move the court and its guard to one of the country's cities. */
export function orderRuler(s: GameState, id: number, cell: number): string {
  const r = s.leaders?.rulers[id];
  if (!r) return "This country has no ruler";
  if (r.status === "exiled") return `${r.title} ${r.name} is in exile`;
  const city = citiesOf(s, id).find((c) => c.cell === cell);
  if (!city) return "That city is not yours";
  if (r.status === "resident" && r.city === cell) return `${r.title} ${r.name} already holds court in ${city.name}`;
  if (!startJourney(s, id, r, cell, "traveling")) return `No safe road to ${city.name}`;
  r.manual = true;
  rebuildCourt(s, s.leaders!);
  return `${r.title} ${r.name} marches with the Royal Guard to ${city.name}`;
}

/** Player order: the ruler personally leads the Royal Guard to the front against `enemy`. */
export function orderRulerToFront(s: GameState, id: number, enemy: number): string {
  const L = s.leaders, r = L?.rulers[id];
  if (!L || !r) return "This country has no ruler";
  if (r.status === "exiled" || r.cell < 0) return `${r.title} ${r.name} is in exile`;
  const foe = s.empires[enemy];
  if (!foe || !warMap(s).get(id)?.has(enemy)) return `You are not at war with ${foe?.name ?? "them"}`;
  const prev = r.front;
  r.front = enemy;
  placeFronts(s, L);
  const spot = L.spots.get(pk(id, enemy));
  if (spot === undefined) { r.front = prev; return `No front line with ${foe.name} yet`; }
  if (!startJourney(s, id, r, spot, "campaigning")) { r.front = prev; placeFronts(s, L); return `No road to the ${foe.name} front`; }
  r.manual = true;
  rebuildCourt(s, L); rebuildCommand(s, L);
  return `${r.title} ${r.name} rides to the ${foe.name} front with the Royal Guard`;
}

// ---- Marshals ----

export function marshalBonus(m: Pick<Marshal, "stars">): number {
  return LEADERS.starBonus[m.stars] ?? 0;
}

export function nextStarXp(m: Marshal): number | null {
  return m.stars >= 3 ? null : LEADERS.starXp[m.stars + 1]!;
}

/** Cells a legion advances per day — the same pace as an ordinary division. */
export const marchSpeed = (s: GameState, unit?: Traited) => CONFIG.tokens.marchCells
  + (hasTrait(unit, "statelessRaider") ? TRAIT_FX.raiderSpeed : 0) + (hasTrait(unit, "blitz") && s.tick % 2 === 0 ? 1 : 0);

/** A legion standing within reach of the enemy's land on its front. */
export function inPosition(s: GameState, empire: number, front: number, cell: number): boolean {
  if (front < 0 || cell < 0 || s.owner[cell] !== empire) return false;
  const w = s.t.w, h = s.t.h, r = positionRange(s), x0 = cell % w, y0 = Math.floor(cell / w);
  for (let d = 1; d <= r; d++) {
    // Rings outward so a legion right on the line exits after a few cells.
    for (let y = Math.max(0, y0 - d); y <= Math.min(h - 1, y0 + d); y++) {
      if (y === y0 - d || y === y0 + d) {
        for (let x = Math.max(0, x0 - d); x <= Math.min(w - 1, x0 + d); x++) if (s.owner[y * w + x] === front) return true;
      } else {
        if (x0 - d >= 0 && s.owner[y * w + x0 - d] === front) return true;
        if (x0 + d < w && s.owner[y * w + x0 + d] === front) return true;
      }
    }
  }
  return false;
}

function routeMarshal(s: GameState, m: Marshal, goal: number) {
  m.goal = goal;
  if (goal < 0 || m.cell < 0) { m.path = []; m.step = 0; return; }
  m.path = routeFor(s, m.empire, m.id, m, m.cell, goal);
  m.step = 0;
  m.routed = s.tick;
}

/** Points every marshal's corps at its front, or home when it waits in reserve. */
function retarget(s: GameState, L: LeaderState) {
  for (const m of L.marshals) {
    if (m.cell < 0) continue;
    let goal = m.goal;
    if (m.front >= 0) goal = L.slots.get(m.id) ?? L.spots.get(pk(m.empire, m.front)) ?? m.goal;
    else if (m.auto) goal = citiesOf(s, m.empire)[0]?.cell ?? m.goal;
    if (goal < 0) continue;
    // Like a division, a corps keeps its goal while it still touches the enemy in its sector;
    // once the line moves on, it follows the front forward.
    if (m.front >= 0 && goal !== m.goal && m.goal >= 0 && s.owner[m.goal] === m.empire && dist(s, goal, m.goal) <= (L.span.get(m.id) ?? 0) && touches(s, m.goal, m.front)) goal = m.goal;
    if (goal === m.goal) continue;
    routeMarshal(s, m, goal);
  }
  L.rulers.forEach((r, id) => {
    if (!r || r.status !== "campaigning" || r.front < 0 || r.cell < 0) return;
    const spot = L.spots.get(pk(id, r.front));
    if (spot === undefined || spot === r.dest) return;
    if (s.owner[r.dest] === id && touches(s, r.dest, r.front)) return;
    r.dest = spot; r.path = routeFor(s, id, rulerKey(id), r, r.cell, spot); r.step = 0; r.routed = s.tick;
  });
}

function moveMarshals(s: GameState, L: LeaderState) {
  for (const m of L.marshals) {
    if (m.cell < 0) continue;
    const speed = marchSpeed(s, m);
    const boats = sail(s, m);
    if (boats === "sea") continue;
    if (boats === "landed") m.routed = undefined;
    const before = m.cell;
    // Same rhythm as a division: re-plan when the road runs out or every few days.
    if (m.goal >= 0 && m.cell !== m.goal && (m.step >= m.path.length || repathDue(s, m.routed, m.id))) routeMarshal(s, m, m.goal);
    for (let k = 0; k < speed && m.step < m.path.length;) {
      const next = m.path[m.step]!; k += roadCost(s.t.roads, next);
      if (isWater(s, next)) { embark(s, m); break; }
      if (!canStep(s, m.empire, next, m)) { routeMarshal(s, m, m.goal); continue; }
      m.cell = next; m.step++;
    }
    m.stuck = m.cell !== before || m.cell === m.goal || m.goal < 0 ? 0 : (m.stuck ?? 0) + 1;
    if (boardBoats(s, m.empire, m, m.goal)) { m.path = []; m.step = 0; }
  }
}

function autoAssign(s: GameState, L: LeaderState, wars: Map<number, Set<number>>) {
  const byEmpire = new Map<number, Marshal[]>();
  for (const m of L.marshals) (byEmpire.get(m.empire) ?? byEmpire.set(m.empire, []).get(m.empire)!).push(m);
  for (const [a, list] of byEmpire) {
    const autos = list.filter((m) => m.auto);
    if (!autos.length) continue;
    const enemies = wars.get(a);
    const covered = new Set(list.filter((m) => !m.auto && m.front >= 0).map((m) => m.front));
    const open = [...(enemies ?? [])].sort((x, y) => (s.empires[y]?.cells ?? 0) - (s.empires[x]?.cells ?? 0));
    const count = new Map<number, number>();
    const bump = (b: number, d: number) => count.set(b, (count.get(b) ?? 0) + d);
    for (const b of covered) bump(b, 1);
    // Corps already on a live front stay there.
    for (const m of autos) {
      if (m.front < 0 || !enemies?.has(m.front)) m.front = -1;
      else bump(m.front, 1);
    }
    const best = (x: Marshal, y: Marshal) => y.stars - x.stars || y.xp - x.xp;
    for (const b of open) {
      if ((count.get(b) ?? 0) > 0) continue;
      // An idle marshal takes the uncovered front, or one of two sharing a front moves over.
      let pick: Marshal | undefined = autos.filter((m) => m.front < 0).sort(best)[0];
      if (!pick) pick = autos.filter((m) => m.front >= 0 && (count.get(m.front) ?? 0) >= 2).sort(best).pop();
      if (!pick) break;
      if (pick.front >= 0) bump(pick.front, -1);
      pick.front = b; count.set(b, 1);
    }
    // Spare corps reinforce the biggest fronts so no marshal sits idle during a war.
    for (const m of autos) {
      if (m.front >= 0 || !open.length) continue;
      const b = open.reduce((x, y) => ((count.get(y) ?? 0) < (count.get(x) ?? 0) ? y : x));
      m.front = b; count.set(b, (count.get(b) ?? 0) + 1);
    }
  }
}

function awardXp(s: GameState, L: LeaderState) {
  if (!L.gains.size) return;
  const sharers = new Map<number, number>();
  for (const m of L.marshals) if (m.front >= 0 && inPosition(s, m.empire, m.front, m.cell)) sharers.set(pk(m.empire, m.front), (sharers.get(pk(m.empire, m.front)) ?? 0) + 1);
  for (const m of L.marshals) {
    if (m.front < 0) continue;
    const k = pk(m.empire, m.front);
    if (!sharers.has(k) || !inPosition(s, m.empire, m.front, m.cell)) continue;
    const xp = (L.gains.get(k) ?? 0) / sharers.get(k)!;
    if (xp <= 0) continue;
    m.xp += xp;
    while (m.stars < 3 && m.xp >= LEADERS.starXp[m.stars + 1]!) {
      m.stars++;
      if (isPlayer(s, m.empire)) {
        const text = `${m.name} earns a ${m.stars === 2 ? "second" : "third"} star`;
        msg(s, text);
        emitEvent(s, "leader", "Marshal promoted", `${text} — +${Math.round((LEADERS.starBonus[m.stars] ?? 0) * 100)}% on the front their corps holds`, [m.empire]);
      }
    }
  }
  L.gains.clear();
}

function rebuildCommand(s: GameState, L: LeaderState) {
  const n = s.empires.length;
  if (L.command.length !== n * n) L.command = new Float32Array(n * n);
  L.command.fill(1);
  L.n = n;
  for (const m of L.marshals) {
    if (m.front < 0 || m.empire >= n || m.front >= n || !inPosition(s, m.empire, m.front, m.cell)) continue;
    const mult = 1 + marshalBonus(m) * (0.4 + 0.6 * legionRatio(s, m.empire, m, m.legion));
    const i = m.empire * n + m.front;
    if (mult > L.command[i]!) L.command[i] = mult;
  }
  L.rulers.forEach((r, id) => {
    if (!r || r.status !== "campaigning" || r.front < 0 || id >= n || r.front >= n || !inPosition(s, id, r.front, r.cell)) return;
    const i = id * n + r.front;
    L.command[i] = L.command[i]! * (1 + LEADERS.rulerFrontBonus * (0.4 + 0.6 * legionRatio(s, id, null, r.legion)));
  });
}

function rebuildCourt(s: GameState, L: LeaderState) {
  L.court.clear();
  L.rulers.forEach((r, id) => { if (r?.status === "resident" && r.city >= 0 && s.owner[r.city] === id) L.court.add(r.city); });
}

/** Own border cell on each commanded front where its legions take position (closest to the front's centre). */
function placeFronts(s: GameState, L: LeaderState) {
  const wanted = new Set<number>();
  for (const m of L.marshals) if (m.front >= 0) wanted.add(pk(m.empire, m.front));
  L.rulers.forEach((r, id) => { if (r && r.front >= 0) wanted.add(pk(id, r.front)); });
  L.spots.clear(); L.slots.clear(); L.span.clear();
  if (!wanted.size) return;
  if (!s.flow.ready) rebuildFlowBorder(s);
  const w = s.t.w, n = s.owner.length, f = s.flow;
  const pairAt = (c: number): number => {
    const x = s.owner[c]!;
    if (x < 0) return -1;
    const cx = c % w;
    for (const m of [cx > 0 ? c - 1 : -1, cx < w - 1 ? c + 1 : -1, c - w, c + w]) {
      if (m < 0 || m >= n) continue;
      const y = s.owner[m]!;
      if (y >= 0 && y !== x && wanted.has(pk(x, y))) return pk(x, y);
    }
    return -1;
  };
  const acc = new Map<number, [number, number, number]>();
  for (let k = 0; k < f.count; k++) {
    const c = f.border[k]!, key = pairAt(c);
    if (key < 0) continue;
    const a = acc.get(key) ?? acc.set(key, [0, 0, 0]).get(key)!;
    a[0] += c % w; a[1] += Math.floor(c / w); a[2]++;
  }
  const best = new Map<number, number>();
  const line = new Map<number, number[]>();
  for (let k = 0; k < f.count; k++) {
    const c = f.border[k]!, key = pairAt(c);
    const a = key >= 0 ? acc.get(key) : undefined;
    if (!a) continue;
    (line.get(key) ?? line.set(key, []).get(key)!).push(c);
    const d = Math.hypot(c % w - a[0] / a[2], Math.floor(c / w) - a[1] / a[2]);
    if (d < (best.get(key) ?? Infinity)) { best.set(key, d); L.spots.set(key, c); }
  }
  // Several corps on one front spread out along it, each holding its own sector.
  const byFront = new Map<number, Marshal[]>();
  for (const m of L.marshals) if (m.front >= 0 && line.has(pk(m.empire, m.front))) (byFront.get(pk(m.empire, m.front)) ?? byFront.set(pk(m.empire, m.front), []).get(pk(m.empire, m.front))!).push(m);
  for (const [key, list] of byFront) {
    const cells = line.get(key)!;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of cells) { const x = c % w, y = Math.floor(c / w); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const along = maxX - minX >= maxY - minY ? (c: number) => c % w : (c: number) => Math.floor(c / w);
    cells.sort((p, q) => along(p) - along(q));
    const order = [...list].sort((p, q) => along(p.cell >= 0 ? p.cell : 0) - along(q.cell >= 0 ? q.cell : 0) || p.id - q.id);
    const span = Math.max(1, (along(cells[cells.length - 1]!) - along(cells[0]!)) / (2 * list.length));
    order.forEach((m, i) => {
      L.slots.set(m.id, list.length === 1 ? L.spots.get(key)! : cells[Math.min(cells.length - 1, Math.floor(((i + 0.5) / list.length) * cells.length))]!);
      L.span.set(m.id, span);
    });
  }
}

/** Player / UI: send a marshal's corps to the front against `enemy`, or into reserve with -1 (turns automatic assignment off). */
export function setMarshalFront(s: GameState, id: number, enemy: number): string {
  const L = s.leaders, m = L?.marshals.find((x) => x.id === id);
  if (!L || !m) return "Marshal not found";
  if (enemy >= 0 && !warMap(s).get(m.empire)?.has(enemy)) return `Not at war with ${s.empires[enemy]?.name ?? "them"}`;
  m.front = enemy;
  m.auto = false;
  placeFronts(s, L);
  if (enemy < 0) routeMarshal(s, m, citiesOf(s, m.empire)[0]?.cell ?? m.cell);
  else retarget(s, L);
  rebuildCommand(s, L);
  return enemy >= 0 ? `${m.name} marches the corps to the ${s.empires[enemy]!.name} front` : `${m.name} withdraws the corps into reserve`;
}

export function setMarshalAuto(s: GameState, id: number, auto: boolean) {
  const L = s.leaders, m = L?.marshals.find((x) => x.id === id);
  if (!L || !m) return;
  m.auto = auto;
  if (auto) { autoAssign(s, L, warMap(s)); placeFronts(s, L); retarget(s, L); }
  rebuildCommand(s, L);
}

/** Player tap order for a selected leader unit: march to a city, a spot on own land, or an enemy's front. */
export function orderLeader(s: GameState, ref: LeaderRef, cell: number): string {
  const L = s.leaders;
  if (!L || cell < 0) return "No orders possible";
  const owner = s.owner[cell] ?? -1;
  if (ref.kind === "ruler") {
    const r = L.rulers[ref.id];
    if (!r) return "This country has no ruler";
    if (owner === ref.id) {
      if (citiesOf(s, ref.id).some((c) => c.cell === cell)) return orderRuler(s, ref.id, cell);
      return `${r.title} ${r.name} can hold court in a city or lead at a front — tap a city or an enemy`;
    }
    if (owner >= 0) return orderRulerToFront(s, ref.id, owner);
    return "Tap one of your cities or an enemy country";
  }
  const m = L.marshals.find((x) => x.id === ref.id);
  if (!m) return "Marshal not found";
  if (m.cell < 0) return `${m.name} has no corps yet`;
  if (owner === m.empire) {
    m.front = -1; m.auto = false;
    routeMarshal(s, m, cell);
    if (m.cell !== cell && !m.path.length && !canSail(s, m.empire, m.cell, cell, m)) return `No road for ${m.name}'s corps`;
    placeFronts(s, L); rebuildCommand(s, L);
    const city = citiesOf(s, m.empire).find((c) => c.cell === cell);
    return city ? `${m.name}'s corps marches to hold ${city.name}` : `${m.name}'s corps marches to a new position`;
  }
  if (owner >= 0) return setMarshalFront(s, m.id, owner);
  return "Tap your own land or an enemy country";
}

/** Display name of a leader unit. */
export function leaderLabel(s: GameState, ref: LeaderRef): string {
  const L = s.leaders;
  if (ref.kind === "ruler") { const r = L?.rulers[ref.id]; return r ? `${r.title} ${r.name}` : "Ruler"; }
  return `Marshal ${L?.marshals.find((m) => m.id === ref.id)?.name ?? ""}`.trim();
}

/** Current enemies of a country (for front pickers). */
export function enemiesOf(s: GameState, id: number): number[] {
  return [...(warMap(s).get(id) ?? [])];
}

// ---- Legion battles ----

/** Removes soldiers from a legion and the national army it belongs to. */
function bleed(s: GameState, empire: number, legion: Legion, loss: number, killer = -1) {
  const take = Math.min(legion.strength, Math.max(0, loss));
  legion.strength -= take;
  const e = s.empires[empire];
  if (e) { recordMilitaryLoss(s, empire, Math.min(e.troops, take), killer); e.troops = Math.max(0, e.troops - take); }
  legion.engaged = s.tick;
}

function marshalFalls(s: GameState, L: LeaderState, m: Marshal, by: number) {
  if (m.stirner) { stirnerBreaksFree(s, L, m, by); return; }
  L.marshals = L.marshals.filter((x) => x !== m);
  if (by >= 0) L.gains.set(pk(by, m.empire), (L.gains.get(pk(by, m.empire)) ?? 0) + LEADERS.fallXp);
  const foe = s.empires[by]?.name ?? "the enemy";
  if (isPlayer(s, m.empire)) emitEvent(s, "leader", "Marshal fallen", `${m.name}'s corps was destroyed by ${foe}. A new marshal will be commissioned in time.`, [m.empire]);
  else if (isPlayer(s, by)) msg(s, `Your troops destroy ${m.name}'s corps (${s.empires[m.empire]?.name ?? "enemy"})`);
}

function rulerFalls(s: GameState, L: LeaderState, id: number, r: Ruler, by: number) {
  const fallen = `${r.title} ${r.name}`;
  const country = s.empires[id]!;
  const heir = heirName(country.flagIdentity ?? country.name, s.sc.id, r.reign + 1, r.name);
  if (by >= 0) L.gains.set(pk(by, id), (L.gains.get(pk(by, id)) ?? 0) + LEADERS.fallXp * 2);
  r.name = heir; r.reign++; r.manual = false; r.front = -1; r.traits = undefined;
  r.legion = { strength: legionTarget(s, id, { kind: "ruler" }) * LEADERS.heirGuard, engaged: s.tick };
  const home = safestCity(s, citiesOf(s, id), -1, warMap(s).get(id));
  r.status = "traveling"; // so exile() below always reports
  if (home) settle(r, home.cell); else exile(s, id, r);
  const foe = s.empires[by]?.name ?? "the enemy";
  if (isPlayer(s, id)) emitEvent(s, "leader", "The ruler has fallen", `${fallen} fell with the Royal Guard against ${foe}. ${r.title} ${heir} succeeds to the throne${home ? ` in ${home.name}` : ""}.`, [id]);
  else if (isPlayer(s, by)) emitEvent(s, "leader", "Enemy ruler defeated", `Your troops destroyed the Royal Guard of ${country.name}; ${fallen} has fallen and ${heir} succeeds.`, [by]);
}

/** The enemy took the legion's ground: heavy losses, then retreat to own land or destruction. Returns false when the leader fell. */
function overrun(s: GameState, L: LeaderState, empire: number, m: Marshal | null, unit: { cell: number; legion: Legion; ferry?: Ferry | undefined }, by: number): boolean {
  unit.ferry = undefined; // the boats never sail
  bleed(s, empire, unit.legion, unit.legion.strength * LEADERS.overrunLoss, by);
  const target = targetOf(s, empire, m);
  const retreat = unit.legion.strength >= target * LEADERS.fallShare ? nearestOwn(s, empire, unit.cell, Math.max(6, positionRange(s) * 2)) : -1;
  if (retreat < 0) {
    if (m) marshalFalls(s, L, m, by); else rulerFalls(s, L, empire, unit as Ruler, by);
    return false;
  }
  // Fall back a few days' march toward home before regrouping.
  const home = citiesOf(s, empire)[0]?.cell ?? -1;
  const back = home >= 0 ? landRoute(s, empire, retreat, home) : [];
  unit.cell = back.length ? back[Math.min(back.length - 1, positionRange(s))]! : retreat;
  if (m) { routeMarshal(s, m, m.goal); if (isPlayer(s, empire)) msg(s, `${m.name}'s corps is driven back with heavy losses`); }
  else {
    const r = unit as Ruler;
    if (isPlayer(s, empire)) msg(s, `The Royal Guard of ${r.title} ${r.name} is driven back with heavy losses`);
    const path = r.status === "resident" ? null : rulerRoute(s, empire, r.cell, r.dest);
    if (path) { r.path = path; r.step = 0; }
    else if (r.status === "campaigning") { r.path = []; r.step = 0; }
    else { const lost = r.city >= 0 ? r.city : r.dest; r.city = -1; r.status = "fleeing"; flee(s, empire, r, warMap(s).get(empire), lost); }
  }
  return true;
}

/** Overruns, reinforcement and the guarded ground of every legion on the map (battle losses arrive through noteCapture). */
function stepLegions(s: GameState, L: LeaderState) {
  const w = s.t.w, n = s.owner.length;
  const fight = (empire: number, m: Marshal | null, unit: { cell: number; legion: Legion; traits?: LeaderTrait[] | undefined }) => {
    if (unit.cell < 0) return;
    const holder = s.owner[unit.cell]!;
    if (s.t.terrain[unit.cell] === LAND && !mayStand(s, empire, unit.cell, unit)) { overrun(s, L, empire, m, unit, holder); return; }
    const g = unit.legion;
    if (s.tick - g.engaged > 2) {
      const target = targetOf(s, empire, m);
      const refill = LEADERS.refill * (hasTrait(unit, "recruiter") ? TRAIT_FX.recruiterRefill : 1);
      g.strength += (target - g.strength) * (g.strength < target ? refill : 0.05);
    }
  };
  for (const m of [...L.marshals]) fight(m.empire, m, m);
  L.rulers.forEach((r, id) => { if (r && r.status !== "exiled") fight(id, null, r); });

  // Ground held by a legion — and the cells right beside it — is harder to take.
  L.guard.clear(); L.guardBy.clear();
  const harden = (empire: number, m: Marshal | null, cell: number, legion: Legion, extra: number) => {
    if (cell < 0 || s.t.terrain[cell] !== LAND || s.owner[cell] !== empire) return;
    const mult = 1 + LEADERS.legionDefense * legionRatio(s, empire, m, legion) * extra;
    const x = cell % w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 0 || x + dx >= w) continue;
      const c = cell + dy * w + dx;
      if (c < 0 || c >= n || s.owner[c] !== empire) continue;
      if (mult > (L.guard.get(c) ?? 1)) { L.guard.set(c, mult); L.guardBy.set(c, legion); }
    }
  };
  const wall = (u: Traited) => (hasTrait(u, "ironwall") ? TRAIT_FX.ironwall : 1);
  for (const m of L.marshals) if (!m.ferry) harden(m.empire, m, m.cell, m.legion, wall(m));
  L.rulers.forEach((r, id) => { if (r && !r.ferry) harden(id, null, r.cell, r.legion, 1.25 * wall(r)); });
}

/** A legion attacks the land around it exactly like a division assault: same reach, same odds,
 *  same casualties — the legion's own soldiers pay the losses. `target` is an enemy at war or -1 for
 *  unclaimed land, which divisions take the same way. */
function legionAssault(s: GameState, empire: number, m: Marshal | null, unit: { cell: number; legion: Legion; traits?: LeaderTrait[] | undefined }, target: number, index: DefenderIndex | null, random: () => number) {
  const T = CONFIG.tokens, g = unit.legion;
  if (unit.cell < 0 || (target >= 0 && (!s.empires[target]?.alive || !isAtWar(s, empire, target)))) return;
  if (!mayStand(s, empire, unit.cell, unit) || g.strength < LEADERS.minLegion) return;
  // Worn legions hold and refill instead of attacking, like recovering divisions.
  if (legionRatio(s, empire, m, g) < LEADERS.assaultMin) return;
  const might = hasTrait(unit, "mightIsProperty"), siege = hasTrait(unit, "siege");
  const limit = Math.round(T.captureLimit * (might ? TRAIT_FX.mightCapture : 1));
  const punch = hasTrait(unit, "blitz") ? TRAIT_FX.blitzAttack : 1;
  const full = targetOf(s, empire, m);
  const armies = index && target >= 0 ? new Map(s.offensives.map((o) => [o.id, o])) : null;
  const queue = [unit.cell], visited = new Set(queue);
  let taken = 0;
  for (let k = 0; k < queue.length && k < T.assaultBudget && taken < limit; k++) {
    for (const cell of flowNeighbors(s, queue[k]!)) {
      if (!flowPassable(s, cell) || visited.has(cell) || dist(s, unit.cell, cell) > T.battleRadius) continue;
      visited.add(cell);
      if (sameRealm(s, s.owner[cell]!, empire)) { queue.push(cell); continue; }
      if (s.owner[cell] !== target) continue;
      const defenders = index && target >= 0 ? index.near(target, cell) : [];
      const defenderArmy = defenders.length ? armies!.get(defenders[0]!.army) : undefined;
      const pool = target < 0 ? CONFIG.neutralDef : defenderArmy?.troops ?? s.empires[target]?.troops ?? CONFIG.neutralDef;
      const pickets = defenders.length || !index || target < 0 ? [] : index.pickets(target, cell);
      const local = target < 0 ? CONFIG.neutralDef
        : defenders.length ? defenders.reduce((n, d) => n + d.strength * (d.kind === "armor" ? T.armorDefense : 1), 0)
        : pickets.length ? pickets.reduce((n, p) => n + p.strength, 0) * 0.5
        : pool / Math.max(1, s.empires[target]?.cells ?? 1) * T.battleRadius ** 2;
      const entrenched = defenders.length ? defenders.reduce((n, d) => n + d.entrenchment, 0) / defenders.length : 0;
      const cityDef = cityDefense(s, cell), walls = siege && cityDef > 1 ? 1 + (cityDef - 1) * TRAIT_FX.siegeWalls : cityDef;
      const climate = biomeCombat(s, empire, target, cell);
      const defense = climate.defense * Math.max(CONFIG.neutralDef, local) * warfareDefense(s, cell) * walls * legionDefense(s, cell)
        * (defenderArmy?.order === "hold" ? T.holdDefense : 1) * (1 + entrenched * T.entrenchDefense) * (target >= 0 ? commandMult(s, target, empire) : 1);
      const strength = climate.attack * g.strength * punch * (target >= 0 ? commandMult(s, empire, target) : 1);
      if (strength <= 0) return;
      bleed(s, empire, g, Math.max(0.1, defense * T.casualtyRate * climate.attrition), target);
      if (target >= 0) {
        const inflicted = Math.min(pool, strength * T.casualtyRate * climate.defenderLoss);
        recordMilitaryLoss(s, target, inflicted, empire);
        if (defenderArmy) defenderArmy.troops = Math.max(0, defenderArmy.troops - inflicted);
        else if (s.empires[target]) s.empires[target]!.troops = Math.max(0, pool - inflicted);
      }
      const chance = Math.min(0.95, strength / (strength + defense));
      if (random() >= chance || !canTakeCity(s, cell, empire, strength, defense, random)) continue;
      capture(s, cell, empire); queue.push(cell); taken++;
      if (might) {
        // Might is Property: the land taken feeds the legion, and a taken city is plundered for troops.
        const add = Math.min(full * TRAIT_FX.mightResupply, Math.max(0, full - g.strength));
        g.strength += add;
        const own = s.empires[empire];
        if (own) own.troops += add;
        const foe = target >= 0 ? s.empires[target] : undefined;
        if (cityDef > 1 && own && foe) { const loot = foe.troops * TRAIT_FX.mightPlunder; foe.troops -= loot; own.troops += loot; }
      }
      if (taken >= limit) break;
    }
  }
}

/** The enemy (or, failing one, unclaimed land) within a legion's reach, preferring its own front. */
function assaultTarget(s: GameState, empire: number, cell: number, front: number, enemies: Set<number> | undefined): number | null {
  const R = CONFIG.tokens.battleRadius, w = s.t.w, h = s.t.h, x0 = cell % w, y0 = Math.floor(cell / w);
  let foe: number | null = null, open = false;
  for (let y = Math.max(0, y0 - R); y <= Math.min(h - 1, y0 + R); y++) {
    for (let x = Math.max(0, x0 - R); x <= Math.min(w - 1, x0 + R); x++) {
      if (Math.abs(x - x0) + Math.abs(y - y0) > R) continue;
      const c = y * w + x;
      if (!flowPassable(s, c)) continue;
      const o = s.owner[c]!;
      if (o === front && front >= 0) return front;
      if (o >= 0 && foe === null && enemies?.has(o)) foe = o;
      else if (o < 0) open = true;
    }
  }
  return foe ?? (open ? -1 : null);
}

/** Every legion takes land after the day's march like a division beside it: the enemy on its front,
 *  any other enemy in reach, or unclaimed land — in every combat mode. */
function legionAssaults(s: GameState, L: LeaderState, random: () => number, wars: () => Map<number, Set<number>>) {
  const units: [number, Marshal | null, { cell: number; legion: Legion; traits?: LeaderTrait[] | undefined }, number][] = [];
  for (const m of L.marshals) if (m.cell >= 0 && !m.ferry) units.push([m.empire, m, m, m.front]);
  L.rulers.forEach((r, id) => { if (r && r.cell >= 0 && !r.ferry && r.status !== "exiled") units.push([id, null, r, r.status === "campaigning" ? r.front : -1]); });
  if (!units.length) return;
  let index: DefenderIndex | null | undefined;
  for (const [empire, m, unit, front] of units) {
    if (!s.empires[empire]?.alive || legionRatio(s, empire, m, unit.legion) < LEADERS.assaultMin) continue;
    const target = assaultTarget(s, empire, unit.cell, front, wars().get(empire));
    if (target === null) continue;
    if (index === undefined) index = s.combatMode === "tokens" && s.tokens ? buildDefenderIndex(s) : null;
    legionAssault(s, empire, m, unit, target, index, random);
  }
}

// ---- Max Stirner ----

/** Hiring price: a share of the country's troops. */
export const stirnerCost = (s: GameState, empire: number) => Math.round(Math.max(STIRNER.hireMin, (s.empires[empire]?.troops ?? 0) * STIRNER.hireShare));

const stirnerState = (L: LeaderState): StirnerState => (L.stirner ??= { rolled: true, nomad: null, pending: null, refused: new Map() });

/** The once-per-game roll: with a small chance one random country starts with Max Stirner on its staff. */
function rollStirner(s: GameState, L: LeaderState, random: () => number) {
  const st = stirnerState(L);
  if (st.rolled) return;
  st.rolled = true;
  if (L.marshals.some((m) => m.stirner) || st.nomad) return; // a map maker already placed him
  if (stirnerThisSession || random() >= STIRNER.chance) return;
  const hosts = s.empires.filter((e) => e.alive && e.cells > 0 && citiesOf(s, e.id).length > 0);
  const host = hosts[Math.floor(random() * hosts.length)];
  if (!host) return;
  stirnerThisSession = true;
  const stars = STIRNER.stars;
  L.marshals.push({
    id: L.nextId++, empire: host.id, name: STIRNER.name, stars, xp: LEADERS.starXp[stars] ?? 0, front: -1, auto: true,
    cell: citiesOf(s, host.id)[0]!.cell, goal: -1, path: [], step: 0, traits: [...STIRNER.traits], stirner: true,
    legion: { strength: legionTarget(s, host.id, { kind: "marshal", stars }), engaged: -1 },
  });
  if (isPlayer(s, host.id)) emitEvent(s, "leader", "Max Stirner joins your staff", `${STIRNER.name} serves ${host.name} — for now. He marches through any land not at war with him and feeds his corps on the land it takes.`, [host.id]);
}

/** Stirner's corps is broken: he serves no state any more and wanders off as a nomad. */
function stirnerBreaksFree(s: GameState, L: LeaderState, m: Marshal, by: number) {
  L.marshals = L.marshals.filter((x) => x !== m);
  if (by >= 0) L.gains.set(pk(by, m.empire), (L.gains.get(pk(by, m.empire)) ?? 0) + LEADERS.fallXp);
  const st = stirnerState(L);
  const cell = m.cell >= 0 ? m.cell : s.capital[by] ?? -1;
  if (cell < 0) return;
  st.nomad = { name: m.name, stars: m.stars, xp: m.xp, traits: m.traits?.length ? [...m.traits] : [...STIRNER.traits], cell, goal: -1, path: [], step: 0 };
  st.refused.set(m.empire, s.tick + STIRNER.refuseCooldown); // no going back to the master who lost him
  if (st.pending?.empire === m.empire) st.pending = null;
  const old = s.empires[m.empire]?.name ?? "his old master";
  if (isPlayer(s, m.empire)) emitEvent(s, "leader", "Max Stirner breaks free", `${m.name}'s corps was broken. He owes ${old} nothing and wanders off as a nomad — any country he passes through may hire him.`, [m.empire]);
  else if (isPlayer(s, by)) emitEvent(s, "leader", "Max Stirner wanders free", `Your troops broke ${m.name}'s corps. He has left ${old} and roams as a nomad, open to hire.`, [by]);
}

/** A country hires the passing nomad: he reforms a corps under its colours, both traits intact. */
export function hireStirner(s: GameState, empire: number): string {
  const L = s.leaders, st = L?.stirner, n = st?.nomad;
  if (!L || !st || !n) return `${STIRNER.name} has already moved on`;
  const e = s.empires[empire];
  if (!e?.alive) return "That country is gone";
  const cost = stirnerCost(s, empire);
  if (e.troops < cost) return `You need ${cost} troops to hire ${n.name}`;
  e.troops -= cost;
  const home = s.owner[n.cell] === empire ? n.cell : citiesOf(s, empire)[0]?.cell ?? n.cell;
  L.marshals.push({
    id: L.nextId++, empire, name: n.name, stars: n.stars, xp: n.xp, front: -1, auto: true, cell: home, goal: -1, path: [], step: 0,
    traits: [...n.traits], stirner: true,
    legion: { strength: legionTarget(s, empire, { kind: "marshal", stars: n.stars }) * STIRNER.hiredShare, engaged: -1 },
  });
  st.nomad = null; st.pending = null;
  const text = `${n.name} takes ${e.name}'s pay and reforms his corps`;
  if (isPlayer(s, empire)) emitEvent(s, "leader", "Max Stirner hired", `${text}. Should his corps be broken again, he will simply wander off once more.`, [empire]);
  else msg(s, `${text} (${e.name})`);
  return text;
}

/** The player waves the nomad on; he will not ask again for a while. */
export function refuseStirner(s: GameState): string {
  const st = s.leaders?.stirner, p = st?.pending;
  if (!st || !p) return "";
  st.refused.set(p.empire, s.tick + STIRNER.refuseCooldown);
  st.pending = null;
  return `${STIRNER.name} shrugs and wanders on`;
}

/** Picks a random reachable-looking land cell a few weeks' walk away. */
function wanderGoal(s: GameState, from: number, random: () => number): number {
  const w = s.t.w, h = s.t.h, R = Math.round(STIRNER.wander * distanceScale(w, h)), x0 = from % w, y0 = Math.floor(from / w);
  for (let k = 0; k < 40; k++) {
    const x = Math.round(x0 + (random() * 2 - 1) * R), y = Math.round(y0 + (random() * 2 - 1) * R);
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const c = y * w + x;
    if (c !== from && flowPassable(s, c)) return c;
  }
  return -1;
}

/** One day of the nomad: wait for an answer, offer his sword to the land he stands on, or wander on. */
function stepNomad(s: GameState, L: LeaderState, random: () => number) {
  const st = L.stirner, n = st?.nomad;
  if (!st || !n) return;
  if (st.pending) {
    const p = st.pending;
    if (!s.empires[p.empire]?.alive || s.tick - p.since > STIRNER.offerDays) { st.refused.set(p.empire, s.tick + STIRNER.refuseCooldown); st.pending = null; }
    else return; // he rests while the court decides
  }
  if (sail(s, n) === "sea") return;
  const owner = s.owner[n.cell] ?? -1;
  if (owner >= 0 && s.empires[owner]?.alive && (st.refused.get(owner) ?? -Infinity) <= s.tick) {
    if (isPlayer(s, owner)) { st.pending = { empire: owner, since: s.tick }; return; }
    if (random() < STIRNER.aiHireChance && (s.empires[owner]?.troops ?? 0) >= stirnerCost(s, owner) * 3) { hireStirner(s, owner); return; }
  }
  const land = (c: number) => flowPassable(s, c);
  if (n.goal < 0 || n.cell === n.goal || (n.stuck ?? 0) > 12) { n.goal = wanderGoal(s, n.cell, random); n.path = []; n.step = 0; n.stuck = 0; }
  if (n.goal < 0) return;
  if (n.step >= n.path.length || repathDue(s, n.routed, 7)) { n.path = openRoute(s, n.cell, n.goal, land, 200000); n.step = 0; n.routed = s.tick; }
  const before = n.cell;
  for (let k = 0, speed = marchSpeed(s, n); k < speed && n.step < n.path.length; k++) n.cell = n.path[n.step++]!;
  n.stuck = n.cell !== before ? 0 : (n.stuck ?? 0) + 1;
  if (boardBoats(s, -1, n, n.goal, land)) { n.path = []; n.step = 0; }
}

// ---- Hooks used by the combat engines ----

/** Attack multiplier of `a` against `b` from the leaders whose legions are in position on that front. */
export function commandMult(s: GameState, a: number, b: number): number {
  const L = s.leaders;
  if (!L || a < 0 || b < 0 || a >= L.n || b >= L.n) return 1;
  return L.command[a * L.n + b]!;
}

export function courtDefense(s: GameState, cell: number): number {
  return s.leaders?.court.has(cell) ? LEADERS.courtDefense : 1;
}

/** Defence multiplier of ground held by a leader's legion (1 elsewhere). */
export function legionDefense(s: GameState, cell: number): number {
  return s.leaders?.guard.get(cell) ?? 1;
}

export function rulerRecruitMult(s: GameState, id: number): number {
  const r = s.leaders?.rulers[id];
  return r?.status === "resident" ? LEADERS.courtRecruit * (hasTrait(r, "recruiter") ? TRAIT_FX.recruiterCourt : 1) : 1;
}

/** Called on every capture: legions beside the cell fight, and marshals commanding that front earn renown. */
export function noteCapture(s: GameState, by: number, from: number, city: boolean, cell = -1) {
  const L = s.leaders;
  if (!L) return;
  if (cell >= 0) {
    // A defending legion beside the lost ground bleeds but makes the attacker pay.
    const held = L.guardBy.get(cell);
    if (held && held.engaged !== s.tick) { // at most one clash per legion per day
      const att = s.empires[by];
      if (att) { const loss = Math.min(att.troops, held.strength * LEADERS.battleHit); att.troops -= loss; recordMilitaryLoss(s, by, loss, from); }
      bleed(s, from, held, held.strength * LEADERS.battleLoss, by);
    }
    // An attacking legion right beside the captured cell is in the fight too.
    const w = s.t.w, x = cell % w, n = s.owner.length;
    for (const c of [x > 0 ? cell - 1 : -1, x < w - 1 ? cell + 1 : -1, cell - w, cell + w]) {
      if (c < 0 || c >= n || s.owner[c] !== by) continue;
      const own = L.guardBy.get(c);
      if (own) { if (own.engaged !== s.tick) bleed(s, by, own, own.strength * LEADERS.assaultLoss, from); break; }
    }
  }
  if (by >= L.n || from >= L.n || L.command[by * L.n + from]! <= 1) return;
  const k = pk(by, from);
  L.gains.set(k, (L.gains.get(k) ?? 0) + L.xpPerCell + (city ? LEADERS.cityXp : 0));
}

/** Country switch: swap every leader reference between slots a and b. */
export function swapLeaders(s: GameState, a: number, b: number) {
  const L = s.leaders;
  if (!L) return;
  const sw = (x: number) => (x === a ? b : x === b ? a : x);
  const ra = L.rulers[a] ?? null, rb = L.rulers[b] ?? null;
  L.rulers[a] = rb; L.rulers[b] = ra;
  for (const r of L.rulers) if (r && r.front >= 0) r.front = sw(r.front);
  const ba = L.bench[a] ?? [], bb = L.bench[b] ?? [];
  L.bench[a] = bb; L.bench[b] = ba;
  for (const m of L.marshals) { m.empire = sw(m.empire); if (m.front >= 0) m.front = sw(m.front); }
  const st = L.stirner;
  if (st) {
    if (st.pending) st.pending.empire = sw(st.pending.empire);
    st.refused = new Map([...st.refused].map(([k, v]) => [sw(k), v]));
  }
  L.gains.clear();
  placeFronts(s, L); rebuildCommand(s, L); rebuildCourt(s, L);
}

/** One game day of leadership: marching, fighting, flight, assignments, renown and promotions. */
export function stepLeaders(s: GameState, random: () => number = Math.random) {
  if (s.phase !== "play") return;
  const fresh = !s.leaders;
  const L = (s.leaders ??= createLeaderState(s));
  rollStirner(s, L, random);
  if (!fresh && s.tick % 20 === 0) syncEmpires(s, L);
  let wars: Map<number, Set<number>> | null = null;
  const getWars = () => (wars ??= warMap(s));
  moveRulers(s, L, getWars);
  moveMarshals(s, L);
  stepNomad(s, L, random);
  legionAssaults(s, L, random, getWars);
  stepLegions(s, L);
  if (fresh || s.tick % 5 === 0) guardRulers(s, L, getWars());
  if (fresh || s.tick % 10 === 0) {
    const w = getWars();
    for (const m of L.marshals) if (m.front >= 0 && !w.get(m.empire)?.has(m.front)) m.front = -1;
    autoAssign(s, L, w);
    awardXp(s, L);
  }
  if (fresh || s.tick % 10 === 5 || s.tick % 10 === 0) { placeFronts(s, L); retarget(s, L); }
  rebuildCommand(s, L);
  rebuildCourt(s, L);
}
