import { combatMult } from "./air";
import { roadCost } from "./customEditing";
import { biomeCombat, recordMilitaryLoss } from "./demographics";
import { CONFIG } from "./config";
import { canTakeCity, cityDefense } from "./capitalBattles";
import { flowNeighbors, flowPassable, rebuildFlowBorder } from "./flow";
import { canTransit, capOf, capture, isAtWar, realmPeers, sameRealm, type GameState, type Offensive } from "./state";
import { LAND } from "./terrain";
import { warfareDefense } from "./warfare";
import { tokenAI } from "./tokenAI";
import { legionDefense } from "./leaders";
import { buildTokenSupply, buildTokenSupplySteps, supplyStale, updateDepotReserves, type Depot, type TokenSupply } from "./tokenLogistics";
import { advanceConvoy, placeBases, type Convoy } from "./tokenBases";
import { findCrossing, isWater } from "./crossings";
import { repathInterval } from "./routeTiming";
import { armsMultiplier, fuelMultiplier } from "./goods";

/** Divisions partition existing army pools; they never mint or escrow extra troops. */
export interface Division {
  id: number;
  army: number;
  empire: number;
  cell: number;
  strength: number;
  fighting: boolean;
  kind: "infantry" | "armor";
  readiness: number;
  entrenchment: number;
  supplied: boolean;
  recovering: boolean;
  depot: number;
  goal: number;
  lastUpdate: number;
  /** Share of the army pool relative to sibling divisions (split halves carry 0.5). */
  weight: number;
  /** Personal movement habits so divisions do not move in lockstep. */
  style: { rough: number; flank: number; jitter: number };
  /** Optional ordered destination (AI sector or player split order); -1 = follow the army. */
  target: number;
  splitAt: number;
  route?: { cells: number[]; cursor: number; goal: number; tick: number } | undefined;
  assignment?: { tick: number; target: number; order: Offensive["order"]; focus: number };
  /** Ticks without progress toward the goal. */
  stuck?: number;
  /** Temporary fleet carrying the division over water; it lands at `to` on tick `eta`. */
  ferry?: { from: number; to: number; start: number; eta: number } | undefined;
  /** front = main push, capital = home defense ring, sweep = clearing a bypassed enemy patch. */
  role?: "front" | "capital" | "sweep";
  /** Sweep mission: index into the army's current pocket list. */
  mission?: number | undefined;
  exiled?: boolean;
}
/** A bypassed patch of enemy land and the own cells next to it that divisions can march to. */
interface Pocket { cells: number[]; approach: number[]; surrounded: boolean }
/** Visual defensive pickets: a view of the defender's reserve, never extra troops. */
export interface Garrison { empire: number; enemy: number; cell: number; strength: number }
export interface TokenState { divisions: Division[]; garrisons: Garrison[]; guards?: Garrison[]; guardTick?: number; nextId: number; supply?: TokenSupply; aiNext?: Record<number, number>; garrisonTick?: number; garrisonKey?: string; bases?: Depot[]; baseKey?: string; convoys?: Convoy[]; surge?: Record<number, number>; pockets?: Record<number, Pocket[]>; pocketTick?: Record<number, number>; overseas?: Record<number, { tick: number; cells: number[] }> }
export const createTokenState = (): TokenState => ({ divisions: [], garrisons: [], nextId: 1 });

export function tokenDefense(s: GameState, cell: number, held = false): number {
  return warfareDefense(s, cell) * cityDefense(s, cell) * legionDefense(s, cell) * (held ? CONFIG.tokens.holdDefense : 1);
}

function distance(s: GameState, a: number, b: number) {
  return Math.abs(a % s.t.w - b % s.t.w) + Math.abs(Math.floor(a / s.t.w) - Math.floor(b / s.t.w));
}

export const noise = (a: number, b: number) => ((Math.imul(a ^ Math.imul(b + 0x632be5ab, 0x9e3779b1), 0x85ebca6b) >>> 0) % 1000) / 1000;
export const styleFor = (id: number) => ({ rough: 0.3 + noise(id, 1) * 1.4, flank: noise(id, 2) * 2 - 1, jitter: 0.3 + noise(id, 3) });

// Reusable A* scratch space: generation stamps replace per-call Maps, and a flat binary heap
// replaces tuple arrays. The search order, costs and tie-breaking are exactly the same.
let pathStamp = new Uint32Array(0), pathCost = new Float64Array(0), pathParent = new Int32Array(0), pathGen = 0;
let heapKey = new Float64Array(1024), heapCell = new Int32Array(1024);
let compStamp = new Uint32Array(0), compGen = 0;

/** With `boats`, routes may also cross water (sea, lakes, unforded rivers) at the fleet's pace and land
 *  on own or allied coast; `beach` additionally allows landing — and stopping — on a hostile shore. */
export interface Boats { beach?: (c: number) => boolean }

/** Weighted search over connected friendly ground: terrain, crowding and personal habits shape each route.
 *  With `boats` the search also sails over water, so a crossing wins whenever it beats the walk around. */
export function marchPath(s: GameState, start: number, goal: number, style: Division["style"], id: number, crowd?: Map<number, number>, empire = s.owner[start], boats?: Boats): number[] {
  if (start === goal) return [start];
  const n = s.owner.length, w = s.t.w, owners = s.owner;
  if (pathStamp.length !== n) { pathStamp = new Uint32Array(n); pathCost = new Float64Array(n); pathParent = new Int32Array(n); pathGen = 0; }
  if (++pathGen >= 0xffffffff) { pathStamp.fill(0); pathGen = 1; }
  const gen = pathGen, stamp = pathStamp, cost = pathCost, parent = pathParent;
  const owner = empire;
  stamp[start] = gen; cost[start] = 0; parent[start] = -1;
  let size = 0;
  const push = (key: number, cell: number) => {
    if (size === heapKey.length) {
      const k2 = new Float64Array(size * 2); k2.set(heapKey); heapKey = k2;
      const c2 = new Int32Array(size * 2); c2.set(heapCell); heapCell = c2;
    }
    const K = heapKey, C = heapCell;
    let i = size++;
    K[i] = key; C[i] = cell;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= K[i]) break;
      const tk = K[p]; K[p] = K[i]; K[i] = tk; const tc = C[p]; C[p] = C[i]; C[i] = tc;
      i = p;
    }
  };
  const pop = () => {
    const K = heapKey, C = heapCell, top = C[0];
    size--;
    if (size > 0) {
      K[0] = K[size]; C[0] = C[size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < size && K[l] < K[m]) m = l;
        if (r < size && K[r] < K[m]) m = r;
        if (m === i) break;
        const tk = K[m]; K[m] = K[i]; K[i] = tk; const tc = C[m]; C[m] = C[i]; C[i] = tc;
        i = m;
      }
    }
    return top;
  };
  // Treaty checks depend only on the neighbouring cell's holder: memoise them per call.
  const transit = new Int8Array(s.empires.length + 1);
  const canPass = (holder: number) => {
    if (holder < 0) return canTransit(s, holder, owner);
    let v = transit[holder];
    if (v === 0) { v = canTransit(s, holder, owner) ? 1 : -1; transit[holder] = v; }
    return v === 1;
  };
  push(distance(s, start, goal) * (s.t.roads ? 2/3 : 1), start);
  let best = start, bestD = distance(s, start, goal);
  const budget = CONFIG.tokens.pathBudget, rough = style.rough * CONFIG.tokens.pathRough, crowdK = CONFIG.tokens.pathCrowd, jitter = style.jitter * CONFIG.tokens.pathJitter;
  const T = CONFIG.tokens;
  for (let k = 0; size > 0 && k < budget; k++) {
    const c = pop(), d = distance(s, c, goal), wet = !!boats && c !== start && isWater(s, c);
    if (d < bestD && !wet) { best = c; bestD = d; }
    if (c === goal) { best = c; break; }
    // A hostile shore is only ever a landing: troops never march on through it.
    if (boats && c !== start && !wet && !canPass(owners[c])) continue;
    const base = cost[c], x = c % w;
    for (let q = 0; q < 4; q++) {
      const nb = q === 0 ? (x > 0 ? c - 1 : -1) : q === 1 ? (x < w - 1 ? c + 1 : -1) : q === 2 ? (c >= w ? c - w : -1) : (c + w < n ? c + w : -1);
      let step: number;
      if (flowPassable(s, nb) && canPass(owners[nb])) step = roadCost(s.t.roads, nb) + rough * (warfareDefense(s, nb) - 1) + crowdK * (crowd?.get(nb) ?? 0) + jitter * noise(id, nb);
      else if (!boats || nb < 0) continue;
      else if (isWater(s, nb)) step = T.ferrySlow + (wet ? 0 : T.boardCost);
      else if (wet && flowPassable(s, nb) && boats.beach?.(nb)) step = 1 + T.hostileLanding;
      else continue;
      const next = base + step;
      if (stamp[nb] === gen && next >= cost[nb]) continue;
      stamp[nb] = gen; cost[nb] = next; parent[nb] = c; push(next + distance(s, nb, goal) * (s.t.roads ? 2/3 : 1), nb);
    }
  }
  const path = [best];
  while (path[path.length - 1] !== start) {
    const last = path[path.length - 1];
    if (stamp[last] !== gen) return [start];
    const p = parent[last];
    if (p < 0) return [start];
    path.push(p);
  }
  return path.reverse();
}

