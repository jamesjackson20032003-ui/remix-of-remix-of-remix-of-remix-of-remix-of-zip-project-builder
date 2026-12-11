import { combatMult } from "./air";
import { biomeCombat, recordMilitaryLoss } from "./demographics";
import { CONFIG } from "./config";
import { LAND } from "./terrain";
import { canTakeCity, cityDefense, cityOperationsMultiplier } from "./capitalBattles";
import { capture, isAtWar, realmPeers, type GameState } from "./state";
import { warfareFlowMult } from "./warfare";
import { attackFund, cityZoneMult, fundFactor, momentum, payFlip, startTreasury } from "./treasury";

export type CombatMode = "flow" | "fronts" | "tokens";
export type FlowPace = keyof typeof CONFIG.flowPaces;
export interface FlowState {
  border: Int32Array;
  positions: Int32Array;
  count: number;
  ready: boolean;
  dirty: Set<number>;
  revision: number;
  target: number | null;
  aggression: number;
  takenFrom: Int32Array;
  takenAt: Int32Array;
  allocShare: number; // player's chosen share for automatic attack refills
  surge: number[]; // per-empire momentum, drifts so fronts speed up and stall
}

export function createFlowState(n: number): FlowState {
  return { border: new Int32Array(n), positions: new Int32Array(n).fill(-1), count: 0, ready: false,
    dirty: new Set(), revision: 0, target: null, aggression: 0.3,
    takenFrom: new Int32Array(n).fill(-1), takenAt: new Int32Array(n), allocShare: 0.25, surge: [] };
}

export function flowNeighbors(s: GameState, c: number): number[] {
  const w = s.t.w, n = s.owner.length, x = c % w;
  return [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1];
}
export const flowPassable = (s: GameState, c: number) => c >= 0 && c < s.owner.length &&
  !s.missiles?.voidCells?.has(c) && s.t.terrain[c] === LAND && (!s.t.river[c] || Boolean(s.t.ford[c])) && (!s.t.playable || Boolean(s.t.playable[c]));

function updateBorderCell(s: GameState, c: number) {
  if (c < 0) return;
  const f = s.flow;
  const border = flowPassable(s, c) && flowNeighbors(s, c).some((m) => flowPassable(s, m) && s.owner[m] !== s.owner[c]);
  const pos = f.positions[c];
  if (border && pos < 0) { f.positions[c] = f.count; f.border[f.count++] = c; }
  else if (!border && pos >= 0) {
    const last = f.border[--f.count];
    f.border[pos] = last; f.positions[last] = pos; f.positions[c] = -1;
  }
}
export function rebuildFlowBorder(s: GameState) {
  s.flow.count = 0; s.flow.positions.fill(-1); s.flow.ready = true;
  for (let c = 0; c < s.owner.length; c++) updateBorderCell(s, c);
}
export function markFlowChange(s: GameState, c: number) {
  s.flow.revision++;
  for (const m of [c, ...flowNeighbors(s, c)]) {
    if (m < 0) continue;
    s.flow.dirty.add(m);
    if (s.flow.ready) updateBorderCell(s, m);
  }
}
export function flowStepsPerSecond(pace: FlowPace, speed = 1) {
  return CONFIG.flowStepsPerSecond * CONFIG.flowPaces[pace] * speed;
}

export function flowFlipChance(s: GameState, from: number, to: number, source: number, target: number): number {
  const a = s.empires[from], b = s.empires[to];
  if (!a?.alive) return 0;
  if (a.isPlayer && s.flow.target !== to) return 0;
  const bridge = s.t.bridge?.[target] ? CONFIG.bridgeCaptureBonus : 1;
  const city = cityZoneMult(s, target);
  if (to < 0) {
    if ((s.treasury.coins[from] ?? startTreasury(a.cells)) < CONFIG.treasury.neutralCost) return 0;
    return Math.min(1, bridge * city * CONFIG.flowNeutralChance * cityOperationsMultiplier(s, from, CONFIG.capitalExpansionMult));
  }
  if (!b?.alive || !isAtWar(s, from, to)) return 0;
  if (attackFund(s, from, to) <= 0) return 0; // a push only runs while its attack fund lasts
  const aggression = a.isPlayer ? s.flow.aggression : a.personality.aggression;
  const rawRatio = (a.cells + 30) / (a.cells + b.cells + 60);
  const ratio = 0.5 + (rawRatio - 0.5) * CONFIG.flowSizeInfluence;
  const river = (s.t.river[source] || s.t.river[target]) && !(s.t.ford[source] || s.t.ford[target]);
  const terrain = (river ? CONFIG.flowRiverPenalty : 1) * warfareFlowMult(s, target);
  const cohesion = 0.6 + 0.2 * flowNeighbors(s, target).filter((c) => c >= 0 && s.owner[c] === from).length;
  const command = combatMult(s, from, to) / combatMult(s, to, from); // marshals on both sides of the front
  const climate = biomeCombat(s, from, to, target);
  const arms = s.goods.stock.arms[from] === 0 ? CONFIG.goods.armsShortage : 1;
  const defenseArms = s.goods.stock.arms[to] === 0 ? CONFIG.goods.armsShortage : 1;
  const fuel = s.goods.stock.fuel[from] === 0 ? CONFIG.goods.fuelShortage : 1;
  return Math.min(1, arms / defenseArms * fuel * climate.attack / climate.defense * command * CONFIG.flowBaseChance * ratio * aggression * terrain * cohesion * fundFactor(s, from, to) * momentum(s, from, to) * bridge * city * cityOperationsMultiplier(s, from, CONFIG.capitalExpansionMult));
}

