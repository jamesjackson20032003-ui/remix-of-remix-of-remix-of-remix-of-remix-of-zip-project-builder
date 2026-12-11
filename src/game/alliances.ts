import { rebuildFlowBorder } from "./flow";
// Alliances: defensive calls to arms, AI alliance forming and player proposals.
// Pure sim logic; an empire pair is never both allied and at war.
import { emitEvent } from "./events";
import { CONFIG } from "./config";
import { areaScale } from "./mapSize";
import { canInvade, canTransit, currentWars, endWar, godWarLocked, hasDefensivePact, hasNAP, isAllied, isAtWar, launch, msg, realmOf, sameRealm, type GameState } from "./state";
import { enemiesOf, militaryStrength } from "./aiStrategy";
import { adjustTrust, betrayalPenalty, DISTRUST_BELOW, trustOf } from "./factions";

const pk = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);
let answering = false;

export const alliesOf = (s: GameState, id: number): number[] =>
  s.empires.filter((e) => e.alive && realmOf(s, e.id) === e.id && e.id !== id && (isAllied(s, realmOf(s, id), e.id) || hasDefensivePact(s, id, e.id)) && !sameRealm(s, id, e.id)).map((e) => e.id);

/** Living countries `id` is currently fighting, each listed once. */
export function warsOf(s: GameState, id: number): number[] {
  const out = new Set<number>();
  for (const [a, b] of currentWars(s)) {
    const foe = a === id ? b : b === id ? a : -1;
    if (foe >= 0 && foe !== id && s.empires[foe]?.alive) out.add(foe);
  }
  return [...out];
}

/** Sign peace between two warring countries: fighting stops, armies and transports come home and
 *  a truce (`aiStrategy.truceTicks`) keeps the AI from re-declaring straight away. */
export function proposePeace(s: GameState, a: number, b: number): string {
  const A = s.empires[a], B = s.empires[b];
  if (!A?.alive || !B?.alive || a === b) return "That country is unavailable";
  if (!warsOf(s, a).includes(b)) return `You are not at war with ${B.name}`;
  if (s.overlord?.has(a) || s.overlord?.has(b)) return "Puppets follow their overlord";
  if (godWarLocked(s, a, b)) return `This war can end in ${Math.ceil(((s.godWarUntil?.get(pk(a, b)) ?? 0) - s.tick) / CONFIG.ticksPerSec)}s`;
  endWar(s, a, b);
  (s.truces ??= new Map()).set(pk(a, b), s.tick + CONFIG.aiStrategy.truceTicks);
  s.flow.revision++;
  const text = `Peace signed between ${A.name} and ${B.name} — ${Math.round(CONFIG.aiStrategy.truceTicks / CONFIG.ticksPerSec)}s truce begins`;
  msg(s, text); emitEvent(s, "peace", "Peace signed", text, [a, b]);
  return text;
}

/** The defender's direct allies join against the attacker (one level only, never transitive).
 *  An ally of both sides defends and breaks its alliance with the attacker. */
export function callToArms(s: GameState, attacker: number, defender: number) {
  if (answering) return;
  const def = realmOf(s, defender);
  if (sameRealm(s, attacker, def)) return;
  answering = true;
  try {
    for (const ally of alliesOf(s, def)) {
      const A = s.empires[ally];
      if (ally === attacker || sameRealm(s, ally, attacker) || isAtWar(s, ally, attacker)) continue;
      if (!canInvade(s, ally, attacker)) {
        s.allies.delete(pk(ally, realmOf(s, attacker)));
        s.naps.delete(pk(ally, realmOf(s, attacker)));
        s.defensivePacts.delete(pk(ally, realmOf(s, attacker)));
        adjustTrust(s, ally, -5); // abandoning one partner for another still costs some trust
        msg(s, `${A.name} breaks its alliance with ${s.empires[attacker].name} to defend ${s.empires[def].name}`);
      }
      if (!canInvade(s, ally, attacker)) continue;
      s.wars.set(pk(ally, attacker), s.tick);
      emitEvent(s, "war", "Defensive call answered", `${A.name} joins the defense of ${s.empires[def].name}`, [ally, def, attacker]);
      s.truces?.delete(pk(ally, attacker));
      msg(s, `${A.name} answers the call to arms against ${s.empires[attacker].name}`);
      adjustTrust(s, ally, 2); // honouring a call to arms builds reputation
      if (!A.isPlayer) launch(s, ally, attacker, A.troops * CONFIG.alliances.joinShare);
    }
    // Total alliances also join their partner's offensives, one level only.
    for (const ally of alliesOf(s, realmOf(s, attacker))) {
      if (!isAllied(s, ally, realmOf(s, attacker)) || !canInvade(s, ally, defender) || isAtWar(s, ally, defender)) continue;
      s.wars.set(pk(ally, defender), s.tick);
      const joined = `${s.empires[ally].name} joins ${s.empires[attacker].name} against ${s.empires[defender].name}`;
      msg(s, joined); emitEvent(s, "war", "Alliance joins the war", joined, [ally, attacker, defender]);
      if (!s.empires[ally].isPlayer) launch(s, ally, defender, s.empires[ally].troops * CONFIG.alliances.joinShare);
    }
  } finally { answering = false; }
}

