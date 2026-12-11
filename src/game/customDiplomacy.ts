// Map Studio alliances and starting relations. Pure data + edit operations; country indices refer
// to CustomMapData.countries. Rules enforced here (and re-checked on import and at play time):
//  - a country belongs to at most one alliance; colonies follow their parent and never join one;
//  - relations (NAP, defensive pact, war) only link countries outside a shared alliance;
//  - one relation per pair; a war replaces any pact.
import type { FlagDesign } from "./flagDesign";
import type { LeaderTrait, RulerDef } from "./leaderTraits";
import { TRAIT_IDS } from "./leaderTraits";

/** Who gets land an alliance member captures. */
export type LandPolicy = "member" | "leader" | "alliance";
export const LAND_POLICIES: { id: LandPolicy; label: string; blurb: string }[] = [
  { id: "member", label: "Each member keeps it", blurb: "Whoever's troops take the land owns it" },
  { id: "leader", label: "One country takes it all", blurb: "Every captured tile goes to the chosen country" },
  { id: "alliance", label: "Alliance territory", blurb: "Captured land joins the neighbouring ally so the alliance grows as one block" },
];

export interface CustomAlliance {
  name: string;
  color: string;
  flagPick?: string | undefined;
  flagDesign?: FlagDesign | undefined;
  leader: number; // country index of the leading country, -1 = strongest member
  ruler?: RulerDef | undefined; // supreme leader: name, title, traits, size (no marshals)
  members: number[];
  land: LandPolicy;
  landTo?: number | undefined; // "leader" policy: receiving country (default: leader)
}

export type RelationKind = "nap" | "defensive" | "war";
export const RELATION_LABELS: Record<RelationKind, string> = { nap: "Non-aggression pact", defensive: "Defensive pact", war: "At war from the start" };
export interface CustomRelation { a: number; b: number; kind: RelationKind }

export interface Diplomacy { alliances?: CustomAlliance[] | undefined; relations?: CustomRelation[] | undefined }
interface Roster { countries: { colonyOf?: number | undefined; name: string }[] }
type Map_ = Diplomacy & Roster;

const ALLIANCE_COLORS = ["#c0392b", "#1f5fa8", "#2e7d32", "#7b3fa0", "#d4a017", "#00838f"];

export function allianceOf(m: Diplomacy, country: number): number {
  return (m.alliances ?? []).findIndex((a) => a.members.includes(country));
}

export function addAlliance(m: Map_, partial: Partial<CustomAlliance> = {}): number {
  const list = (m.alliances ??= []);
  let name = partial.name ?? "New Alliance", k = 2;
  while (list.some((a) => a.name === name)) name = `${partial.name ?? "New Alliance"} ${k++}`;
  const used = new Set(list.map((a) => a.color.toLowerCase()));
  list.push({ color: ALLIANCE_COLORS.find((c) => !used.has(c)) ?? "#888888", leader: -1, members: [], land: "member", ...partial, name });
  return list.length - 1;
}

export function removeAlliance(m: Diplomacy, idx: number) {
  m.alliances?.splice(idx, 1);
}

/** Add or remove a country. Joining moves it out of any other alliance and drops relations with new allies. */
export function setMember(m: Map_, alliance: number, country: number, on: boolean): string | null {
  const a = m.alliances?.[alliance];
  const c = m.countries[country];
  if (!a || !c) return "Unknown alliance or country";
  if (on) {
    if (c.colonyOf !== undefined) return `${c.name} is a colony and fights with ${m.countries[c.colonyOf]?.name ?? "its parent"}`;
    for (const other of m.alliances ?? []) if (other !== a) dropMember(other, country);
    if (!a.members.includes(country)) a.members.push(country);
    m.relations = (m.relations ?? []).filter((r) => !(a.members.includes(r.a) && a.members.includes(r.b)));
  } else dropMember(a, country);
  return null;
}

function dropMember(a: CustomAlliance, country: number) {
  a.members = a.members.filter((x) => x !== country);
  if (a.leader === country) a.leader = -1;
  if (a.landTo === country) a.landTo = undefined;
}

export function relationOf(m: Diplomacy, a: number, b: number): CustomRelation | undefined {
  return m.relations?.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
}

/** Set (or clear with null) the starting relation between two countries. Returns an error message when refused. */
export function setRelation(m: Map_, a: number, b: number, kind: RelationKind | null): string | null {
  if (a === b) return "Pick two different countries";
  const A = m.countries[a], B = m.countries[b];
  if (!A || !B) return "Unknown country";
  if (A.colonyOf !== undefined || B.colonyOf !== undefined) return "Colonies follow their parent's diplomacy";
  const al = allianceOf(m, a);
  if (kind && al >= 0 && al === allianceOf(m, b)) return `${A.name} and ${B.name} are in the same alliance`;
  m.relations = (m.relations ?? []).filter((r) => !((r.a === a && r.b === b) || (r.a === b && r.b === a)));
  if (kind) m.relations.push({ a: Math.min(a, b), b: Math.max(a, b), kind });
  return null;
}

