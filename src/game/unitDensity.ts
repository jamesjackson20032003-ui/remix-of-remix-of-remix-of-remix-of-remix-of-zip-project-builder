// Unit density presets: how many army counters an attack releases. Scales the Tokens division size
// in CONFIG so every engine path reads one value. Pure apart from mutating CONFIG.
import { CONFIG } from "./config";

export type UnitDensity = "high" | "standard" | "low";
const UNITS_BY_DENSITY: Record<UnitDensity, number> = { high: 20, standard: 15, low: 10 };
const GUARD_SHARE: Record<UnitDensity, number> = { high: 1, standard: 0.75, low: 0.5 };
const base = { guards: CONFIG.tokens.guardsPerBorder };

/** high = 20 counters, standard (the default) = 15, low = 10. Border guards scale with the preset. */
export function setUnitDensity(f: UnitDensity) {
  const T = CONFIG.tokens;
  const units = UNITS_BY_DENSITY[f] ?? UNITS_BY_DENSITY.standard;
  T.unitsPerArmy = units;
  T.maxPerArmy = units;
  T.guardsPerBorder = Math.max(1, Math.floor(base.guards * (GUARD_SHARE[f] ?? 1) + 1e-9));
}
