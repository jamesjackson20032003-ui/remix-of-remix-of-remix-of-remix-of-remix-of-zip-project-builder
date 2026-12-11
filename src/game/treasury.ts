// Flow-mode treasury economy: income, war fatigue, battle funds, city banks and bankruptcy.
// Pure simulation (no DOM). Fronts mode never calls into this module.
import { CONFIG } from "./config";
import { armyPopulation, capture, currentWars, isAllied, isAtWar, msg, releaseCell, type GameState } from "./state";
import { plunderGoods } from "./goods";

const T = CONFIG.treasury;
const DT = 1 / CONFIG.ticksPerSec;
export const BANK_COST = 20_000;
export const BANK_DIVIDEND = 500;
export function buildBank(s: GameState, id: number): number | string {
  const e = s.empires[id];
  if (s.phase !== "play" || !e?.alive || e.cells <= 0) return "Choose a living country first";
  ensure(s);
  const coins = s.treasury.coins[id] ?? 0;
  if (coins < BANK_COST) return "Need 20,000 coins";
  s.treasury.coins[id] = coins - BANK_COST;
  e.banks = (e.banks ?? 0) + 1;
  delete s.treasury.rate[id];
  return e.banks;
}
export const fundKey = (a: number, b: number) => a * 4096 + b;

export interface TreasuryState {
  coins: number[];
  fatigue: number[]; // seconds of war fatigue
  rate: number[]; // cached income per second
  cap: number[];
  broke: number[]; // seconds spent under the capitulation solvency
  attack: Map<number, number>; // fundKey(attacker, defender) -> coins
  defense: Map<number, number>; // fundKey(defender, attacker) -> coins
  border: Map<number, number>; // fundKey(a, b) -> a's border cells touching b
  cityZone: Uint8Array; // 5x5 block around each city
  zoneCities: number;
}

export function createTreasury(n: number): TreasuryState {
  return { coins: [], rate: [], cap: [], fatigue: [], broke: [], attack: new Map(), defense: new Map(), border: new Map(),
    cityZone: new Uint8Array(n), zoneCities: -1 };
}

const isCity = (s: GameState, c: number) => s.capitalAt[c] >= 0 || s.importantAt[c] >= 0;

export function citiesOf(s: GameState, id: number): number {
  let n = 0;
  for (const c of s.capital) if (c >= 0 && s.owner[c] === id) n++;
  for (const list of s.importantCities) for (const city of list ?? []) {
    const c = Math.floor(city.y) * s.t.w + Math.floor(city.x);
    if (s.importantAt[c] >= 0 && s.owner[c] === id) n++;
  }
  return n;
}

// One grid pass per tick counts every country's coast (was one full-map pass per country each second).
const shoreCache = new WeakMap<GameState, { tick: number; owner: Int16Array; counts: Map<number, number> }>();
function shoreCells(s: GameState, id: number): number {
  let hit = shoreCache.get(s);
  if (!hit || hit.tick !== s.tick || hit.owner !== s.owner) {
    const counts = new Map<number, number>(), o = s.owner, shore = s.t.shore;
    for (let c = 0; c < o.length; c++) if (shore[c] && o[c] >= 0) counts.set(o[c], (counts.get(o[c]) ?? 0) + 1);
    hit = { tick: s.tick, owner: s.owner, counts };
    shoreCache.set(s, hit);
  }
  return hit.counts.get(id) ?? 0;
}

export interface IncomeSource { name: string; perSecond: number }
/** Income sources live in an array so new ones can be added without changing the formula. */
export const INCOME_SOURCES: { name: string; value: (s: GameState, id: number, cities: number) => number }[] = [
  { name: "Land", value: (s, id) => s.empires[id].cells * (s.sc.economy?.landIncome ?? T.landIncome) },
  { name: "Cities", value: (s, _id, cities) => cities * (s.sc.economy?.cityIncome ?? T.cityIncome) },
  { name: "Population", value: (s, id) => s.empires[id].populationCap ? armyPopulation(s.empires[id]) * 0.5 : 0 },
  { name: "Ports", value: (s, id) => shoreCells(s, id) * T.portIncome },
];

