import { flagLibrary } from "./flags";
import { culturalName } from "./leaderNames";
import { CULTURES } from "./leaderNames.data";
import type { GameState } from "./state";

export const COUNTRY_LIMIT = 250;
export const canAddCountry = (s: GameState) => s.empires.length < 4096 && s.empires.filter((e) => e.alive && e.cells > 0).length < COUNTRY_LIMIT;
const normal = (name: string) => name.trim().toLocaleLowerCase();

/** Whether a name has a flag in the customisation library. */
export function hasLibraryFlag(name: string): boolean { return flagLibrary().some((f) => normal(f.name) === normal(name)); }

/** Flagged city names first; otherwise any unused flag from the full customisation library (deliberately surreal). */
export function chaosIdentity(s: GameState, preferred: string | undefined, random = Math.random): { name: string; flagPick?: string } {
  const names = new Set(s.empires.flatMap((e) => [normal(e.name), normal(e.flagIdentity ?? e.name)]));
  const used = new Set(s.empires.map((e) => e.flagPick));
  const available = flagLibrary().filter((f) => !names.has(normal(f.name)) && !used.has(f.id));
  if (preferred && !names.has(normal(preferred))) {
    const match = available.find((f) => normal(f.name) === normal(preferred));
    if (match) return { name: preferred, flagPick: match.id };
  }
  const entry = available[Math.min(available.length - 1, Math.floor(random() * available.length))];
  if (entry) return { name: entry.name, flagPick: entry.id };
  let suffix = s.empires.length;
  while (names.has(normal(`Free State ${suffix}`))) suffix++;
  return { name: `Free State ${suffix}` };
}

export function chaosPersonalName(seed: string, serial: number, random = Math.random): string {
  const banks = Object.values(CULTURES);
  const bank = banks[Math.min(banks.length - 1, Math.floor(random() * banks.length))];
  return bank ? culturalName(bank, seed, serial) : `Commander ${serial}`;
}