/** Whether a division could follow its planned road onto `c` (water and boat landings included). */
function roadOpen(s: GameState, d: Division, cells: number[], i: number) {
  const c = cells[i];
  // Water just ahead: re-plan once at the shore, so a river that appeared since is walked around when cheaper.
  if (isWater(s, c)) return false;
  if (!flowPassable(s, c)) return false;
  return canTransit(s, s.owner[c], d.empire) || (i > 0 && isWater(s, cells[i - 1]) && canLandAt(s, d.empire, c));
}

const pathBudget = new WeakMap<GameState, { tick: number; left: number }>();
/** Spends one of today's route searches; deterministic per state and tick so online copies agree. */
export function takePathBudget(s: GameState): boolean {
  let b = pathBudget.get(s);
  if (!b || b.tick !== s.tick) { b = { tick: s.tick, left: CONFIG.tokens.pathsPerTick }; pathBudget.set(s, b); }
  if (b.left <= 0) return false;
  b.left--;
  return true;
}

function march(s: GameState, d: Division, goal: number, crowd: Map<number, number>): number {
  if (d.cell === goal) return d.cell;
  let route = d.route;
  const T = CONFIG.tokens;
  let obstructed = false;
  if (route) for (let i = route.cursor + 1; i < Math.min(route.cells.length, route.cursor + 1 + T.marchCells); i++) if (!roadOpen(s, d, route.cells, i)) { obstructed = true; break; }
  const onRoute = !!route && route.cells[route.cursor] === d.cell && !obstructed;
  if (!route || route.goal !== goal || !onRoute ||
    (route.cursor >= route.cells.length - 1 && route.cells.length > 1) || s.tick - route.tick >= repathInterval(T.pathEvery, d.id)) {
    // Daily route-search budget: over it, keep walking a usable old road, or wait at most two days.
    if (!takePathBudget(s) && (d.stuck ?? 0) < 2) {
      if (!route || !onRoute || route.cursor >= route.cells.length - 1) return d.cell;
    } else {
    const boats: Boats = { beach: (c) => canLandAt(s, d.empire, c) };
    route = { cells: marchPath(s, d.cell, goal, d.style, d.id, crowd, d.empire, boats), cursor: 0, goal, tick: s.tick };
    d.route = route;
    }
  }
  const cells = route.cells, last = cells.length - 1;
  let cur = route.cursor;
  const marchCells = Math.max(1, Math.floor(T.marchCells * fuelMultiplier(s, d.empire)));
  // Walk up to the day's march; the road stops at the shore, where the division boards boats.
  for (let k = 0; k < marchCells && cur < last;) {
    const next = cells[cur + 1];
    if (isWater(s, next) || !canTransit(s, s.owner[next], d.empire)) break;
    k += roadCost(s.t.roads, next); cur++;
  }
  route.cursor = cur;
  if (cur < last && isWater(s, cells[cur + 1])) {
    let j = cur + 1;
    while (j <= last && isWater(s, cells[j])) j++;
    if (j <= last) d.ferry = { from: cells[cur], to: cells[j], start: s.tick, eta: s.tick + Math.ceil(T.ferrySlow * (j - cur) / T.marchCells) };
  }
  return cells[cur];
}


/** Boats land on own or allied coast, unclaimed land or an enemy at war — never a neutral third country. */
function canLandAt(s: GameState, empire: number, c: number) {
  const holder = s.owner[c];
  return holder === empire || holder < 0 || canTransit(s, holder, empire) || isAtWar(s, empire, holder);
}

/** Walk the straight line toward the goal and return the first land cell across the water, or -1. */
function landingAcross(s: GameState, a: number, b: number, empire = s.owner[a]) {
  const ax = a % s.t.w, ay = Math.floor(a / s.t.w), bx = b % s.t.w, by = Math.floor(b / s.t.w);
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
  let wet = false;
  for (let i = 1; i <= n; i++) {
    const c = Math.round(ay + (by - ay) * i / n) * s.t.w + Math.round(ax + (bx - ax) * i / n);
    if (s.t.terrain[c] !== LAND) { wet = true; continue; }
    if (!wet) continue;
    const holder = s.owner[c];
    // Only land on own coast, unclaimed land or an enemy at war — never a neutral third country.
    return flowPassable(s, c) && (holder === empire || holder < 0 || isAtWar(s, empire, holder)) ? c : -1;
  }
  return -1;
}

/** A coastal division blocked by water boards a temporary fleet: double the marching time to cross.
 * The boat only spans the water — once ashore the division marches again, and a hostile shore
 * becomes a direct landing instead of a refusal. */
function startFerry(s: GameState, d: Division, goal: number) {
  const cfg = CONFIG.tokens, stuck = d.stuck ?? 0;
  // Retry every few blocked days rather than every day, so a hopeless search stays cheap.
  if (d.ferry || stuck < cfg.ferryStuckTicks || stuck % cfg.ferryStuckTicks !== 0) return;
  // Any ocean, lake or river: sail over the connected water, landing on own or allied coast when one
  // comes close, otherwise on the permitted shore closest to the goal.
  let landing = findCrossing(s, d.cell, goal, (c) => canLandAt(s, d.empire, c), 3, 250000,
    (c) => canTransit(s, s.owner[c], d.empire), cfg.hostileLanding)?.to ?? -1;
  if (landing < 0 && s.t.landDist[d.cell] <= 3) landing = landingAcross(s, d.cell, goal, d.empire);
  if (landing < 0 || landing === d.cell) return;
  const gap = distance(s, d.cell, landing);
  d.ferry = { from: d.cell, to: landing, start: s.tick, eta: s.tick + Math.ceil(cfg.ferrySlow * gap / cfg.marchCells) };
  d.route = undefined; d.stuck = 0;
}

/** Split one division into two halves on the same cell; the army pool is unchanged. */
export function splitDivision(s: GameState, id: number): [Division, Division] | null {
  const state = s.tokens, d = state?.divisions.find((x) => x.id === id), o = d && s.offensives.find((x) => x.id === d.army);
  if (!state || !d || !o || d.strength < CONFIG.tokens.splitMin * 2 || d.recovering) return null;
  d.weight /= 2; d.splitAt = s.tick;
  const half: Division = { ...d, id: state.nextId++, style: styleFor(state.nextId), target: -1 };
  delete half.route; delete half.assignment;
  state.divisions.push(half); o.splits = (o.splits ?? 0) + 1;
  d.strength /= 2; half.strength = d.strength;
  return [d, half];
}

/** A sample of an enemy's coastline, refreshed now and then: goals for armies with no land border. */
function overseasGoals(s: GameState, state: TokenState, target: number): number[] {
  const cache = (state.overseas ??= {});
  const hit = cache[target];
  if (hit && s.tick - hit.tick < CONFIG.tokens.goalEvery * 2) return hit.cells;
  const coast: number[] = [];
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === target && s.t.shore[c] && flowPassable(s, c)) coast.push(c);
  const k = CONFIG.tokens.goalSamples;
  const cells = coast.length <= k ? coast : Array.from({ length: k }, (_, i) => coast[Math.floor(i * coast.length / k)]);
  cache[target] = { tick: s.tick, cells };
  return cells;
}