export const cityBonus = (cities: number) => 1 + T.cityBonusPer * Math.min(cities, T.cityBonusMaxCities);
export const warDrag = (fatigue: number) => Math.max(0, 1 - fatigue / T.fatigueZeroSeconds);
export const treasuryCap = (cells: number, cities: number) => T.capBase + cells * T.capPerCell + cities * T.capPerCity;
export const startTreasury = (cells: number) => T.startBase + cells * T.startPerCell;
export const solvency = (s: GameState, id: number) => (s.treasury.coins[id] ?? 0) / (T.solvencyBase + s.empires[id].cells * T.solvencyPerCell);

export interface IncomeBreakdown { sources: IncomeSource[]; cityBonus: number; warDrag: number; total: number; cap: number; cities: number }
export function incomeBreakdown(s: GameState, id: number): IncomeBreakdown {
  const cities = citiesOf(s, id);
  const sources = INCOME_SOURCES.map((src) => ({ name: src.name, perSecond: src.value(s, id, cities) }));
  const bonus = cityBonus(cities), drag = warDrag(s.treasury.fatigue[id] ?? 0);
  const bankRate = (s.empires[id].banks ?? 0) * BANK_DIVIDEND * CONFIG.ticksPerSec;
  const total = sources.reduce((a, b) => a + b.perSecond, 0) * bonus * drag + bankRate;
  sources.push({ name: "Banks", perSecond: bankRate });
  return { sources, cityBonus: bonus, warDrag: drag, total, cap: treasuryCap(s.empires[id].cells, cities), cities };
}

export const atWarWithAnyone = (s: GameState, id: number) => currentWars(s).some(([a, b]) => a === id || b === id);
export const isCrumbling = (s: GameState, id: number) => atWarWithAnyone(s, id) && solvency(s, id) < 1;

export function ensure(s: GameState) {
  const tr = s.treasury;
  for (const e of s.empires) if (tr.coins[e.id] === undefined) {
    tr.coins[e.id] = s.sc.economy?.startCoins ?? startTreasury(e.cells); tr.fatigue[e.id] = 0; tr.broke[e.id] = 0;
  }
}

/** Rebels take a share of the parent's treasury equal to their share of its cells. */
export function grantRebelTreasury(s: GameState, rebel: number, parent: number, cells: number) {
  const tr = s.treasury; ensure(s);
  const p = s.empires[parent];
  const share = p && p.cells > 0 ? Math.min(1, cells / p.cells) : 0;
  const coins = (tr.coins[parent] ?? 0) * share;
  tr.coins[parent] = (tr.coins[parent] ?? 0) - coins;
  tr.coins[rebel] = coins;
}

function returnFund(s: GameState, map: Map<number, number>, key: number) {
  const owner = Math.floor(key / 4096);
  s.treasury.coins[owner] = (s.treasury.coins[owner] ?? 0) + (map.get(key) ?? 0);
  map.delete(key);
}

/** Move a share of the treasury into the attack fund against a target. */
export function allocateAttack(s: GameState, from: number, to: number, share: number): number {
  ensure(s);
  const tr = s.treasury;
  const coins = Math.max(0, (tr.coins[from] ?? 0) * Math.min(1, Math.max(0, share)));
  tr.coins[from] -= coins;
  const k = fundKey(from, to);
  tr.attack.set(k, (tr.attack.get(k) ?? 0) + coins);
  return coins;
}
/** Return unspent attack coins to the treasury (push ended). */
export function endPush(s: GameState, from: number, to: number) {
  const k = fundKey(from, to);
  if (s.treasury.attack.has(k)) returnFund(s, s.treasury.attack, k);
}
export const attackFund = (s: GameState, a: number, b: number) => s.treasury.attack.get(fundKey(a, b)) ?? 0;
export const defenseFund = (s: GameState, d: number, a: number) => s.treasury.defense.get(fundKey(d, a)) ?? 0;

