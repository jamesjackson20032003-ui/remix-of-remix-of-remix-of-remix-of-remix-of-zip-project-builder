import { wobble } from "./borderNoise";
// Pacific, December 1941: ownership is an editable table over modern vector borders,
// with longitude/latitude cut-offs for occupied China, Manchukuo and south Sakhalin.
export interface HistoricCountry {
  name: string;
  faction: string;
  color: string;
  sources: string[];
}

export const PACIFIC_BOUNDS = { west: 88, east: 180, south: -45, north: 55 };

const k = (name: string, faction: string, color: string, sources: string[] = [name]): HistoricCountry => ({ name, faction, color, sources });

export const COUNTRIES_PACIFIC: HistoricCountry[] = [
  k("Japan", "Axis", "#c93a2e", ["Japan", "South Korea", "North Korea", "Taiwan", "Palau", "N. Mariana Is.", "Micronesia", "Marshall Is."]),
  k("Thailand", "Axis", "#cf4a30"),
  k("Indochina", "Axis", "#c33b30", ["Vietnam", "Laos", "Cambodia"]),
  k("China", "Allies", "#2e3f6e", ["China", "Hong Kong", "Macao"]),
  k("USA", "Allies", "#3c5386", ["Philippines", "Guam"]),
  k("UK", "Allies", "#2b3a66", ["India", "Bangladesh", "Myanmar", "Malaysia", "Singapore", "Brunei", "Sri Lanka", "Nepal", "Bhutan", "Fiji", "Solomon Is.", "Kiribati"]),
  k("Australia", "Allies", "#3a4e7e", ["Australia", "Papua New Guinea", "Norfolk Island"]),
  k("New Zealand", "Allies", "#44608f", ["New Zealand"]),
  k("Dutch East Indies", "Allies", "#4c619b", ["Indonesia", "Timor-Leste"]),
  k("Free France", "Allies", "#4a5f9e", ["New Caledonia", "Vanuatu"]),
  k("USSR", "Soviets", "#8a8f96", ["Russia", "Kazakhstan"]),
  k("Mongolia", "Soviets", "#9aa0a8", ["Mongolia"]),
];

const idx = (name: string) => COUNTRIES_PACIFIC.findIndex((c) => c.name === name);

export function countryOwnerPacific(source: string, rawLon: number, rawLat: number): number {
  const [lon, lat] = wobble(rawLon, rawLat);
  if (source === "China") {
    // Manchukuo (Japanese puppet) and the occupied eastern seaboard.
    if (lat >= 40 && lon >= 116) return idx("Japan");
    if (lon >= 113 && lat >= 22 && lat <= 40 && lon - 113 > (lat - 22) * 0.1) return idx("Japan");
  }
  if (source === "Russia" && lon >= 141.5 && lat < 50 && lat > 45) return idx("Japan"); // Karafuto
  return COUNTRIES_PACIFIC.findIndex((c) => c.sources.includes(source));
}