/** Keeps indices valid after deleting country `idx` (later indices shift down). */
export function shiftDiplomacy(m: Diplomacy, idx: number) {
  const sh = (v: number) => (v > idx ? v - 1 : v);
  for (const a of m.alliances ?? []) {
    a.members = a.members.filter((x) => x !== idx).map(sh);
    a.leader = a.leader === idx ? -1 : sh(a.leader);
    a.landTo = a.landTo === undefined || a.landTo === idx ? undefined : sh(a.landTo);
  }
  m.relations = (m.relations ?? []).filter((r) => r.a !== idx && r.b !== idx).map((r) => ({ ...r, a: sh(r.a), b: sh(r.b) }));
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Validates diplomacy from an imported/saved file against the roster; drops anything that breaks the rules. */
export function cleanDiplomacy(raw: { alliances?: unknown; relations?: unknown }, countries: Roster["countries"]): Diplomacy {
  const n = countries.length, ok = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
  const taken = new Set<number>(), alliances: CustomAlliance[] = [];
  for (const r of Array.isArray(raw.alliances) ? (raw.alliances as Record<string, unknown>[]).slice(0, 200) : []) {
    if (!r || typeof r !== "object") continue;
    const members = [...new Set(Array.isArray(r["members"]) ? (r["members"] as unknown[]).filter(ok) : [])]
      .filter((c) => countries[c]?.colonyOf === undefined && !taken.has(c));
    members.forEach((c) => taken.add(c));
    const rulerRaw = r["ruler"] as Record<string, unknown> | undefined;
    const traits = Array.isArray(rulerRaw?.["traits"]) ? (rulerRaw["traits"] as unknown[]).filter((t): t is LeaderTrait => TRAIT_IDS.includes(t as LeaderTrait)) : [];
    const size = Number(rulerRaw?.["size"]);
    const ruler: RulerDef = {
      ...(text(rulerRaw?.["name"], 60) ? { name: text(rulerRaw?.["name"], 60) } : {}),
      ...(text(rulerRaw?.["title"], 40) ? { title: text(rulerRaw?.["title"], 40) } : {}),
      ...(traits.length ? { traits } : {}),
      ...(Number.isFinite(size) && size !== 1 ? { size: Math.max(0.5, Math.min(3, size)) } : {}),
    };
    const leader = ok(r["leader"]) && members.includes(r["leader"]) ? r["leader"] : -1;
    const landTo = ok(r["landTo"]) && members.includes(r["landTo"]) ? r["landTo"] : undefined;
    const land: LandPolicy = r["land"] === "leader" || r["land"] === "alliance" ? r["land"] : "member";
    alliances.push({
      name: text(r["name"], 60) ?? "Alliance", color: /^#[0-9a-f]{6}$/i.test(String(r["color"])) ? String(r["color"]) : "#888888",
      ...(typeof r["flagPick"] === "string" ? { flagPick: r["flagPick"] } : {}),
      ...(r["flagDesign"] && typeof r["flagDesign"] === "object" ? { flagDesign: r["flagDesign"] as FlagDesign } : {}),
      leader, members, land, ...(landTo !== undefined ? { landTo } : {}), ...(Object.keys(ruler).length ? { ruler } : {}),
    });
  }
  const out: Map_ = { countries, alliances, relations: [] };
  for (const r of Array.isArray(raw.relations) ? (raw.relations as Record<string, unknown>[]).slice(0, 5000) : []) {
    const kind = r?.["kind"];
    if (!ok(r?.["a"]) || !ok(r?.["b"]) || (kind !== "nap" && kind !== "defensive" && kind !== "war")) continue;
    setRelation(out, r["a"], r["b"], kind);
  }
  return { alliances, relations: out.relations ?? [] };
}

/** The leading country of an alliance: the chosen leader, else the member with the most land. */
export function allianceLeader(a: CustomAlliance, counts: number[]): number {
  if (a.leader >= 0 && a.members.includes(a.leader)) return a.leader;
  return a.members.reduce((best, m) => ((counts[m] ?? 0) > (counts[best] ?? -1) ? m : best), a.members[0] ?? -1);
}

/** A country that becomes a colony leaves its alliance and loses its own relations (it follows its parent). */
export function detachColony(m: Diplomacy, country: number) {
  for (const a of m.alliances ?? []) dropMember(a, country);
  m.relations = (m.relations ?? []).filter((r) => r.a !== country && r.b !== country);
}