/** Attack vs defense funds, per border cell, clamped. Crumbling defenders fight at 0.3x. */
export function fundFactor(s: GameState, a: number, b: number): number {
  const tr = s.treasury;
  const atk = attackFund(s, a, b) / Math.max(1, tr.border.get(fundKey(a, b)) ?? 1);
  let def = defenseFund(s, b, a) / Math.max(1, tr.border.get(fundKey(b, a)) ?? 1);
  if (isCrumbling(s, b)) def *= T.crumbleDefense;
  return Math.min(T.fundFactorMax, Math.max(T.fundFactorMin, atk / Math.max(0.01, def)));
}
export const momentum = (s: GameState, a: number, b: number) => attackFund(s, a, b) >= 2 * defenseFund(s, b, a) ? T.momentum : 1;

export function enemyFlipCost(s: GameState, a: number, b: number) {
  const perCell = defenseFund(s, b, a) / Math.max(1, s.treasury.border.get(fundKey(b, a)) ?? 1);
  return T.flipBaseCost + Math.min(T.flipCostCap, T.flipDefenseCost * perCell);
}

export function cityZoneMult(s: GameState, c: number) {
  return s.treasury.cityZone[c] ? T.cityFlipMult : 1;
}

/** Pay for a successful flip. Returns false if the attacker can't afford it. */
export function payFlip(s: GameState, from: number, to: number): boolean {
  ensure(s);
  const tr = s.treasury;
  if (to < 0) {
    if ((tr.coins[from] ?? 0) < T.neutralCost) return false;
    tr.coins[from] -= T.neutralCost;
    return true;
  }
  const cost = enemyFlipCost(s, from, to), k = fundKey(from, to);
  const fund = tr.attack.get(k) ?? 0;
  if (fund <= 0) return false;
  tr.attack.set(k, Math.max(0, fund - cost));
  const dk = fundKey(to, from);
  tr.defense.set(dk, Math.max(0, (tr.defense.get(dk) ?? 0) - cost * T.defenseDrain));
  return true;
}

/** City capture moves a cut of the loser's treasury to the captor. */
export function onCityCaptured(s: GameState, c: number, loser: number, captor: number) {
  if (loser < 0 || !isCity(s, c)) return;
  ensure(s);
  plunderGoods(s, loser, captor, s.capitalAt[c] >= 0);
  const tr = s.treasury, capital = s.capitalAt[c] >= 0;
  const balance = tr.coins[loser] ?? 0;
  const take = balance * (capital ? T.capitalLoot : T.cityLoot);
  tr.coins[loser] -= capital ? balance * (s.sc.economy?.capitalLoss ?? T.capitalLoot) : take;
  tr.coins[captor] += take;
  const city = capital ? s.capitalCities[s.capitalAt[c]] : s.importantCities[s.importantAt[c]]?.find((x) => x.cell === c);
  msg(s, `${city?.name ?? "A city"} falls to ${s.empires[captor].name}`);
}

function rebuildBorders(s: GameState) {
  const tr = s.treasury, w = s.t.w, n = s.owner.length;
  tr.border.clear();
  const f = s.flow;
  for (let k = 0; k < f.count; k++) {
    const c = f.border[k], o = s.owner[c];
    if (o < 0) continue;
    const x = c % w, seen: number[] = [];
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1]) {
      if (m < 0) continue;
      const p = s.owner[m];
      if (p < 0 || p === o || seen.includes(p)) continue;
      seen.push(p);
      const key = fundKey(o, p);
      tr.border.set(key, (tr.border.get(key) ?? 0) + 1);
    }
  }
}

function rebuildCityZone(s: GameState) {
  const tr = s.treasury, w = s.t.w, h = s.t.h;
  let count = 0;
  for (let c = 0; c < s.owner.length; c++) if (isCity(s, c)) count++;
  if (count === tr.zoneCities) return;
  tr.zoneCities = count; tr.cityZone.fill(0);
  const r = Math.floor(T.cityBlock / 2);
  for (let c = 0; c < s.owner.length; c++) {
    if (!isCity(s, c)) continue;
    const cx = c % w, cy = (c / w) | 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < w && y < h) tr.cityZone[y * w + x] = 1;
    }
  }
}

