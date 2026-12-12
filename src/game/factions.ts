// Factions (multilateral blocs), reputation and subsidies. Pure sim helpers: countries keep their
// own IDs, armies, treasuries and treaties — a faction is derived from the total-alliance graph,
// and the "unified alliance" look is presentation only.
import { isAllied, realmOf, type Bloc, type GameState } from "./state";

/** `bloc` is set when the faction is (mostly) a map-maker alliance: its name, colour and flag win. */
export interface Faction { id: number; leader: number; members: number[]; name: string; bloc?: Bloc }

const SUFFIX = ["Coalition", "Entente", "League", "Pact", "Concord", "Alliance"];
const cache = new WeakMap<GameState, { key: string; list: Faction[]; map: Int16Array }>();

/** Blocs of two or more countries linked by total alliances (puppets count through their overlord). */
export function factionsOf(s: GameState): Faction[] { return build(s).list; }

/** Country ID → faction leader ID (itself, or its overlord, when not in a faction). */
export function factionLeaderMap(s: GameState): Int16Array { return build(s).map; }

export function factionOf(s: GameState, id: number): Faction | null {
  const root = realmOf(s, id);
  return factionsOf(s).find((f) => f.members.includes(root)) ?? null;
}

const quick = new WeakMap<GameState, string>();
function build(s: GameState) {
  // Cheap same-day check first; the full key below is rebuilt at most once per day or diplomatic change.
  let alive = 0; for (const e of s.empires) if (e.alive) alive++;
  const q = `${s.tick}|${s.empires.length}|${alive}|${s.allies.size}|${s.overlord?.size ?? 0}|${s.empires[0]?.name ?? ""}`;
  const prev = cache.get(s);
  if (prev && quick.get(s) === q) return prev;
  quick.set(s, q);
  const key = `${s.empires.length}|${s.empires[0]?.name ?? ""}|${[...s.allies].sort().join(",")}|${s.empires.map((e) => (e.alive ? 1 : 0)).join("")}|${[...(s.overlord ?? [])].join(",")}|${Math.floor(s.tick / 50)}`;
  const hit = cache.get(s);
  if (hit && hit.key === key) return hit;
  const n = s.empires.length, roots = s.empires.filter((e) => e.alive && realmOf(s, e.id) === e.id).map((e) => e.id);
  const seen = new Set<number>(), list: Faction[] = [];
  for (const r of roots) {
    if (seen.has(r)) continue;
    const members: number[] = [], stack = [r]; seen.add(r);
    while (stack.length) {
      const a = stack.pop()!; members.push(a);
      for (const b of roots) if (!seen.has(b) && isAllied(s, a, b)) { seen.add(b); stack.push(b); }
    }
    if (members.length < 2) continue;
    members.sort((a, b) => a - b);
    // A map-maker alliance claims the component holding most of its members; its leader leads
    // while alive and still inside, otherwise the strongest member takes over.
    let bloc: Bloc | undefined, best = 0;
    for (const b of s.blocs ?? []) {
      const k = members.filter((m) => b.members.has(s.empires[m]!)).length;
      if (k > best && !list.some((f) => f.bloc === b)) { best = k; bloc = b; }
    }
    const strongest = members.reduce((b, m) => (power(s, m) > power(s, b) ? m : b), members[0]!);
    const leader = bloc && bloc.leader.alive && members.includes(bloc.leader.id) ? bloc.leader.id : strongest;
    const L = s.empires[leader]!;
    list.push({ id: members[0]!, leader, members, name: bloc?.name ?? `${L.name} ${SUFFIX[members[0]! % SUFFIX.length]}`, ...(bloc ? { bloc } : {}) });
  }
  const map = new Int16Array(n);
  for (let i = 0; i < n; i++) map[i] = realmOf(s, i);
  for (const f of list) for (let i = 0; i < n; i++) if (f.members.includes(map[i]!)) map[i] = f.leader;
  const out = { key, list, map };
  cache.set(s, out);
  return out;
}
const power = (s: GameState, id: number) => (s.empires[id]?.troops ?? 0) + (s.empires[id]?.cells ?? 0) * 2;