/** Small idle halves rejoin a nearby sibling half. */
function mergeHalves(s: GameState, state: TokenState, o: Offensive) {
  const halves = state.divisions.filter((d) => d.army === o.id && d.weight < 1 && !d.fighting && s.tick - d.splitAt >= CONFIG.tokens.mergeAfter && d.strength < CONFIG.tokens.splitMin);
  for (const a of halves) {
    if (!state.divisions.includes(a)) continue;
    const b = halves.find((x) => x !== a && state.divisions.includes(x) && distance(s, a.cell, x.cell) <= CONFIG.tokens.mergeRadius);
    if (!b) continue;
    a.weight += b.weight; a.target = -1; state.divisions = state.divisions.filter((x) => x !== b);
    o.splits = Math.max(0, (o.splits ?? 0) - 1);
  }
}

/** Divisions an army fields: the full count for the main force, a third (15 → 5) for each extra front
 *  and for wars between two bots (same troops, fewer counters to path and fight). */
export const flankUnits = (o: Offensive, mainId: number, background = false) =>
  o.id === mainId && !background ? CONFIG.tokens.unitsPerArmy : Math.max(1, Math.round(CONFIG.tokens.unitsPerArmy / 3));

/** Run a resumable simulation step to completion. */
export function runSteps<T>(it: Generator<void, T>): T {
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

export function syncTokens(s: GameState) { runSteps(syncTokensSteps(s)); }

/** Retired supply grids per token state, reused by the next refresh (a WeakMap keeps them out of saves). */
const spareSupply = new WeakMap<TokenState, TokenSupply>();
function* refreshSupply(s: GameState, state: TokenState, bases: Depot[]): Generator<void, void> {
  const old = state.supply, spare = spareSupply.get(state);
  spareSupply.delete(state); // taken: a concurrent refresh must not share these grids
  const next = yield* buildTokenSupplySteps(s, bases, spare && spare !== old ? spare : undefined);
  if (old && old.depot !== next.depot) spareSupply.set(state, old);
  state.supply = next;
}

/** Division planning, resumable between armies and divisions. Nothing else runs between
 *  the pauses, so the result is identical to running it in one go. */
export function* syncTokensSteps(s: GameState): Generator<void, void> {
  const state = s.tokens ??= createTokenState();
  if (!s.flow.ready) { rebuildFlowBorder(s); yield; }
  const armies = new Map(s.offensives.filter((o) => o.troops >= 1 && s.empires[o.from]?.alive).map((o) => [o.id, o]));
  state.divisions = state.divisions.filter((d) => armies.has(d.army));
  // One border sweep for all armies, rather than a complete map-border scan per army.
  const fronts = new Map<number, number[]>(), sweepW = s.t.w, sweepN = s.owner.length;
  for (let k = 0; k < s.flow.count; k++) {
    if ((k & 2047) === 2047) yield;
    const c = s.flow.border[k], owner = s.owner[c];
    if (owner < 0) continue;
    // Inline neighbours (same order as flowNeighbors) with a 4-slot dedupe: no per-cell Set or array.
    const x = c % sweepW; let e0 = -2, e1 = -2, e2 = -2;
    for (let j = 0; j < 4; j++) {
      const n = j === 0 ? (x > 0 ? c - 1 : -1) : j === 1 ? (x < sweepW - 1 ? c + 1 : -1) : j === 2 ? (c >= sweepW ? c - sweepW : -1) : (c + sweepW < sweepN ? c + sweepW : -1);
      if (n < 0) continue;
      const enemy = s.owner[n];
      if (enemy === owner || enemy === e0 || enemy === e1 || enemy === e2 || !flowPassable(s, n)) continue;
      if (e0 === -2) e0 = enemy; else if (e1 === -2) e1 = enemy; else e2 = enemy;
      const key = owner * 4096 + enemy;
      let cells = fronts.get(key);
      if (!cells) { cells = []; fronts.set(key, cells); }
      cells.push(c);
    }
  }
  // Tick-local only: exact front geometry, never stale waypoints after captures.
  const preparedFronts = new Map<string, { border: number[]; set: Set<number> }>();
  const components = new Map<number, number[][]>(); // Enemy geometry shared across all its fronts this step.
  const baseKey = [...armies.values()].map((o) => `${o.from}/${o.target}`).join(",");
  if (!state.bases || state.baseKey !== baseKey || supplyStale(s, state.supply)) {
    state.baseKey = baseKey;
    // Bases are permanent and capturable: keep every one still held, hand captured ones to the
    // conqueror (the loser surges reinforcements from its nearby bases), add new ones up to quota.
    const kept: Depot[] = [];
    for (const b of state.bases ?? []) {
      const holder = s.owner[b.cell];
      if (holder === b.empire && s.empires[b.empire]?.alive) { kept.push(b); continue; }
      if (holder >= 0 && s.empires[holder]?.alive) kept.push({ ...b, empire: holder });
      (state.surge ??= {})[b.empire] = s.tick + CONFIG.tokens.baseLostSurgeTicks;
    }
    yield;
    state.bases = [...kept, ...placeBases(s, armies.values(), kept)];
    yield;
    yield* refreshSupply(s, state, state.bases);
  }
  const supply = state.supply!;
  const wanted = new Map<number, number>();
  // The oldest army against an enemy is the main force; later ones are smaller flanking detachments.
  const mainArmy = new Map<number, number>();
  for (const o of armies.values()) { const k = o.from * 4096 + o.target; mainArmy.set(k, Math.min(mainArmy.get(k) ?? Infinity, o.id)); }
  // A national budget, not a per-enemy allowance; share it across active fronts.
  const players = s.empires.filter((e) => e.alive && e.isPlayer);
  const allocated = new Map<number, number>();
  const byCountry = new Map<number, Offensive[]>();
  for (const o of armies.values()) {
    const fronts = byCountry.get(o.from) ?? [];
    fronts.push(o); byCountry.set(o.from, fronts);
  }
  for (const [id, fronts] of byCountry) {
    if (s.empires[id]?.isPlayer) continue;
    const fightingPlayer = players.some((p) => isAtWar(s, id, p.id));
    // Keep all fronts staffed without returning to unbounded per-army counter counts.
    let budget = Math.max(fronts.length * 3, fightingPlayer
      ? Math.min(15, Math.max(10, CONFIG.tokens.unitsPerArmy))
      : Math.min(15, fronts.length * 5));
    const limits = fronts.map((o) => Math.min(Math.floor(o.troops), fightingPlayer
      ? flankUnits(o, mainArmy.get(o.from * 4096 + o.target) ?? o.id) : 5));
    for (const o of fronts) allocated.set(o.id, 0);
    for (let round = 0; round < 15 && budget > 0; round++) {
      for (const [i, o] of fronts.entries()) {
        if (budget <= 0) break;
        if (round >= (limits[i] ?? 0)) continue;
        allocated.set(o.id, (allocated.get(o.id) ?? 0) + 1); budget--;
      }
    }
  }
  // Batch enemy component discovery for every army refreshing pockets this tick into one grid pass.
  const pocketTargets = new Set<number>();
  for (const o of armies.values()) {
    if (o.target < 0) continue;
    const plannedCount = allocated.get(o.id) ?? (Math.max(1, Math.min(flankUnits(o, mainArmy.get(o.from * 4096 + o.target) ?? o.id), Math.floor(o.troops))) + (o.splits ?? 0));
    if (plannedCount === 0) continue;
    const last = state.pocketTick?.[o.id];
    const every = !s.empires[o.from]?.isPlayer && !s.empires[o.target]?.isPlayer ? CONFIG.tokens.sweepEvery * 3 : CONFIG.tokens.sweepEvery;
    if (last === undefined || s.tick - last >= every) pocketTargets.add(o.target);
  }
  if (pocketTargets.size) findEnemyComponentsBatch(s, pocketTargets, components);
  for (const o of armies.values()) {
    yield; // a resumable point between armies (the game screen spreads big days over frames)
    mergeHalves(s, state, o);
    let units = state.divisions.filter((d) => d.army === o.id);
    // Release the configured unit count per army with troops split evenly across them.
    const T = CONFIG.tokens;
    const count = allocated.get(o.id) ?? (Math.max(1, Math.min(flankUnits(o, mainArmy.get(o.from * 4096 + o.target) ?? o.id), Math.floor(o.troops))) + (o.splits ?? 0));
    wanted.set(o.id, count);
    if (units.length > count) {
      const remove = new Set(units.slice(count).map((d) => d.id));
      state.divisions = state.divisions.filter((d) => !remove.has(d.id)); units = units.slice(0, count);
    }
    if (count === 0) continue; // No divisions: no map search, depots or role planning needed.
    const frontKey = `${o.from}/${o.target}/${o.focus?.x ?? -1}/${o.focus?.y ?? -1}`;
    const cachedFront = o.sector ? undefined : preparedFronts.get(frontKey);
    let border = cachedFront?.border ?? [...(fronts.get(o.from * 4096 + o.target) ?? [])];
    // A puppet's or overlord's army can hold the realm partner's border with the same enemy.
    if (!cachedFront) for (const p of realmPeers(s, o.from)) border.push(...(fronts.get(p * 4096 + o.target) ?? []));
    // A chosen-spot front only works the border near its point, following the line as it moves.
    if (o.sector && border.length) {
      const sec = o.sector, far = (c: number) => Math.hypot((c % s.t.w) + 0.5 - sec.x, Math.floor(c / s.t.w) + 0.5 - sec.y);
      let near = border.filter((c) => far(c) <= sec.r);
      if (!near.length) {
        const c = border.reduce((a, b) => (far(b) < far(a) ? b : a));
        sec.x = (c % s.t.w) + 0.5; sec.y = Math.floor(c / s.t.w) + 0.5;
        near = border.filter((x) => far(x) <= sec.r);
      }
      border = near;
    }
    // No land border at all: aim for the enemy's coast so the divisions sail over and land.
    if (!border.length && o.target >= 0) border.push(...overseasGoals(s, state, o.target));
    const focus = o.focus;
    if (focus && !cachedFront) {
      const target = Math.floor(focus.y) * s.t.w + Math.floor(focus.x);
      border.sort((a, b) => distance(s, a, target) - distance(s, b, target));
    }
    const fallback = s.capital[o.from] >= 0 && s.owner[s.capital[o.from]] === o.from ? s.capital[o.from] : s.owner.findIndex((id) => id === o.from);
    if (fallback < 0) continue;
    const depots = supply.depots.filter((d) => d.empire === o.from);
    while (units.length < count) {
      const destination = border[Math.floor(units.length * border.length / count)] ?? fallback;
      // Landing troops have already travelled in a fleet; do not send them back across an ocean.
      const landing = o.beachhead && o.origin >= 0 && s.owner[o.origin] === o.from ? o.origin : -1;
      const gi = landing >= 0 ? -1 : (state.guards ?? []).findIndex((g) => g.empire === o.from && g.enemy === o.target && s.owner[g.cell] === o.from);
      const guard = gi >= 0 ? state.guards!.splice(gi, 1)[0].cell : -1;
      const cell = landing >= 0 ? landing : guard >= 0 ? guard : supply.depot[destination] >= 0 ? supply.depot[destination] : depots[units.length % Math.max(1, depots.length)]?.cell ?? fallback;
      const d: Division = { id: state.nextId++, army: o.id, empire: o.from, cell, strength: 0, fighting: false,
        kind: s.sc.startDate && Number(s.sc.startDate.slice(0, 4)) >= 1916 && units.length % 4 === 3 ? "armor" : "infantry",
        readiness: 1, entrenchment: 0, supplied: true, recovering: false, depot: cell, goal: cell, lastUpdate: s.tick,
        weight: 1, style: styleFor(state.nextId), target: -1, splitAt: s.tick };
      state.divisions.push(d); units.push(d);
    }
    assignRoles(s, state, o, units, components);
    // Stable, spread-out goals: each division takes the nearest unclaimed front cell (spaced apart) — no 180° turns or stacking.
    let pool = focus ? border.slice(0, Math.max(units.length * 3, Math.ceil(border.length / 2))) : border;
    const sample = (cells: number[]) => cells.length <= CONFIG.tokens.goalSamples ? cells :
      Array.from({ length: CONFIG.tokens.goalSamples }, (_, i) => cells[Math.floor(i * cells.length / CONFIG.tokens.goalSamples)]);
    pool = sample(pool);
    const borderSet = cachedFront?.set ?? new Set(border);
    if (!o.sector && !cachedFront) preparedFronts.set(frontKey, { border, set: borderSet });
    const focusCell = focus ? Math.floor(focus.y) * s.t.w + Math.floor(focus.x) : -1;
    const claimed: number[] = [];
    const spacing = Math.max(1, Math.floor(pool.length / Math.max(1, units.length) / 2));
    const weights = units.reduce((n, d) => n + d.weight, 0) || 1;
    const crowd = new Map<number, number>();
    for (const d of state.divisions) if (d.empire === o.from) crowd.set(d.cell, (crowd.get(d.cell) ?? 0) + 1);
    const ordered = new Map<number, number>();
    for (const d of units) if (d.target >= 0 && border.length &&
      (!d.assignment || d.assignment.target !== d.target || !borderSet.has(d.goal) || s.tick - d.assignment.tick >= CONFIG.tokens.goalEvery + d.id % 3)) {
      let g = border[0], gd = Infinity;
      for (const c of border) { const dd = distance(s, c, d.target); if (dd < gd) { gd = dd; g = c; } }
      ordered.set(d.id, g);
    }
    for (const [i, d] of units.entries()) {
      yield;
      d.strength = o.troops * d.weight / weights; d.fighting = false;
      const holderNow = s.owner[d.cell];
      if (!d.ferry && holderNow >= 0 && !canTransit(s, o.from, holderNow) && !isAtWar(s, o.from, holderNow)) d.exiled = true;
      if (d.exiled) {
        if (canTransit(s, o.from, holderNow)) { d.exiled = false; d.route = undefined; }
        else {
          // Non-combat withdrawal across neutral ground after access expires.
          const queue = [d.cell], parent = new Map<number, number>([[d.cell, -1]]);
          let exit = -1;
          for (let k = 0; k < queue.length && k < CONFIG.tokens.pathBudget; k++) {
            const cell = queue[k];
            if (canTransit(s, o.from, s.owner[cell])) { exit = cell; break; }
            for (const next of flowNeighbors(s, cell)) {
              if (!flowPassable(s, next) || parent.has(next) || isAtWar(s, o.from, s.owner[next])) continue;
              parent.set(next, cell); queue.push(next);
            }
          }
          if (exit >= 0) {
            const path = [exit];
            while (path[path.length - 1] !== d.cell) {
              const prev = parent.get(path[path.length - 1]);
              if (prev === undefined || prev < 0) break;
              path.push(prev);
            }
            path.reverse(); d.cell = path[Math.min(CONFIG.tokens.marchCells, path.length - 1)];
          }
          d.goal = d.cell; continue;
        }
      }
      // At sea in a temporary fleet: no fighting or marching until it lands.
      if (d.ferry) {
        if (s.tick < d.ferry.eta) continue;
        const ferry = d.ferry;
        d.ferry = undefined; d.route = undefined; d.stuck = 0;
        const holder = s.owner[ferry.to];
        if (flowPassable(s, ferry.to) && canTransit(s, holder, o.from)) d.cell = ferry.to;
        else if (flowPassable(s, ferry.to) && (holder < 0 || isAtWar(s, o.from, holder))) {
          // Direct coastal landing: capture the landing cell and begin fighting.
          d.cell = ferry.to;
          if (flowPassable(s, ferry.to) && s.owner[ferry.to] === holder) capture(s, ferry.to, o.from);
        }
        else if (s.owner[ferry.from] === o.from) d.cell = ferry.from;
        else {
          // Both shores lost: the fleet sails home to the capital instead of sinking.
          const home = s.capital[o.from] >= 0 && s.owner[s.capital[o.from]] === o.from ? s.capital[o.from] : s.owner.findIndex((id) => id === o.from);
          if (home < 0) { recordMilitaryLoss(s, o.from, Math.min(o.troops, d.strength), s.owner[d.cell]); o.troops = Math.max(0, o.troops - d.strength); d.strength = 0; continue; }
          d.cell = home;
        }
      }
      if (!canTransit(s, s.owner[d.cell], o.from)) {
        const back = flowNeighbors(s, d.cell).find((n) => flowPassable(s, n) && canTransit(s, s.owner[n], o.from));
        if (back === undefined) {
          // An overrun counter cannot teleport home; its share is lost from its existing army pool.
          recordMilitaryLoss(s, o.from, Math.min(o.troops, d.strength), s.owner[d.cell]); o.troops = Math.max(0, o.troops - d.strength); d.strength = 0;
          continue;
        }
        d.cell = back;
      }
      d.depot = supply.depot[d.cell];
      d.supplied = d.depot >= 0 && canTransit(s, s.owner[d.depot], o.from);
      if (d.lastUpdate !== s.tick) {
        d.readiness = Math.max(0, Math.min(1, d.readiness + (d.supplied ? (supply.distance[d.cell] <= 2 ? CONFIG.tokens.readinessRecovery : CONFIG.tokens.readinessRecovery * 0.1) : -CONFIG.tokens.readinessLoss)));
        if (!d.supplied) { const loss = Math.min(o.troops, d.strength * CONFIG.tokens.unsuppliedAttrition * biomeCombat(s, o.from, o.target, d.cell).attrition); o.troops -= loss; recordMilitaryLoss(s, o.from, loss); }
        d.lastUpdate = s.tick;
      }
      if (d.readiness < CONFIG.tokens.retreatReadiness) d.recovering = true;
      // Supplied units hold for reinforcements; cut-off units physically return to a depot.
      if (d.recovering) {
        if (d.supplied) {
          d.readiness = Math.min(1, d.readiness + CONFIG.tokens.fieldRecovery);
          d.goal = d.cell; d.entrenchment = Math.min(1, d.entrenchment + CONFIG.tokens.entrenchPerTick);
        } else {
          const home = depots.reduce((best, depot) => distance(s, d.cell, depot.cell) < distance(s, d.cell, best) ? depot.cell : best, depots[0]?.cell ?? fallback);
          d.goal = home;
          const previous = d.cell;
          crowd.set(previous, Math.max(0, (crowd.get(previous) ?? 1) - 1));
          d.cell = march(s, d, home, crowd);
          crowd.set(d.cell, (crowd.get(d.cell) ?? 0) + 1);
          d.entrenchment = d.cell === previous ? d.entrenchment : 0;
          d.stuck = d.cell !== previous || d.cell === home ? 0 : (d.stuck ?? 0) + 1;
          startFerry(s, d, home);
        }
        if (d.readiness >= CONFIG.tokens.returnReadiness) d.recovering = false;
        continue;
      }
      const special = roleGoal(s, state, o, d, border);
      if (special >= 0) {
        d.goal = special;
        const previous = d.cell;
        crowd.set(previous, Math.max(0, (crowd.get(previous) ?? 1) - 1));
        d.cell = march(s, d, special, crowd);
        crowd.set(d.cell, (crowd.get(d.cell) ?? 0) + 1);
        d.entrenchment = d.cell !== previous ? 0 : Math.min(1, d.entrenchment + CONFIG.tokens.entrenchPerTick);
        d.stuck = d.cell !== previous || d.cell === special ? 0 : (d.stuck ?? 0) + 1;
        startFerry(s, d, special);
        continue;
      }
      if (!pool.length) { d.goal = d.cell; continue; }
      const stable = d.assignment && d.assignment.target === d.target && d.assignment.order === o.order &&
        d.assignment.focus === focusCell && borderSet.has(d.goal) && s.tick - d.assignment.tick < CONFIG.tokens.goalEvery + d.id % 3;
      let goal = stable ? d.goal : ordered.get(d.id) ?? -1, best = goal >= 0 ? 0 : Infinity;
      if (goal < 0) for (const c of pool) {
        if (claimed.some((q) => distance(s, q, c) < spacing)) continue;
        const dd = distance(s, d.cell, c) + noise(d.id, c) * spacing * CONFIG.tokens.goalJitter;
        if (dd < best) { best = dd; goal = c; }
      }
      if (goal < 0) for (const c of pool) { const dd = distance(s, d.cell, c); if (dd < best) { best = dd; goal = c; } }
      claimed.push(goal);
      if (!stable) d.assignment = { tick: s.tick, target: d.target, order: o.order, focus: focusCell };
      d.goal = goal;
      const previous = d.cell;
      crowd.set(previous, Math.max(0, (crowd.get(previous) ?? 1) - 1));
      d.cell = march(s, d, goal, crowd);
      crowd.set(d.cell, (crowd.get(d.cell) ?? 0) + 1);
      d.entrenchment = d.cell !== previous ? 0 : Math.min(1, d.entrenchment + CONFIG.tokens.entrenchPerTick);
      d.stuck = d.cell !== previous || d.cell === goal ? 0 : (d.stuck ?? 0) + 1;
      startFerry(s, d, goal);
    }
  }
  stepConvoys(s, state, armies, wanted);
  updateDepotReserves(s, supply.depots);
  state.divisions = state.divisions.filter((d) => d.strength > 0);
}

/** Bases send small reinforcement columns along winding friendly roads; troops only move on arrival. */
function stepConvoys(s: GameState, state: TokenState, armies: Map<number, Offensive>, wanted: Map<number, number>) {
  const cfg = CONFIG.tokens, supply = state.supply!;
  const target = (o: Offensive) => Math.max(wanted.get(o.id) ?? 1, cfg.minPerFront) * cfg.troopsPerDivision;
  const byId = new Map<number, Division>(), byArmy = new Map<number, Division[]>();
  for (const d of state.divisions) {
    byId.set(d.id, d);
    const units = byArmy.get(d.army);
    if (units) units.push(d); else byArmy.set(d.army, [d]);
  }
  const convoys = state.convoys ??= [];
  state.convoys = convoys.filter((c) => {
    const o = armies.get(c.army), d = byId.get(c.division);
    if (!o || !d) return false;
    if (!advanceConvoy(s, c)) {
      // Interdicted: the column is scattered and part of the promised reserve is lost.
      const e = s.empires[c.empire]; if (e) { const loss = Math.min(e.troops, c.troops * cfg.interdictLoss); e.troops -= loss; recordMilitaryLoss(s, c.empire, loss, s.owner[c.cell]); }
      return false;
    }
    if (distance(s, c.cell, d.cell) <= 1) {
      const e = s.empires[c.empire], need = Math.max(0, target(o) - o.troops);
      const moved = Math.max(0, Math.min(c.troops, e?.troops ?? 0, need));
      if (e) { e.troops -= moved; o.troops += moved; }
      d.readiness = Math.min(1, d.readiness + cfg.convoyReadiness);
      if (d.readiness >= cfg.returnReadiness) d.recovering = false;
      return false;
    }
    if (c.cursor >= c.route.length - 1) {
      if (c.repaths >= 4) return false;
      if (!takePathBudget(s)) return true; // today's route searches are spent: the column waits a day
      c.repaths++;
      c.route = marchPath(s, c.cell, d.cell, styleFor(c.id), c.id); c.cursor = 0;
    }
    return true;
  });
  if (s.tick % cfg.convoyEvery !== 0) return;
  const movingByArmy = new Map<number, Convoy[]>(), depotsByEmpire = new Map<number, Depot[]>();
  for (const c of state.convoys) {
    const moving = movingByArmy.get(c.army);
    if (moving) moving.push(c); else movingByArmy.set(c.army, [c]);
  }
  for (const b of supply.depots) if (s.owner[b.cell] === b.empire) {
    const depots = depotsByEmpire.get(b.empire);
    if (depots) depots.push(b); else depotsByEmpire.set(b.empire, [b]);
  }
  for (const o of armies.values()) {
    const e = s.empires[o.from];
    if (!e?.alive || e.troops < 1) continue;
    const moving = movingByArmy.get(o.id) ?? [];
    if (moving.length >= cfg.convoysPerArmy) continue;
    const short = o.troops < target(o);
    const needy = (byArmy.get(o.id) ?? []).filter((d) => d.supplied && !moving.some((c) => c.division === d.id) &&
      (d.recovering || d.readiness < 0.7 || (short && d.strength < cfg.troopsPerDivision)))
      .sort((a, b) => a.readiness - b.readiness || a.strength - b.strength)[0];
    if (!needy) continue;
    const bases = depotsByEmpire.get(o.from) ?? [];
    // A base funds the armies within its range; if none covers this sector (e.g. it was captured),
    // the country pulls extra columns from the nearest other bases.
    const ranked = bases.map((b) => ({ b, d: distance(s, b.cell, needy.cell) + (b.kind === "city" || !b.kind ? 6 : 0) })).sort((p, q) => p.d - q.d);
    if (!ranked.length) continue;
    if (!e.isPlayer && !s.empires[o.target]?.isPlayer) {
      // Bot-vs-bot wars resupply directly over their supply lines: same troops and readiness, no column or route search.
      const moved = Math.max(0, Math.min(cfg.convoySize, e.troops, target(o) - o.troops));
      e.troops -= moved; o.troops += moved;
      needy.readiness = Math.min(1, needy.readiness + cfg.convoyReadiness);
      if (needy.readiness >= cfg.returnReadiness) needy.recovering = false;
      continue;
    }
    const covered = ranked[0].d <= cfg.baseRange && !(state.surge?.[o.from] !== undefined && state.surge[o.from] > s.tick);
    const sources = covered ? ranked.slice(0, 1) : ranked.slice(0, cfg.surgeBases);
    for (const { b } of sources) {
      if (e.troops < 1) break;
      if (!takePathBudget(s)) break; // route searches spent today: the column leaves on a later dispatch
      const id = state.nextId++;
      state.convoys.push({ id, army: o.id, empire: o.from, division: needy.id, base: b.cell, cell: b.cell, troops: Math.min(cfg.convoySize * (covered ? 1 : 2), e.troops),
        route: marchPath(s, b.cell, needy.cell, styleFor(id), id), cursor: 0, repaths: 0 });
    }
  }
}

const homeCapital = (s: GameState, empire: number) => { const c = s.capital[empire]; return c >= 0 && s.owner[c] === empire ? c : -1; };

/** Separate patches of enemy land: everything except the largest connected body counts as bypassed. */
export function findPockets(s: GameState, from: number, target: number, components?: Map<number, number[][]>): Pocket[] {
  let comps = components?.get(target);
  if (!comps) {
    comps = findEnemyComponents(s, target);
    components?.set(target, comps);
  }
  if (comps.length < 2) return [];
  const main = comps.reduce((a, b) => (b.length > a.length ? b : a));
  const w = s.t.w, len = s.owner.length, owner = s.owner;
  return comps.filter((c) => c !== main).map((cells) => {
    const approach = new Set<number>(); let surrounded = true;
    const check = (n: number) => {
      const o = owner[n];
      if (o === target) return;
      if (o === from && flowPassable(s, n)) approach.add(n); else if (flowPassable(s, n)) surrounded = false;
    };
    for (const c of cells) {
      const x = c % w;
      if (x > 0) check(c - 1);
      if (x < w - 1) check(c + 1);
      if (c >= w) check(c - w);
      if (c + w < len) check(c + w);
    }
    return { cells, approach: [...approach], surrounded };
  }).filter((p) => p.approach.length > 0);
}

function floodComponent(s: GameState, start: number, target: number, stamp: Uint32Array, gen: number): number[] {
  const w = s.t.w, len = s.owner.length, owner = s.owner;
  const comp: number[] = [start];
  stamp[start] = gen;
  for (let i = 0; i < comp.length; i++) {
    const c = comp[i], x = c % w;
    if (x > 0) { const n = c - 1; if (stamp[n] !== gen && owner[n] === target && flowPassable(s, n)) { stamp[n] = gen; comp.push(n); } }
    if (x < w - 1) { const n = c + 1; if (stamp[n] !== gen && owner[n] === target && flowPassable(s, n)) { stamp[n] = gen; comp.push(n); } }
    if (c >= w) { const n = c - w; if (stamp[n] !== gen && owner[n] === target && flowPassable(s, n)) { stamp[n] = gen; comp.push(n); } }
    if (c + w < len) { const n = c + w; if (stamp[n] !== gen && owner[n] === target && flowPassable(s, n)) { stamp[n] = gen; comp.push(n); } }
  }
  return comp;
}

function findEnemyComponents(s: GameState, target: number): number[][] {
  const out = new Map<number, number[][]>();
  findEnemyComponentsBatch(s, new Set([target]), out);
  return out.get(target) ?? [];
}

function findEnemyComponentsBatch(s: GameState, targets: Set<number>, out: Map<number, number[][]>) {
  const owner = s.owner, len = owner.length;
  for (const target of targets) if (!out.has(target)) out.set(target, []);
  if (compStamp.length !== len) { compStamp = new Uint32Array(len); compGen = 0; }
  if (++compGen >= 0xffffffff) { compStamp.fill(0); compGen = 1; }
  const stamp = compStamp, gen = compGen;
  for (let c = 0; c < len; c++) {
    const id = owner[c];
    if (id < 0 || stamp[c] === gen || !targets.has(id) || !flowPassable(s, c)) continue;
    out.get(id)!.push(floodComponent(s, c, id, stamp, gen));
  }
}

/** Capital ring and sweep missions are carved out of the army's own divisions; no troops are added. */
function assignRoles(s: GameState, state: TokenState, o: Offensive, units: Division[], components: Map<number, number[][]>) {
  const cfg = CONFIG.tokens;
  if (o.target < 0) return;
  // Bypassed patches of enemy land, refreshed every few ticks; they are only taken by fighting (no encirclement surrender).
  const last = (state.pocketTick ??= {})[o.id];
  // Bot-vs-bot armies refresh their bypassed-pocket map a third as often: it is a whole-map pass per army.
  const every = !s.empires[o.from]?.isPlayer && !s.empires[o.target]?.isPlayer ? cfg.sweepEvery * 3 : cfg.sweepEvery;
  if (last === undefined || s.tick - last >= every) {
    state.pocketTick[o.id] = s.tick;
    const pockets = findPockets(s, o.from, o.target, components);
    (state.pockets ??= {})[o.id] = pockets.filter((p) => s.owner[p.cells[0]] === o.target);
    for (const d of units) if (d.role === "sweep") { d.role = "front"; d.mission = undefined; }
  }
  const capital = homeCapital(s, o.from);
  const free = units.filter((d) => !d.recovering && !d.ferry && d.target < 0); // player/AI orders win
  // Capital group: the divisions nearest home, ~10% of the army (1-3).
  for (const d of units) if (d.role === "capital") d.role = "front";
  if (capital >= 0 && free.length >= 3) {
    const n = Math.max(cfg.capitalMin, Math.min(cfg.capitalMax, Math.round(units.length * cfg.capitalShare)));
    [...free].sort((a, b) => distance(s, a.cell, capital) - distance(s, b.cell, capital)).slice(0, n).forEach((d) => { d.role = "capital"; });
  }
  // Sweep missions: nearest free front divisions, at most a third of the army.
  const pockets = state.pockets?.[o.id] ?? [];
  let budget = Math.floor(units.length * cfg.sweepMaxShare) - units.filter((d) => d.role === "sweep").length;
  for (const [i, p] of pockets.entries()) {
    if (budget <= 0) break;
    if (units.some((d) => d.role === "sweep" && d.mission === i)) continue;
    const want = Math.min(budget, Math.max(1, Math.ceil(p.cells.length / 200)));
    const pick = free.filter((d) => d.role !== "capital" && d.role !== "sweep")
      .sort((a, b) => distance(s, a.cell, p.approach[0]) - distance(s, b.cell, p.approach[0])).slice(0, want);
    for (const d of pick) { d.role = "sweep"; d.mission = i; budget--; }
  }
}

function nearest(s: GameState, from: number, cells: number[]) {
  let best = -1, bd = Infinity;
  for (const c of cells) { const d = distance(s, from, c); if (d < bd) { bd = d; best = c; } }
  return best;
}

/** Goal override for capital and sweep roles, or -1 to follow the normal front assignment. */
function roleGoal(s: GameState, state: TokenState, o: Offensive, d: Division, border: number[]): number {
  const cfg = CONFIG.tokens;
  if (d.target >= 0) return -1;
  if (d.role === "sweep" && d.mission !== undefined) {
    const p = state.pockets?.[o.id]?.[d.mission];
    const approach = p?.approach.filter((c) => s.owner[c] === o.from) ?? [];
    if (p && p.cells.some((c) => s.owner[c] === o.target) && approach.length) return nearest(s, d.cell, approach);
    d.role = "front"; d.mission = undefined; return -1;
  }
  if (d.role !== "capital") return -1;
  const capital = homeCapital(s, o.from);
  if (capital < 0) return -1;
  // Counter any enemy unit near home from the closest own border cell.
  const threat = state.divisions.find((x) => x.empire === o.target && !x.ferry && distance(s, x.cell, capital) <= cfg.capitalAlert);
  if (threat) {
    const near = border.filter((c) => distance(s, c, capital) <= cfg.capitalAlert);
    if (near.length) return nearest(s, threat.cell, near);
    return capital;
  }
  // Otherwise hold a ring spot around the capital (spread by division id), falling back into the city.
  const angle = (d.id * 2.399) % (Math.PI * 2);
  const x = Math.round(capital % s.t.w + Math.cos(angle) * cfg.capitalRing), y = Math.round(Math.floor(capital / s.t.w) + Math.sin(angle) * cfg.capitalRing);
  const spot = y * s.t.w + x;
  return x >= 0 && x < s.t.w && y >= 0 && y < s.t.h && s.owner[spot] === o.from && flowPassable(s, spot) ? spot : capital;
}

/** Group frontier cells for every active war pair in one border sweep (no per-war scans). */
function collectWarBorders(s: GameState): Map<number, number[]> {
  const borders = new Map<number, number[]>();
  if (!s.wars.size) return borders;
  const active = new Set<number>();
  for (const key of s.wars.keys()) {
    const a = Math.floor(key / 4096), b = key % 4096;
    if (isAtWar(s, a, b)) active.add(key);
  }
  if (!active.size) return borders;
  if (!s.flow.ready || !s.flow.count) rebuildFlowBorder(s);
  const w = s.t.w, len = s.owner.length, owner = s.owner, list = s.flow.border, count = s.flow.count;
  const visit = (me: number, c: number, n: number) => {
    const foe = owner[n];
    if (foe < 0 || foe === me) return;
    const pk = me < foe ? me * 4096 + foe : foe * 4096 + me;
    if (!active.has(pk) || !flowPassable(s, n)) return;
    const key = me * 4096 + foe;
    let cells = borders.get(key);
    if (!cells) { cells = [c]; borders.set(key, cells); }
    else if (cells[cells.length - 1] !== c) cells.push(c);
  };
  for (let k = 0; k < count; k++) {
    const c = list[k], me = owner[c];
    if (me < 0) continue;
    const x = c % w;
    if (x > 0) visit(me, c, c - 1);
    if (x < w - 1) visit(me, c, c + 1);
    if (c >= w) visit(me, c, c - w);
    if (c + w < len) visit(me, c, c + w);
  }
  return borders;
}

/** Peacetime border guards: a view of each country's reserve posted on borders with possible enemies. */
export function syncGuards(s: GameState, state: TokenState, sharedBorders?: Map<number, number[]>) {
  const cfg = CONFIG.tokens;
  if (state.guards && state.guardTick !== undefined && s.tick - state.guardTick < cfg.guardEvery) {
    state.guards = state.guards.filter((g) => s.empires[g.empire]?.alive && s.empires[g.enemy]?.alive && s.owner[g.cell] === g.empire && isAtWar(s, g.empire, g.enemy));
    return;
  }
  state.guardTick = s.tick;
  const borders = sharedBorders ?? collectWarBorders(s);
  const guards: Garrison[] = [];
  const perEmpire = new Map<number, number>();
  for (const [key, cells] of borders) perEmpire.set(Math.floor(key / 4096), (perEmpire.get(Math.floor(key / 4096)) ?? 0) + 1);
  for (const [key, cells] of borders) {
    const me = Math.floor(key / 4096), foe = key % 4096, e = s.empires[me], f = s.empires[foe];
    // Bigger or more aggressive neighbours are watched more closely.
    const threat = Math.min(2, Math.max(0.5, (f.cells / Math.max(1, e.cells)) * (1 + (f.personality?.aggression ?? 0.5))));
    const share = e.troops * cfg.guardShare / (perEmpire.get(me) ?? 1);
    const count = Math.max(1, Math.min(cfg.guardsPerBorder, cells.length, Math.round(threat * share / cfg.troopsPerDivision)));
    for (let i = 0; i < count; i++) guards.push({ empire: me, enemy: foe, cell: cells[Math.floor((i + 0.5) * cells.length / count)], strength: share / count });
  }
  state.guards = guards;
}

/** Defenders without their own army man the border with pickets drawn from their reserve. */
export function syncGarrisons(s: GameState, state: TokenState) {
  const key = [...s.wars.keys()].join(",") + ":" + s.offensives.map((o) => `${o.from}/${o.target}`).join(",");
  const guardStale = !state.guards || state.guardTick === undefined || s.tick - state.guardTick >= CONFIG.tokens.guardEvery;
  const garrisonStale = state.garrisonKey !== key || state.garrisonTick === undefined || s.tick - state.garrisonTick >= CONFIG.tokens.garrisonEvery;
  const shared = guardStale && garrisonStale ? collectWarBorders(s) : undefined;
  syncGuards(s, state, shared);
  if (!garrisonStale) {
    // Positions are cached; occupation, peace and casualties remain immediately visible.
    state.garrisons = state.garrisons.filter((g) => s.empires[g.empire]?.alive && s.owner[g.cell] === g.empire &&
      flowPassable(s, g.cell) && isAtWar(s, g.empire, g.enemy));
    const counts = new Map<number, number>();
    for (const g of state.garrisons) { const pair = g.empire * 4096 + g.enemy; counts.set(pair, (counts.get(pair) ?? 0) + 1); }
    for (const g of state.garrisons) g.strength = s.empires[g.empire].troops * 0.5 / (counts.get(g.empire * 4096 + g.enemy) ?? 1);
    return;
  }
  state.garrisonKey = key; state.garrisonTick = s.tick;
  state.garrisons = [];
  if (!s.wars.size) return;
  const hasArmy = new Set<number>();
  for (const o of s.offensives) if (o.target >= 0) hasArmy.add(o.from * 4096 + o.target);
  const warBorders = shared ?? collectWarBorders(s);
  for (const [pair, border] of warBorders) {
    if (hasArmy.has(pair) || !border.length) continue;
    const me = Math.floor(pair / 4096), foe = pair % 4096, e = s.empires[me];
    if (!e?.alive) continue;
    const count = Math.min(CONFIG.tokens.garrisonMax, Math.max(CONFIG.tokens.minPerFront, Math.ceil(e.troops * 0.5 / CONFIG.tokens.troopsPerDivision)), border.length);
    for (let i = 0; i < count; i++) state.garrisons.push({ empire: me, enemy: foe, cell: border[Math.floor((i + 0.5) * border.length / count)], strength: e.troops * 0.5 / count });
  }
}

/** Per-step lookup of defenders near a cell: coarse buckets per empire, cached per queried cell.
 * Results keep the original division order so combat math is identical to a full scan. */
export interface DefenderIndex { near(empire: number, cell: number): Division[]; pickets(empire: number, cell: number): Garrison[] }
export function buildDefenderIndex(s: GameState): DefenderIndex {
  const r = CONFIG.tokens.battleRadius, size = r + 1, bw = Math.ceil(s.t.w / size);
  const buckets = new Map<number, Map<number, number[]>>(), order: Division[] = [];
  for (const d of s.tokens?.divisions ?? []) {
    if (d.exiled) continue;
    const i = order.push(d) - 1, b = Math.floor(Math.floor(d.cell / s.t.w) / size) * bw + Math.floor(d.cell % s.t.w / size);
    let m = buckets.get(d.empire); if (!m) { m = new Map(); buckets.set(d.empire, m); }
    const list = m.get(b); if (list) list.push(i); else m.set(b, [i]);
  }
  const garrisons = new Map<number, Garrison[]>();
  for (const g of s.tokens?.garrisons ?? []) { const l = garrisons.get(g.empire); if (l) l.push(g); else garrisons.set(g.empire, [g]); }
  const cache = new Map<number, Division[]>(), n = s.owner.length;
  return {
    near(empire, cell) {
      const key = empire * n + cell, hit = cache.get(key); if (hit) return hit;
      const m = buckets.get(empire), found: number[] = [];
      if (m) {
        const bx = Math.floor(cell % s.t.w / size), by = Math.floor(Math.floor(cell / s.t.w) / size);
        for (let y = by - 1; y <= by + 1; y++) for (let x = bx - 1; x <= bx + 1; x++) {
          if (x < 0 || x >= bw || y < 0) continue;
          for (const i of m.get(y * bw + x) ?? []) if (distance(s, order[i].cell, cell) <= r) found.push(i);
        }
      }
      const out = found.sort((a, b) => a - b).map((i) => order[i]); cache.set(key, out); return out;
    },
    pickets(empire, cell) { return (garrisons.get(empire) ?? []).filter((g) => distance(s, g.cell, cell) <= r); },
  };
}

function assault(s: GameState, unit: Division, army: Offensive, random: () => number, index: DefenderIndex = buildDefenderIndex(s), armies?: Map<number, Offensive>) {
  if (unit.exiled || unit.ferry || army.order === "hold" || unit.recovering || army.troops < 1 || (army.target >= 0 && !isAtWar(s, army.from, army.target))) return;
  const queue = [unit.cell], visited = new Set(queue);
  let taken = 0;
  for (let k = 0; k < queue.length && k < CONFIG.tokens.assaultBudget && taken < CONFIG.tokens.captureLimit; k++) {
    const source = queue[k];
    for (const cell of flowNeighbors(s, source)) {
      if (!flowPassable(s, cell) || visited.has(cell) || distance(s, unit.cell, cell) > CONFIG.tokens.battleRadius) continue;
      visited.add(cell);
      if (sameRealm(s, s.owner[cell], army.from)) { queue.push(cell); continue; }
      if (s.owner[cell] !== army.target) continue;
      const defenders = index.near(army.target, cell);
      const defenderArmy = defenders.length ? (armies ? armies.get(defenders[0].army) : s.offensives.find((o) => o.id === defenders[0].army)) : undefined;
      const pool = defenderArmy?.troops ?? s.empires[army.target]?.troops ?? CONFIG.neutralDef;
      const pickets = defenders.length ? [] : index.pickets(army.target, cell);
      const local = defenders.length ? defenders.reduce((n, d) => n + d.strength * (d.kind === "armor" ? CONFIG.tokens.armorDefense : 1), 0)
        : pickets.length ? pickets.reduce((n, g) => n + g.strength, 0) * 0.5
        : pool / Math.max(1, s.empires[army.target]?.cells ?? 1) * CONFIG.tokens.battleRadius ** 2;
      const entrenched = defenders.length ? defenders.reduce((n, d) => n + d.entrenchment, 0) / defenders.length : 0;
      const climate = biomeCombat(s, army.from, army.target, cell);
      const defense = climate.defense * Math.max(CONFIG.neutralDef, local) * tokenDefense(s, cell, defenderArmy?.order === "hold") * (1 + entrenched * CONFIG.tokens.entrenchDefense) * combatMult(s, army.target, army.from) * armsMultiplier(s, army.target);
      const strength = climate.attack * Math.min(unit.strength, army.troops) * Math.max(0.1, unit.readiness) * (unit.supplied ? 1 : 0.5) * (unit.kind === "armor" ? CONFIG.tokens.armorAttack : 1) * combatMult(s, army.from, army.target) * armsMultiplier(s, army.from);
      if (strength <= 0) return;
      unit.fighting = army.target >= 0;
      unit.readiness = Math.max(0, unit.readiness - CONFIG.tokens.readinessLoss / CONFIG.tokens.captureLimit);
      const loss = Math.min(army.troops, Math.max(0.01, defense * CONFIG.tokens.casualtyRate * climate.attrition));
      army.troops -= loss;
      if (army.target >= 0) recordMilitaryLoss(s, army.from, loss, army.target);
      const inflicted = Math.min(pool, strength * CONFIG.tokens.casualtyRate * climate.defenderLoss);
      if (army.target >= 0) recordMilitaryLoss(s, army.target, inflicted, army.from);
      if (defenderArmy) defenderArmy.troops = Math.max(0, defenderArmy.troops - inflicted);
      else if (s.empires[army.target]) s.empires[army.target].troops = Math.max(0, pool - inflicted);
      const chance = Math.min(0.95, strength / (strength + defense));
      if (random() >= chance || !canTakeCity(s, cell, army.from, strength, defense, random)) continue;
      capture(s, cell, army.from); queue.push(cell); taken++;
      if (taken >= CONFIG.tokens.captureLimit) break;
    }
  }
}

export function stepTokens(s: GameState, random: () => number = Math.random) {
  if (!planTokens(s, random)) return;
  fightTokens(s, random);
}

/** First half of a Tokens step (demobilise, plan routes, AI); split out so the game screen
 *  can spread one step over two animation frames. Returns false when there is nothing to do. */
export function planTokens(s: GameState, random: () => number = Math.random): boolean { return runSteps(planTokensSteps(s, random)); }
export function* planTokensSteps(s: GameState, random: () => number = Math.random): Generator<void, boolean> {
  if (s.phase !== "play" || s.combatMode !== "tokens") return false;
  // Demobilize armies whose war is over or whose enemy is gone: troops return to the reserve instead of idling.
  for (const o of s.offensives) {
    if (o.target < 0) continue;
    if (!s.empires[o.target]?.alive || !isAtWar(s, o.from, o.target)) {
      const e = s.empires[o.from];
      if (e?.alive) e.troops += Math.max(0, o.troops);
      o.troops = 0;
    }
  }
  s.offensives = s.offensives.filter((o) => o.troops >= 1);
  yield* syncTokensSteps(s);
  yield;
  // Permanent bases fund their country's reserve, so a network of bases keeps fronts supplied.
  const cfgT = CONFIG.tokens;
  if (s.tokens?.bases && s.tick > 0 && s.tick % cfgT.baseIncomeEvery === 0) {
    for (const b of s.tokens.bases) {
      const e = s.empires[b.empire];
      if (e?.alive && s.owner[b.cell] === b.empire) e.troops = Math.max(e.troops, Math.min(capOf(e), e.troops + cfgT.baseIncome));
    }
  }
  yield;
  if (s.tokens) { syncGarrisons(s, s.tokens); yield; tokenAI(s, random); }
  return true;
}

/** Second half of a Tokens step: local battles and clean-up. */
export function fightTokens(s: GameState, random: () => number = Math.random) { runSteps(fightTokensSteps(s, random)); }
export function* fightTokensSteps(s: GameState, random: () => number = Math.random): Generator<void, void> {
  // Divisions never move during assaults, so one defender index serves the whole step.
  const index = buildDefenderIndex(s), armies = new Map(s.offensives.map((o) => [o.id, o]));
  let n = 0;
  for (const unit of s.tokens?.divisions ?? []) {
    if (++n % 16 === 0) yield;
    const army = armies.get(unit.army);
    if (army) assault(s, unit, army, random, index, armies);
  }
  s.offensives = s.offensives.filter((o) => o.troops >= 1 && s.empires[o.from]?.alive);
  if (s.tokens) {
    const alive = new Set(s.offensives.map((o) => o.id));
    s.tokens.divisions = s.tokens.divisions.filter((d) => alive.has(d.army));
    syncGarrisons(s, s.tokens);
  }
}