function tryFlip(s: GameState, source: number, target: number, random: () => number): boolean {
  if (!flowPassable(s, source) || !flowPassable(s, target)) return false;
  let from = s.owner[source];
  const to = s.owner[target];
  if (from < 0 || from === to) return false;
  if (to >= 0 && s.overlord?.size) {
    // Realm partners push along each other's borders, so puppet armies fight beside their overlord.
    const side = [from, ...realmPeers(s, from)].filter((id) => isAtWar(s, id, to));
    if (side.length) from = side[Math.floor(random() * side.length)];
  }
  const chance = flowFlipChance(s, from, to, source, target);
  if (chance <= 0 || random() >= chance) return false;
  if (s.capitalAt[target] >= 0 || s.importantAt[target] >= 0) {
    const fund = to >= 0 ? attackFund(s, from, to) : s.treasury.coins[from] ?? 0;
    const defense = CONFIG.capitalGarrison * (s.importantAt[target] >= 0 ? CONFIG.importantCityStrength : 1) * cityDefense(s, target);
    if (!canTakeCity(s, target, from, fund * 20, defense)) return false; // coins hit harder than troops in a siege
  }
  if (!payFlip(s, from, to)) return false;
  if (s.flow.takenFrom) { s.flow.takenFrom[target] = to; s.flow.takenAt[target] = s.flow.revision; }
  if (to >= 0 && s.demography) {
    const a = s.empires[from];
    if (a) { const loss = Math.min(a.troops, Math.max(0.001, a.troops / Math.max(1, a.cells) * 0.08) * biomeCombat(s, from, to, target).attrition); a.troops -= loss; recordMilitaryLoss(s, from, loss, to); }
  }
  capture(s, target, from);
  return true;
}

export function flowCleanup(s: GameState, budget = CONFIG.maxFlipsPerFrame): number {
  if (!s.flow.ready) rebuildFlowBorder(s);
  const flips: [number, number][] = [];
  for (let k = 0; k < s.flow.count && flips.length < budget; k++) {
    const c = s.flow.border[k], from = s.owner[c];
    if (from < 0 || s.capitalAt[c] >= 0 || s.importantAt[c] >= 0) continue;
    const neighbors = flowNeighbors(s, c).filter((m) => flowPassable(s, m));
    if (neighbors.some((m) => s.owner[m] === from)) continue;
    for (const m of neighbors) {
      const to = s.owner[m];
      if (to < 0 || !isAtWar(s, from, to) || !s.empires[to]?.alive) continue;
      if (neighbors.filter((n) => s.owner[n] === to).length >= 3) { flips.push([c, to]); break; }
    }
  }
  for (const [c, to] of flips) capture(s, c, to);
  return flips.length;
}

export function flowStep(s: GameState, random: () => number = Math.random, budget = CONFIG.maxFlipsPerFrame): number {
  if (s.phase !== "play" || s.combatMode !== "flow" || budget <= 0) return 0;
  if (!s.flow.ready) rebuildFlowBorder(s);
  let flips = 0;
  const samples = Math.min(Math.ceil(s.t.landCount * CONFIG.flowSampleRate), s.flow.count * CONFIG.flowMaxSamplesPerBorderCell, 150_000); // hard cap keeps late-game world wars inside the frame budget
  const w = s.t.w, n = s.owner.length;
  for (let k = 0; k < samples && flips < budget && s.flow.count > 0; k++) {
    const source = s.flow.border[Math.floor(random() * s.flow.count)];
    const dir = Math.floor(random() * 4), x = source % w;
    const target = dir === 0 ? (x > 0 ? source - 1 : -1) : dir === 1 ? (x < w - 1 ? source + 1 : -1) : dir === 2 ? source - w : (source + w < n ? source + w : -1);
    if (target < 0) continue;
    // Cheap pre-check skips same-owner and impassable pairs before any expensive work.
    if (s.owner[target] === s.owner[source]) continue;
    if (tryFlip(s, source, target, random)) flips++;
  }
  return flips + flowCleanup(s, budget - flips);
}

/** Supply attrition advances at the economy clock, never the faster visual clock. */
export function stepFlowSurge(s: GameState, random: () => number = Math.random) {
  const sg = s.flow.surge;
  for (const e of s.empires) {
    const v = sg[e.id] ?? 1;
    // Random walk pulled gently back toward 1: bursts of momentum, then lulls.
    sg[e.id] = Math.min(CONFIG.flowSurgeMax, Math.max(CONFIG.flowSurgeMin, v + (random() - 0.5) * 2 * CONFIG.flowSurgeStep + (1 - v) * 0.02));
  }
}

export function stepFlowSupply(s: GameState) {
  stepFlowSurge(s);
}