/** Can these two countries become allies right now? */
function canAlly(s: GameState, a: number, b: number, kind: TreatyKind = "alliance"): string | null {
  const A = s.empires[a], B = s.empires[b];
  if (!A?.alive || !B?.alive || a === b) return "That country is unavailable";
  if (sameRealm(s, a, b)) return "Puppets follow their overlord";
  if (treatyKind(s, a, b) === kind) return "That treaty is already active";
  const rank = { none: 0, nap: 1, defensive: 2, alliance: 3 };
  if (rank[treatyKind(s, a, b)] > rank[kind]) return "End the current treaty before choosing a weaker one";
  if (s.overlord?.has(a) || s.overlord?.has(b)) return "Puppets follow their overlord";
  if (isAtWar(s, a, b)) return `You are at war with ${B.name}`;
  if (kind !== "nap" && treatyKind(s, a, b) === "none" && (alliesOf(s, a).length >= CONFIG.alliances.maxAllies || alliesOf(s, b).length >= CONFIG.alliances.maxAllies)) return "Too many alliances";
  // Never ally with someone at war with your ally (would create a war inside the alliance).
  for (const x of kind === "nap" ? [] : alliesOf(s, a)) if (isAtWar(s, x, b)) return `${B.name} is at war with your ally`;
  for (const x of kind === "nap" ? [] : alliesOf(s, b)) if (isAtWar(s, x, a)) return `${B.name}'s ally is at war with you`;
  return null;
}

/** Why `b` would want `a` as an ally: a shared enemy, or a strong shared threat. */
function allyMotive(s: GameState, a: number, b: number): boolean {
  const ea = enemiesOf(s, a), eb = enemiesOf(s, b);
  if (ea.some((x) => eb.includes(x))) return true;
  const sa = militaryStrength(s, a), sb = militaryStrength(s, b);
  return s.empires.some((x) => x.alive && x.id !== a && x.id !== b && !canTransit(s, x.id, a) && !canTransit(s, x.id, b) &&
    militaryStrength(s, x.id) > CONFIG.alliances.threatRatio * Math.max(sa, sb) && neighbors(s, x.id).has(a) && neighbors(s, x.id).has(b));
}

/** Peaceful neighbors of similar strength may settle for a non-aggression pact without a shared threat. */
export function napMotive(s: GameState, a: number, b: number): boolean {
  if (enemiesOf(s, a).length || enemiesOf(s, b).length) return false;
  const sa = Math.max(1, militaryStrength(s, a)), sb = Math.max(1, militaryStrength(s, b)), r = CONFIG.aiStrategy.napRatio;
  return sa / sb <= r && sb / sa <= r;
}
const wants = (s: GameState, a: number, b: number, kind: TreatyKind) => allyMotive(s, a, b) || (kind === "nap" && napMotive(s, a, b));

