// AI war strategy: who to declare war on, when to pounce on a distracted neighbor, and when an
// overstretched country sues for a separate peace. Pure: reads sim state, returns decisions.
import { CONFIG } from "./config";
import { canInvade, currentWars, godWarLocked, isAllied, type GameState } from "./state";
import { exhaustionOf } from "./missiles";

// Per-tick caches: strength and war lists are read many times per AI decision on maps with hundreds of countries.
const cache = new WeakMap<GameState, { key: string; str: Float64Array; wars: Map<number, number[]> }>();
function tickCache(s: GameState) {
  const key = `${s.tick}|${s.wars.size}|${s.offensives.length}|${s.fleets.length}`;
  let c = cache.get(s);
  if (c && c.key === key) return c;
  const str = new Float64Array(s.empires.length);
  for (const e of s.empires) if (e.alive) str[e.id] = Math.max(0, e.troops);
  for (const o of s.offensives) if (s.empires[o.from]?.alive) str[o.from] += Math.max(0, o.troops);
  for (const f of s.fleets) if (s.empires[f.empire]?.alive) str[f.empire] += Math.max(0, f.troops);
  const wars = new Map<number, number[]>();
  const add = (a: number, b: number) => { const l = wars.get(a); if (!l) wars.set(a, [b]); else if (!l.includes(b)) l.push(b); };
  for (const [a, b] of currentWars(s)) { add(a, b); add(b, a); }
  c = { key, str, wars };
  cache.set(s, c);
  return c;
}

/** Troops an empire can bring to bear: reserve plus armies in the field and in transit. */
export const militaryStrength = (s: GameState, id: number): number => (s.empires[id]?.alive ? tickCache(s).str[id] ?? 0 : 0);

export const enemiesOf = (s: GameState, id: number): number[] => tickCache(s).wars.get(id) ?? [];

/** A country plus every living ally that would come to its aid. */
export function coalitionStrength(s: GameState, id: number, exclude = -1): number {
  let n = militaryStrength(s, id);
  for (const e of s.empires) if (e.alive && e.id !== id && e.id !== exclude && isAllied(s, id, e.id)) n += militaryStrength(s, e.id);
  return n;
}

/** 0..1+: how weakened or distracted a country is (other wars, occupied capital, encirclement). */
export function opportunity(s: GameState, foe: number, me: number): number {
  const own = militaryStrength(s, foe);
  let score = 0;
  const others = enemiesOf(s, foe).filter((x) => x !== me);
  if (others.length) {
    const pressure = others.reduce((n, x) => n + militaryStrength(s, x), 0);
    score += Math.min(0.8, pressure / Math.max(1, own) * 0.4);
  }
  const cap = s.capital[foe];
  if (cap >= 0 && s.owner[cap] !== foe) score += 0.5;
  // Allies already fighting this foe make joining in attractive.
  if (others.some((x) => isAllied(s, x, me))) score += 0.3;
  return score;
}

/** Multiplier on a foe's strength from its missile silos and SAM sites (offset slightly by our own silos). */
export function deterrence(s: GameState, foe: number, me: number): number {
  const A = CONFIG.aiStrategy, ms = s.missiles;
  if (!ms) return 1;
  let silos = 0, sams = 0, mine = 0;
  for (const x of ms.silos ?? []) { if (x.owner === foe || isAllied(s, x.owner, foe)) silos++; else if (x.owner === me) mine++; }
  for (const x of ms.sams ?? []) if (x.owner === foe || isAllied(s, x.owner, foe)) sams++;
  return Math.max(1, 1 + silos * A.deterSilo + sams * A.deterSam - mine * A.ownSiloEdge);
}

export interface WarPick { foe: number; ratio: number; need: number; opportunity: number; score: number }

/** Best war target among `candidates`, or null when no war is wise: a strength ratio that clears a
 * personality-scaled bar, discounted for foes already fighting elsewhere and raised by their missile/SAM
 * deterrent, with a much higher bar (and a hard cap) for opening another front. Computer countries never
 * pick the player, never pile onto a country that already has `maxAttackers` enemies, and new AI wars are
 * staggered by `warGapTicks` so rivals don't all strike at once. */
export function pickWarTarget(s: GameState, me: number, candidates: Iterable<number>, random: () => number = Math.random, opportunistOnly = false): WarPick | null {
  const A = CONFIG.aiStrategy, e = s.empires[me];
  if (!e?.alive) return null;
  const current = enemiesOf(s, me);
  if (current.length >= A.maxWars) return null;
  if (s.lastAiWar !== undefined && s.tick - s.lastAiWar < A.warGapTicks) return null;
  const mine = militaryStrength(s, me);
  const committed = current.reduce((n, x) => n + coalitionStrength(s, x, me), 0);
  if (current.length && committed > mine * A.committedLimit) return null;
  const free = Math.max(0, mine - committed * 0.7);
  const need = Math.max(0.6, A.baseNeed - A.aggressionNeed * e.personality.aggression) + (current.length ? A.secondFrontNeed : 0);
  let best: WarPick | null = null;
  for (const foe of candidates) {
    const f = s.empires[foe];
    if (!f?.alive || !canInvade(s, me, foe) || current.includes(foe)) continue;
    if (f.isPlayer && (!A.targetPlayer || s.spectator || s.tick < A.playerGraceTicks)) continue;
    if (enemiesOf(s, foe).length >= A.maxAttackers) continue;
    if (s.overlord?.get(foe) === me || s.overlord?.get(me) === foe) continue;
    if ((s.truces?.get(me < foe ? me * 4096 + foe : foe * 4096 + me) ?? -1) > s.tick) continue; // recent peace holds
    const opp = opportunity(s, foe, me);
    if (opportunistOnly && opp < A.opportunityScore) continue;
    const theirs = coalitionStrength(s, foe, me) * (1 - Math.min(0.6, opp * 0.5)) * deterrence(s, foe, me);
    const ratio = free / Math.max(1, theirs);
    const bar = need * (1 - Math.min(0.35, opp * 0.3));
    if (ratio < bar) continue;
    const score = ratio / bar + opp + random() * 0.2;
    if (!best || score > best.score) best = { foe, ratio, need: bar, opportunity: opp, score };
  }
  return best;
}