/** Transfer every remaining cell to enemies bordering it (nearest enemy front wins), then remove the empire. */
export function capitulate(s: GameState, id: number) {
  const w = s.t.w, n = s.owner.length;
  const assign = new Int16Array(n).fill(-1), q: number[] = [];
  for (let c = 0; c < n; c++) {
    const o = s.owner[c];
    if (o < 0 || o === id || !isAtWar(s, id, o)) continue;
    const x = c % w;
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1])
      if (m >= 0 && s.owner[m] === id && assign[m] < 0) { assign[m] = o; q.push(m); }
  }
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % w;
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1])
      if (m >= 0 && s.owner[m] === id && assign[m] < 0) { assign[m] = assign[c]; q.push(m); }
  }
  const name = s.empires[id].name;
  for (let c = 0; c < n; c++) if (s.owner[c] === id) { if (assign[c] >= 0) capture(s, c, assign[c]); else releaseCell(s, c); }
  s.treasury.coins[id] = 0;
  msg(s, `${name} collapses`);
}

function crumble(s: GameState, id: number) {
  const w = s.t.w, n = s.owner.length, f = s.flow, cells: [number, number][] = [];
  const tr = s.treasury;
  for (let k = 0; k < f.count; k++) {
    const c = f.border[k];
    if (s.owner[c] !== id || isCity(s, c)) continue;
    const x = c % w; let best = -1;
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1]) {
      const o = m >= 0 ? s.owner[m] : -1;
      if (o >= 0 && o !== id && isAtWar(s, id, o) && (best < 0 || (tr.coins[o] ?? 0) > (tr.coins[best] ?? 0))) best = o;
    }
    if (best >= 0) cells.push([c, best]);
  }
  const count = Math.min(cells.length, Math.max(1, Math.ceil(cells.length * T.crumbleShare)));
  for (let k = 0; k < count && cells.length; k++) {
    const i = Math.floor(Math.random() * cells.length);
    const [c, to] = cells[i]; cells[i] = cells[cells.length - 1]; cells.pop();
    capture(s, c, to);
  }
}

