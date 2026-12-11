import { wobble } from "./borderNoise";
import type { HistoricCountry } from "./pacific1941.data";

export const KOREA_BOUNDS = { west: 121, east: 131.5, south: 33, north: 44 };

export const COUNTRIES_KOREA: HistoricCountry[] = [
  { name: "North Korea", faction: "North", color: "#e06560", sources: ["North Korea"] },
  { name: "South Korea", faction: "South", color: "#4a7ab5", sources: ["South Korea"] },
  { name: "China", faction: "China", color: "#bf4a44", sources: ["China"] },
  { name: "Soviet Union", faction: "USSR", color: "#8a8f96", sources: ["Russia"] },
  { name: "Japan", faction: "Japan", color: "#d9a83c", sources: ["Japan"] },
];

export function countryOwnerKorea(source: string, rawLon: number, rawLat: number): number {
  const [lon, lat] = wobble(rawLon, rawLat, 0.16);
  if (source === "North Korea" || source === "South Korea") {
    // The opening line follows the 38th parallel, softened to read as a surveyed frontier.
    return lat >= 38 + Math.sin((lon - 125.5) * 1.7) * 0.08 ? 0 : 1;
  }
  if (source === "China") return 2;
  if (source === "Russia") return 3; // Soviet Primorye and the Ussuri coast
  if (source === "Japan") return 4; // Kyushu and the Tsushima approaches
  return -2;
}