// ---- Reputation: how far other countries trust `id` (0–100, neutral 50). ----
export const NEUTRAL_TRUST = 50;
export const DISTRUST_BELOW = 25;
export function trustOf(s: GameState, id: number): number { return s.trust?.get(id) ?? NEUTRAL_TRUST; }
export function adjustTrust(s: GameState, id: number, delta: number) {
  (s.trust ??= new Map()).set(id, Math.max(0, Math.min(100, trustOf(s, id) + delta)));
}
/** Reputation slowly heals toward neutral (1 point per 60 days) and good standing fades just as slowly. */
export function recoverTrust(s: GameState) {
  if (!s.trust || s.tick % 60 !== 0) return;
  for (const [id, v] of s.trust) s.trust.set(id, v < NEUTRAL_TRUST ? v + 1 : v > NEUTRAL_TRUST ? v - 1 : v);
}
/** Breaking a total alliance costs 20 trust, any weaker treaty 10. */
export const betrayalPenalty = (kind: string) => (kind === "alliance" ? 20 : 10);

// ---- Subsidies: hand part of your treasury to a treaty partner. ----
export const SUBSIDY_SHARE = 0.1;
export const SUBSIDY_TRUST = 3;
export function sendSubsidy(s: GameState, from: number, to: number, hasTreaty: boolean): string {
  const A = s.empires[from], B = s.empires[to];
  if (!A?.alive || !B?.alive || from === to) return "That country is unavailable";
  if (!hasTreaty) return "Subsidies need a treaty first";
  const coins = s.treasury.coins;
  const amount = Math.floor((coins[from] ?? 0) * SUBSIDY_SHARE);
  if (amount < 1) return "Your treasury is empty";
  coins[from] = (coins[from] ?? 0) - amount;
  coins[to] = (coins[to] ?? 0) + amount;
  adjustTrust(s, from, SUBSIDY_TRUST);
  return `You send $${amount.toLocaleString()} to ${B.name}`;
}

/** Label-grid input for "alliances as one state": every faction member's cells carry the
 *  leader's ID and the leader's slot carries the faction name, so contiguous allies get ONE label. */
export function unifiedLabelInput(s: GameState): { owner: Int16Array; names: string[] } {
  const lead = factionLeaderMap(s), owner = s.owner.slice() as Int16Array;
  const names = s.empires.map((e) => e.name);
  for (const f of factionsOf(s)) names[f.leader] = f.name;
  for (let i = 0; i < owner.length; i++) { const o = owner[i]; if (o >= 0) owner[i] = lead[o] ?? o; }
  return { owner, names };
}

/** Map colour for a country in "alliances as one state" + one colour: its alliance's colour
 *  (map-maker colour, else the leader's), or its own colour outside any alliance. */
export function factionColor(s: GameState, id: number): [number, number, number] | undefined {
  const f = factionOf(s, id);
  if (!f) return undefined;
  return f.bloc?.color ?? s.empires[f.leader]?.color;
}

/** Studio alliances' land policy: who receives a tile that `taker` captures. */
export function blocLandTaker(s: GameState, cell: number, taker: number): number {
  const me = s.empires[taker];
  if (!me || !s.blocs?.some((x) => x.land !== "member" && x.members.has(me))) return taker; // cheap exit for the hot path
  const f = factionOf(s, taker);
  const b = f?.bloc;
  // Only captures by members still inside the alliance follow its policy; land never goes to a
  // country that has left (it could now be neutral or an enemy).
  if (!f || !b || b.land === "member" || !b.members.has(me)) return taker;
  if (b.land === "leader") {
    const to = b.landTo.alive && f.members.includes(realmOf(s, b.landTo.id)) ? realmOf(s, b.landTo.id) : f.leader;
    return s.empires[to]?.alive ? to : taker;
  }
  // "alliance": the member already holding most neighbouring ground absorbs the tile, so the
  // alliance's territory grows as one continuous block instead of scattered enclaves.
  const { w } = s.t, x = cell % w, owner = s.owner, tally = new Map<number, number>();
  const look = (k: number) => { const o = owner[k]; if (o !== undefined && o >= 0 && f.members.includes(realmOf(s, o))) tally.set(realmOf(s, o), (tally.get(realmOf(s, o)) ?? 0) + 1); };
  if (x > 0) look(cell - 1);
  if (x < w - 1) look(cell + 1);
  if (cell >= w) look(cell - w);
  if (cell + w < owner.length) look(cell + w);
  let pick = taker, most = tally.get(taker) ?? 0;
  for (const [m, k] of tally) if (k > most && s.empires[m]?.alive) { pick = m; most = k; }
  return pick;
}

/** Flag override for a faction in unified view: the alliance's own flag when the map-maker set one. */
export function factionFlag(s: GameState, id: number): { flagSvg?: string; flagPick?: string } | null {
  const b = factionOf(s, id)?.bloc;
  if (!b || (!b.flagSvg && !b.flagPick)) return null;
  return { ...(b.flagSvg ? { flagSvg: b.flagSvg } : {}), ...(b.flagPick ? { flagPick: b.flagPick } : {}) };
}