/** One economy tick (0.1 s). */
export function stepTreasury(s: GameState) {
  ensure(s);
  const tr = s.treasury, E = s.empires;
  const second = s.tick % CONFIG.ticksPerSec === 0;
  const flow = s.combatMode === "flow";
  if (flow && (second || tr.border.size === 0)) { rebuildBorders(s); rebuildCityZone(s); }
  const warring = new Set<number>();
  const wars = currentWars(s);
  for (const [a, b] of wars) { warring.add(a); warring.add(b); }
  // income, fatigue, cap
  for (const e of E) {
    if (!e.alive) continue;
    const id = e.id;
    tr.fatigue[id] = Math.max(0, tr.fatigue[id] + (warring.has(id) ? T.fatigueRise : -T.fatigueFall) * DT);
    // Income trickles in every tick; the per-second rate is recomputed once a second.
    if (second || tr.rate[id] === undefined) {
      const inc = incomeBreakdown(s, id);
      tr.rate[id] = inc.total; tr.cap[id] = inc.cap;
    }
    if (tr.coins[id] < tr.cap[id]) {
      const bankRate = (e.banks ?? 0) * BANK_DIVIDEND * CONFIG.ticksPerSec;
      const income = Math.min(tr.cap[id] - tr.coins[id], Math.max(0, tr.rate[id] - bankRate) * DT);
      let paid = 0;
      for (const r of s.reparations ?? []) if (r.from === id && r.until >= s.tick && E[r.to]?.alive) {
        const amount = Math.min(income - paid, income * 0.2);
        tr.coins[r.to] = (tr.coins[r.to] ?? 0) + amount; paid += amount;
      }
      tr.coins[id] += income - paid;
    }
    // Fixed dividends are additional: no city multipliers, fatigue penalty or storage cap.
    tr.coins[id] += (e.banks ?? 0) * BANK_DIVIDEND;
  }
  if (!flow) return;
  // funds of pairs no longer at war (or dead) return home
  for (const map of [tr.attack, tr.defense]) for (const k of [...map.keys()]) {
    const a = Math.floor(k / 4096), b = k % 4096;
    if (!isAtWar(s, a, b) || !E[a]?.alive || !E[b]?.alive) returnFund(s, map, k);
  }
  // the player's push ends when they stop pushing that target
  const player = E[0]?.isPlayer && !s.spectator ? 0 : -1;
  if (player === 0) for (const k of [...tr.attack.keys()]) if (Math.floor(k / 4096) === 0 && k % 4096 !== s.flow.target) returnFund(s, tr.attack, k);
  if (!second) return;
  const topUp = s.tick % (T.aiTopUpSeconds * CONFIG.ticksPerSec) === 0;
  for (const [a, b] of wars) for (const [att, def] of [[a, b], [b, a]]) {
    // AI attack top-ups every 5 seconds while solvent and not crumbling
    const k = fundKey(att, def);
    const have = tr.attack.get(k) ?? 0;
    const empty = have < enemyFlipCost(s, att, def);
    // Attacks never stop on their own: an empty fund is refilled while the treasury can pay.
    if (att === player) {
      if (s.flow.target === def && empty && tr.coins[att] >= T.flipBaseCost) allocateAttack(s, att, def, s.flow.allocShare);
    } else if (E[att]?.alive && !E[att].isPlayer && (empty || topUp) && tr.coins[att] >= T.flipBaseCost) {
      const share = T.aiBaseShare + T.aiAggressionShare * E[att].personality.aggression;
      const want = tr.coins[att] * share;
      if (empty || have < want) allocateAttack(s, att, def, empty ? share : (want - have) / Math.max(1, tr.coins[att]));
    }
    // automatic defense fund
    const dk = fundKey(def, att), dfund = tr.defense.get(dk) ?? 0;
    if (dfund < tr.coins[def] * T.defenseRefillBelow || dfund <= 0) {
      const move = tr.coins[def] * T.defenseShare;
      tr.coins[def] -= move;
      let total = dfund + move;
      for (const ally of E) if (ally.alive && ally.id !== def && ally.id !== att && isAllied(s, ally.id, def) && (tr.coins[ally.id] ?? 0) > 0) {
        const gift = tr.coins[ally.id] * T.allyShare;
        tr.coins[ally.id] -= gift; total += gift;
      }
      tr.defense.set(dk, total);
    }
  }
  // bankruptcy
  for (const e of E) {
    if (!e.alive) continue;
    if (!warring.has(e.id)) { tr.broke[e.id] = 0; continue; }
    const sol = solvency(s, e.id);
    tr.broke[e.id] = sol < T.capitulateSolvency ? tr.broke[e.id] + 1 : 0;
    if (tr.broke[e.id] >= T.capitulateSeconds) { capitulate(s, e.id); continue; }
    if (sol < 1) crumble(s, e.id);
  }
}

/** AI war gating and peace weighting. */
export const canAffordWar = (s: GameState, id: number) => s.combatMode !== "flow" || (s.treasury.coins[id] ?? Infinity) >= T.aiMinWarTreasury;
/** @deprecated kept for reference */
export const peaceMultiplier = (s: GameState, id: number) => s.combatMode === "flow" && solvency(s, id) < T.peaceSolvency ? 2 : 1;
export const unrestMultiplier = (s: GameState, id: number) => s.combatMode === "flow" && s.treasury.coins[id] !== undefined && solvency(s, id) < 1 ? 2 : 1;

/** Flow wars only end once one side can no longer pay for another flip. */
export function outOfCoins(s: GameState, a: number, b: number) {
  const broke = (x: number, y: number) => attackFund(s, x, y) + (s.treasury.coins[x] ?? 0) < T.flipBaseCost;
  return broke(a, b) || broke(b, a);
}