/** Enemy to make a separate peace with when fighting a losing multi-front war, or -1. Never the player,
 * never a god-forced war, and only after the war has run a while. */
export function peaceTarget(s: GameState, me: number, conference = false): number {
  const A = CONFIG.aiStrategy;
  const foes = enemiesOf(s, me);
  if (foes.length < 2) return -1;
  const enemyTotal = foes.reduce((n, x) => n + militaryStrength(s, x), 0);
  if (enemyTotal <= militaryStrength(s, me) * A.overstretched) return -1;
  let best = -1, bs = -Infinity;
  for (const foe of foes) {
    if ((!conference && s.empires[foe]?.isPlayer) || godWarLocked(s, me, foe)) continue;
    const started = s.wars.get(me < foe ? me * 4096 + foe : foe * 4096 + me);
    if (started !== undefined && s.tick - started < A.peaceMinTicks) continue;
    const str = militaryStrength(s, foe);
    if (str > bs) { bs = str; best = foe; }
  }
  return best;
}

const warStart = (s: GameState, a: number, b: number) => s.wars.get(a < b ? a * 4096 + b : b * 4096 + a);

/** Enemy a bombarded, war-exhausted AI sues for peace with, or -1: needs exhaustion of at least `exhaustedAt`
 * and a war at least `exhaustedPeaceTicks` old. Prefers the enemy wearing it down hardest (strongest).
 * Never the player (the player decides their own wars), never a god-forced war. */
export function exhaustedPeace(s: GameState, me: number, conference = false): number {
  const A = CONFIG.aiStrategy;
  if (s.empires[me]?.isPlayer || exhaustionOf(s, me) < A.exhaustedAt) return -1;
  let best = -1, bs = -Infinity;
  for (const foe of enemiesOf(s, me)) {
    if ((!conference && s.empires[foe]?.isPlayer) || godWarLocked(s, me, foe)) continue;
    const started = warStart(s, me, foe);
    if (started !== undefined && s.tick - started < A.exhaustedPeaceTicks) continue;
    const str = militaryStrength(s, foe);
    if (str > bs) { bs = str; best = foe; }
  }
  return best;
}

/** War-weariness timing for a pair: bombardment exhaustion on either side shortens the grace period
 * (by up to `wearinessCut`) and multiplies the per-tick peace chance (up to 5x at full exhaustion). */
export function weariness(s: GameState, a: number, b: number): { grace: number; chance: number } {
  const x = Math.min(1, Math.max(exhaustionOf(s, a), exhaustionOf(s, b)) / CONFIG.missiles.exhaustion.max);
  return { grace: CONFIG.warWearinessTicks * (1 - CONFIG.aiStrategy.wearinessCut * x), chance: CONFIG.peaceChancePerTick * (1 + 4 * x) };
}

/** Enemy an AI at war should press with a (counter-)offensive, or -1: a bordering war enemy (player included)
 * against which it has no offensive yet, or whose offensive has fallen below `pressRefill` of its reserve.
 * Allies that answered a call to arms use the same path, so they keep fighting instead of attacking once. */
/** Every bordering war enemy an AI should press at once (multi-front): same rule as `pressTarget`, ordered by its score.
 * The caller splits one press budget across them so secondary borders get real armies, not just pickets. */
export function pressTargets(s: GameState, me: number, bordering: Iterable<number>): { foe: number; reinforce: boolean }[] {
  const A = CONFIG.aiStrategy, e = s.empires[me];
  if (!e?.alive || e.isPlayer) return [];
  const foes = new Set(enemiesOf(s, me)), out: { foe: number; reinforce: boolean; score: number }[] = [];
  for (const foe of bordering) {
    if (!foes.has(foe) || !s.empires[foe]?.alive) continue;
    const off = s.offensives.find((o) => o.from === me && o.target === foe);
    if (off && off.troops >= e.troops * A.pressRefill) continue;
    out.push({ foe, reinforce: !!off, score: (s.empires[foe].isPlayer ? A.playerFocus : 0) - militaryStrength(s, foe) / Math.max(1, militaryStrength(s, me)) });
  }
  return out.sort((a, b) => b.score - a.score).map(({ foe, reinforce }) => ({ foe, reinforce }));
}

export function pressTarget(s: GameState, me: number, bordering: Iterable<number>): { foe: number; reinforce: boolean } | null {
  return pressTargets(s, me, bordering)[0] ?? null;
}
