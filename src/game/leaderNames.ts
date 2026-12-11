// Resolves historical rulers and field marshals for a country and scenario year.
// Tier 1: curated rows (country alias + year range). Tier 2: cultural name generator.
import { CULTURES, CULTURE_RULES, LEADER_ROWS, type CultureBank } from "./leaderNames.data";

export interface Leadership {
  ruler: { name: string; title: string };
  /** Historical commanders first (the first one is the most renowned), then generated ones. */
  marshals: string[];
  historical: boolean;
}

export const normalizeName = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ROWS = LEADER_ROWS.map(([aliases, from, to, title, ruler, marshals]) => ({
  aliases: new Set(aliases.split("|").map(normalizeName)), from, to, title, ruler,
  marshals: marshals ? marshals.split(";") : [],
}));

/** Scenario maps whose countries are provinces, states or counties rather than sovereign realms. */
const SUBNATIONAL: Record<string, { culture: string; title: string }> = {
  usaStates: { culture: "anglo", title: "Governor" },
  ukIrelandCounties: { culture: "anglo", title: "Lord Lieutenant" },
  philippinesProvinces: { culture: "latinAmerican", title: "Governor" },
};
const SCENARIO_CULTURE: Record<string, string> = { corporate2100: "corporate", atlantic: "fantasy" };

export function yearOf(date: string | undefined): number {
  const y = date ? parseInt(date.slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : 2026;
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function cultureOf(country: string, scenarioId = ""): string {
  if (SCENARIO_CULTURE[scenarioId]) return SCENARIO_CULTURE[scenarioId];
  const n = normalizeName(country);
  for (const [re, culture] of CULTURE_RULES) if (re.test(n)) return culture;
  return SUBNATIONAL[scenarioId]?.culture ?? "fantasy";
}

const eraIndex = (year: number) => (year < 500 ? 0 : year < 1500 ? 1 : year < 1900 ? 2 : 3);

/** A deterministic culturally fitting personal name; `k` picks a different person. */
export function culturalName(bank: CultureBank, seed: string, k: number): string {
  const h = hash(`${seed}#${k}`), g = bank.given[h % bank.given.length], f = bank.family[(h >>> 8) % bank.family.length];
  return bank.familyFirst ? `${f} ${g}` : `${g} ${f}`;
}

/** Rulers and commanders for one country in one scenario. `count` generated marshals are appended. */
export function leadershipFor(country: string, year: number, scenarioId = "", count = 6): Leadership {
  const n = normalizeName(country);
  const row = ROWS.find((r) => r.aliases.has(n) && year >= r.from && year <= r.to);
  const bank = CULTURES[cultureOf(country, scenarioId)] ?? CULTURES["fantasy"]!;
  const sub = SUBNATIONAL[scenarioId];
  const tribal = /tribes|chiefdoms|confederacy$/.test(n) && !row;
  const marshals = [...(row?.marshals ?? [])];
  const used = new Set(marshals);
  if (row) used.add(row.ruler);
  const ruler = row ? { name: row.ruler, title: row.title } : {
    name: culturalName(bank, country, 0),
    title: sub?.title ?? (tribal ? "Chieftain" : bank.titles[eraIndex(year)]),
  };
  used.add(ruler.name);
  for (let k = 1; marshals.length < (row?.marshals.length ?? 0) + count && k < 200; k++) {
    const name = culturalName(bank, country, k);
    if (!used.has(name)) { used.add(name); marshals.push(name); }
  }
  return { ruler, marshals, historical: !!row };
}

/** A successor for a fallen ruler: a culturally fitting name that differs for every reign. */
export function heirName(country: string, scenarioId: string, reign: number, avoid: string): string {
  const bank = CULTURES[cultureOf(country, scenarioId)] ?? CULTURES["fantasy"]!;
  for (let k = 0; k < 20; k++) {
    const name = culturalName(bank, `${country}#heir`, reign * 31 + k);
    if (name !== avoid) return name;
  }
  return `${avoid} II`;
}
