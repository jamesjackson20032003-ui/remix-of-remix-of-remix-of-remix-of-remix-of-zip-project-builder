import countries from "./geodata/uk-countries.json";
import { boundaryLookup } from "./boundaryGeometry";
import type { HistoricCountry } from "./pacific1941.data";

export const BRITISH_ISLES_BOUNDS = { west: -11, east: 2.2, south: 49.7, north: 60.9 };

export const COUNTRIES_BRITISH_ISLES: HistoricCountry[] = [
  { name: "England", faction: "UK", color: "#e04040", sources: ["United Kingdom"] },
  { name: "Wales", faction: "UK", color: "#3fae4e", sources: ["United Kingdom"] },
  { name: "Scotland", faction: "UK", color: "#3f7fc2", sources: ["United Kingdom"] },
  { name: "Northern Ireland", faction: "UK", color: "#f0972f", sources: ["United Kingdom"] },
  { name: "Ireland", faction: "Ireland", color: "#9c60c4", sources: ["Ireland"] },
  { name: "Isle of Man", faction: "Crown Dependency", color: "#b9b3a8", sources: ["Isle of Man"] },
  { name: "France", faction: "France", color: "#3e69a4", sources: ["France"] },
];

const idx = (name: string) => COUNTRIES_BRITISH_ISLES.findIndex((c) => c.name === name);
const countryAt = boundaryLookup(countries.features);

export function countryOwnerBritishIsles(source: string, rawLon: number, rawLat: number): number {
  if (source === "Ireland") return idx("Ireland");
  if (source === "Isle of Man") return idx("Isle of Man");
  if (source === "France") return idx("France"); // Brittany and Normandy at the map's edge
  if (source !== "United Kingdom") return -2;
  const exact = countryAt(rawLon, rawLat);
  if (exact) return idx(exact.name);
  // Natural Earth's coast differs slightly from ONS. Resolve only coastal
  // slivers to the nearest official polygon, never invent an inland frontier.
  for (const distance of [0.015, 0.04, 0.1, 0.25]) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const nearby = countryAt(rawLon + dx * distance, rawLat + dy * distance);
      if (nearby) return idx(nearby.name);
    }
  }
  return -1;
}