const nbCache = new WeakMap<GameState, { tick: number; map: Map<number, Set<number>> }>();
function neighbors(s: GameState, id: number): Set<number> {
  const it = neighborSteps(s);
  while (!it.next().done);
  return nbCache.get(s)!.map.get(id) ?? new Set();
}
/** Refresh the country-adjacency cache in resumable slices (no-op while it is fresh). */
export function* neighborSteps(s: GameState): Generator<void, void> {
  const c = nbCache.get(s);
  if (c && s.tick - c.tick <= 20 * areaScale(s.t.w, s.t.h)) return; // bigger maps refresh less often
  const map = new Map<number, Set<number>>(), w = s.t.w, o = s.owner;
  // Border runs repeat the same pair cell after cell: skip the sets when nothing is new.
  let lastA = -1, lastB = -1;
  const link = (a: number, b: number) => { if (a < 0 || b < 0 || a === b || (a === lastA && b === lastB)) return; lastA = a; lastB = b; const aa = map.get(a) ?? new Set<number>(), bb = map.get(b) ?? new Set<number>(); aa.add(b); bb.add(a); map.set(a, aa); map.set(b, bb); };
  // Neighbours meet only on frontier cells: walk the incrementally kept border list, not the whole grid.
  if (!s.flow.ready) { rebuildFlowBorder(s); yield; }
  const list = s.flow.border, count = s.flow.count;
  for (let k = 0; k < count; k++) {
    if ((k & 65535) === 65535) yield;
    const i = list[k];
    if (i % w < w - 1) link(o[i], o[i + 1]);
    if (i % w > 0) link(o[i], o[i - 1]);
    if (i + w < o.length) link(o[i], o[i + w]);
    if (i >= w) link(o[i], o[i - w]);
  }
  nbCache.set(s, { tick: s.tick, map });
}

/** AI countries occasionally ally with a neighbor facing the same enemy or threat.
 *  The player is never signed up automatically: AI offers wait for an answer instead. */
export function aiSeekAlliance(s: GameState, id: number, rnd = Math.random) {
  const me = s.empires[id];
  if (!me?.alive || me.isPlayer || rnd() >= CONFIG.alliances.seekChance) return;
  for (const b of neighbors(s, id)) {
    const B = s.empires[b];
    if (!B?.alive) continue;
    const kind: TreatyKind = rnd() < 0.33 ? "nap" : rnd() < 0.5 ? "defensive" : "alliance";
    if (B.isPlayer) {
      if (canOffer(s, id, b) && !canAlly(s, id, b, kind) && wants(s, id, b, kind)) { offerTreaty(s, id, kind); return; }
      continue;
    }
    if (canAlly(s, id, b, kind) || !wants(s, id, b, kind)) continue;
    signTreaty(s, id, b, kind);
    return;
  }
}

export const HEGEMON_SHARE = 0.3; // share of all land that makes a country everyone's problem
/** The country holding more than HEGEMON_SHARE of the map's land, or -1. */
export function hegemonOf(s: GameState): number {
  const need = s.t.landCount * HEGEMON_SHARE;
  for (const e of s.empires) if (e.alive && e.cells > need) return e.id;
  return -1;
}
/** Balance of power: a bot bordering other countries signs a defensive pact against a runaway giant.
 *  The player is only ever offered the pact. Returns true when a pact was signed or offered. */
export function aiCoalition(s: GameState, id: number): boolean {
  const me = s.empires[id], h = hegemonOf(s);
  if (!me?.alive || me.isPlayer || h < 0 || h === id || sameRealm(s, id, h) || treatyKind(s, id, h) !== "none") return false;
  for (const b of neighbors(s, id)) {
    const B = s.empires[b];
    if (!B?.alive || b === h || sameRealm(s, b, h) || treatyKind(s, b, h) !== "none" || canAlly(s, id, b, "defensive")) continue;
    if (B.isPlayer) { if (canOffer(s, id, b)) { offerTreaty(s, id, "defensive"); return true; } continue; }
    signTreaty(s, id, b, "defensive");
    return true;
  }
  return false;
}
/** Is a non-allied neighbour at least `ratio` times stronger than this country? */
export function overshadowed(s: GameState, id: number, ratio: number = CONFIG.alliances.threatRatio): boolean {
  const mine = militaryStrength(s, id);
  for (const b of neighbors(s, id)) if (s.empires[b]?.alive && !isAllied(s, id, b) && militaryStrength(s, b) > mine * ratio) return true;
  return false;
}

/** Only one pending offer per AI, none while cooling down, and never to an observer slot. */
function canOffer(s: GameState, from: number, to: number) {
  return to === 0 && !s.spectator && !!s.empires[0]?.isPlayer && !s.proposals?.has(from) &&
    (s.proposalCooldowns?.get(from) ?? 0) <= s.tick && (s.proposals?.size ?? 0) < CONFIG.alliances.maxOffers;
}
function offerTreaty(s: GameState, from: number, kind: TreatyKind) {
  (s.proposals ??= new Map()).set(from, { kind, tick: s.tick });
  const text = `${s.empires[from].name} offers a ${treatyLabels[kind].toLowerCase()}`;
  msg(s, text); emitEvent(s, "proposal", "Treaty offer", text, [from, 0]);
}
const coolDown = (s: GameState, from: number) => (s.proposalCooldowns ??= new Map()).set(from, s.tick + CONFIG.alliances.proposalCooldown);

