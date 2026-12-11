// Leader traits and map-maker leader definitions. Pure data: the simulation in leaders.ts reads
// the effect numbers, the Map Studio and Court & Command panels read the labels.

export type LeaderTrait = "mightIsProperty" | "statelessRaider" | "blitz" | "ironwall" | "siege" | "amphibious" | "recruiter";

export const TRAIT_IDS: readonly LeaderTrait[] = ["mightIsProperty", "statelessRaider", "blitz", "ironwall", "siege", "amphibious", "recruiter"];

export const TRAITS: Record<LeaderTrait, { label: string; blurb: string }> = {
  mightIsProperty: { label: "Might is Property", blurb: "Takes half as much land again per attack, and every tile taken refills the legion; taken cities are plundered for troops" },
  statelessRaider: { label: "Stateless Raider", blurb: "Marches through any country that is not at war with it, one tile a day faster" },
  blitz: { label: "Blitz", blurb: "Attacks 15% harder and marches about a quarter faster" },
  ironwall: { label: "Iron Wall", blurb: "Ground around the legion is 40% harder to take" },
  siege: { label: "Siege Engineer", blurb: "City and capital walls count for a third less against its attacks" },
  amphibious: { label: "Marine", blurb: "Crosses seas, lakes and rivers twice as fast" },
  recruiter: { label: "Recruiter", blurb: "The legion refills twice as fast; a ruler at court boosts recruitment by another 10%" },
};

/** Effect sizes, kept together so tests and descriptions read the same numbers. */
export const TRAIT_FX = {
  mightCapture: 1.5, // capture limit multiplier per assault
  mightResupply: 0.03, // share of the full legion restored per tile taken
  mightPlunder: 0.1, // share of the defender's troops in a taken city that joins the attacker's army
  raiderSpeed: 1, // extra tiles marched per day
  blitzAttack: 1.15,
  ironwall: 1.4,
  siegeWalls: 1 / 1.5, // multiplier on the city part of the defence
  amphibiousFerry: 0.5, // multiplier on boat crossing time
  recruiterRefill: 2,
  recruiterCourt: 1.1,
};

export const hasTrait = (u: { traits?: readonly LeaderTrait[] | undefined } | null | undefined, t: LeaderTrait) => !!u?.traits?.includes(t);

/** Map-maker settings for a country's ruler. Empty fields keep the automatic historical choice. */
export interface RulerDef { name?: string | undefined; title?: string | undefined; traits?: LeaderTrait[] | undefined; size?: number | undefined }
/** Map-maker settings for one field marshal. `size` scales the corps (1 = normal). */
export interface MarshalDef { name: string; stars: number; traits?: LeaderTrait[] | undefined; size?: number | undefined; stirner?: boolean | undefined /** Max Stirner himself: breaks free instead of falling */ }
export interface CountryLeaders { ruler?: RulerDef | undefined; marshals?: MarshalDef[] | undefined }

export const MAX_CUSTOM_MARSHALS = 5;
export const SIZE_MIN = 0.5, SIZE_MAX = 3;

const clampSize = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(n * 100) / 100)) : undefined;
};
const cleanTraits = (v: unknown): LeaderTrait[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((t): t is LeaderTrait => TRAIT_IDS.includes(t as LeaderTrait)))];
  return out.length ? out : undefined;
};
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Validates leader settings read from an imported or saved map; returns undefined when nothing is set. */
export function cleanCountryLeaders(raw: unknown): CountryLeaders | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  type Raw = { name?: unknown; title?: unknown; traits?: unknown; size?: unknown; stars?: unknown };
  const r = raw as { ruler?: Raw; marshals?: unknown };
  const out: CountryLeaders = {};
  if (r.ruler && typeof r.ruler === "object") {
    const ruler: RulerDef = {};
    const name = text(r.ruler.name, 40), title = text(r.ruler.title, 30), traits = cleanTraits(r.ruler.traits), size = r.ruler.size !== undefined ? clampSize(r.ruler.size) : undefined;
    if (name) ruler.name = name;
    if (title) ruler.title = title;
    if (traits) ruler.traits = traits;
    if (size !== undefined && size !== 1) ruler.size = size;
    if (Object.keys(ruler).length) out.ruler = ruler;
  }
  if (Array.isArray(r.marshals)) {
    let stirner = false;
    const list = r.marshals.slice(0, MAX_CUSTOM_MARSHALS).flatMap((m): MarshalDef[] => {
      if (!m || typeof m !== "object") return [];
      const o = m as Raw & { stirner?: unknown };
      const def: MarshalDef = { name: text(o.name, 40) ?? "Marshal", stars: Math.max(1, Math.min(3, Math.round(Number(o.stars) || 1))) };
      const traits = cleanTraits(o.traits), size = o.size !== undefined ? clampSize(o.size) : undefined;
      if (traits) def.traits = traits;
      if (size !== undefined && size !== 1) def.size = size;
      if (o.stirner === true && !stirner) { def.stirner = true; stirner = true; } // only one Stirner
      return [def];
    });
    if (list.length) out.marshals = list;
  }
  return out.ruler || out.marshals ? out : undefined;
}
