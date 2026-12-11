import type { CapitalLocation } from "./capitals.data";
import { FALLBACK_CITIES } from "./fallbackCities.data";

/** Earliest year modern town names stand in for unknown or off-map cities; earlier maps keep placeholders. */
export const FALLBACK_TOWNS_FROM_YEAR = 1850;

let cache: CapitalLocation[] | undefined;

/** Every country's towns interleaved by rank (each country's largest, then each second largest, ...),
 * so a realm spanning several present-day countries picks its biggest towns first. */
export function fallbackTowns(): CapitalLocation[] {
  if (cache) return cache;
  const lists = FALLBACK_CITIES.map((row) => row.split(";").map((entry): CapitalLocation => {
    const [name, lon, lat] = entry.split("|");
    return { name, lon: Number(lon), lat: Number(lat) };
  }));
  const out: CapitalLocation[] = [];
  for (let rank = 0; lists.some((l) => rank < l.length); rank++)
    for (const list of lists) if (rank < list.length) out.push(list[rank]);
  return (cache = out);
}