/** Accept an AI offer; the treaty is re-validated because the world may have changed. */
export function acceptProposal(s: GameState, from: number): string {
  const offer = s.proposals?.get(from);
  if (!offer) return "No offer from that country";
  s.proposals!.delete(from);
  if (s.tick - offer.tick > CONFIG.alliances.proposalTicks) { coolDown(s, from); return "That offer has expired"; }
  const why = canAlly(s, 0, from, offer.kind);
  if (why) { coolDown(s, from); return why; }
  return signTreaty(s, 0, from, offer.kind);
}
export function declineProposal(s: GameState, from: number): string {
  if (!s.proposals?.delete(from)) return "No offer from that country";
  coolDown(s, from);
  const text = `You decline ${s.empires[from]?.name ?? "the"} offer`;
  msg(s, text);
  return text;
}
/** Drop offers that expired or became impossible (dead, at war, puppeted). */
export function expireProposals(s: GameState) {
  for (const [from, offer] of [...(s.proposals ?? [])]) {
    const stale = s.tick - offer.tick > CONFIG.alliances.proposalTicks || !s.empires[from]?.alive || !s.empires[0]?.alive ||
      s.spectator || isAtWar(s, 0, from) || s.overlord?.has(from) || treatyKind(s, 0, from) === offer.kind;
    if (!stale) continue;
    s.proposals!.delete(from);
    coolDown(s, from);
  }
}

export type TreatyKind = "nap" | "defensive" | "alliance";
export const treatyLabels = { none: "Neutral", nap: "Non-aggression pact", defensive: "Defensive pact", alliance: "Total alliance" };
export function treatyKind(s: GameState, a: number, b: number): TreatyKind | "none" {
  if (sameRealm(s, a, b) || isAllied(s, realmOf(s, a), realmOf(s, b))) return "alliance";
  if (hasDefensivePact(s, a, b)) return "defensive";
  return hasNAP(s, a, b) ? "nap" : "none";
}
function signTreaty(s: GameState, a: number, b: number, kind: TreatyKind): string {
  const key = pk(a, b);
  endWar(s, a, b);
  s.naps.delete(key); s.defensivePacts.delete(key); s.allies.delete(key);
  (kind === "nap" ? s.naps : kind === "defensive" ? s.defensivePacts : s.allies).add(key);
  s.flow.revision++;
  const text = `${s.empires[a].name} and ${s.empires[b].name} sign a ${treatyLabels[kind].toLowerCase()}`;
  msg(s, text); emitEvent(s, "treaty", `${treatyLabels[kind]} signed`, text, [a, b]);
  return text;
}
export function proposeTreaty(s: GameState, from: number, to: number, kind: TreatyKind): string {
  const why = canAlly(s, from, to, kind);
  if (why) return why;
  if (kind !== "nap" && trustOf(s, from) < DISTRUST_BELOW) return `${s.empires[to].name} does not trust you after past betrayals`;
  const threshold = kind === "nap" ? 0.2 : kind === "defensive" ? 0.35 : 0.5;
  if (!allyMotive(s, from, to) && militaryStrength(s, from) < threshold * militaryStrength(s, to)) return `${s.empires[to].name} declines the treaty`;
  return signTreaty(s, from, to, kind);
}
export const proposeNAP = (s: GameState, a: number, b: number) => proposeTreaty(s, a, b, "nap");
export const proposeDefensivePact = (s: GameState, a: number, b: number) => proposeTreaty(s, a, b, "defensive");
export const proposeAlliance = (s: GameState, a: number, b: number) => proposeTreaty(s, a, b, "alliance");
export function breakTreaty(s: GameState, a: number, b: number): string {
  if (sameRealm(s, a, b)) return "Puppets follow their overlord";
  if (s.overlord?.has(a) || s.overlord?.has(b)) return "Negotiate with the overlord";
  if (treatyKind(s, a, b) === "none") return "No treaty to end";
  const key = pk(a, b);
  adjustTrust(s, a, -betrayalPenalty(treatyKind(s, a, b)));
  s.allies.delete(key); s.naps.delete(key); s.defensivePacts.delete(key); s.flow.revision++;
  const text = `${s.empires[a].name} and ${s.empires[b].name} end their treaty`;
  msg(s, text); emitEvent(s, "treaty", "Treaty ended", text, [a, b]);
  return text;
}
export const breakAlliance = breakTreaty;
