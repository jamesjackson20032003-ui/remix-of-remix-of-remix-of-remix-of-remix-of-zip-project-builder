// Official county polygons: England ceremonial (48), Wales principal areas (22),
// Scotland council areas (32), Northern Ireland (6) and Ireland (26) counties.
import counties from "./geodata/uk-ireland-counties.json";
import { boundaryLookup } from "./boundaryGeometry";
import type { HistoricCountry } from "./pacific1941.data";

export const UK_IRELAND_COUNTIES_BOUNDS = { west: -11, east: 2.2, south: 49.7, north: 60.9 };

const PALETTE: Record<string, string[]> = {
  England: ["#d65a5a", "#c47062", "#e0846b", "#b9555f", "#d9776f", "#c9634c"],
  Wales: ["#4fa35c", "#6db36a", "#3f8e55", "#82b86b"],
  Scotland: ["#4f82c4", "#6a96cf", "#3f70ad", "#7aa3c9"],
  "Northern Ireland": ["#e09a3c", "#d0883f", "#e8ac5a"],
  Ireland: ["#9c6ac4", "#ad7fcf", "#8758b0", "#b893d1"],
};
const used: Record<string, number> = {};
export const COUNTRIES_UK_IRELAND_COUNTIES: HistoricCountry[] = counties.features.map((f) => {
  const { name, nation } = f.properties;
  const i = used[nation] = (used[nation] ?? -1) + 1;
  const p = PALETTE[nation];
  return { name, faction: nation, color: p[i % p.length], sources: [] };
});
// Normandy/Brittany at the map edge stay French, never a county.
COUNTRIES_UK_IRELAND_COUNTIES.push({ name: "France", faction: "France", color: "#3e69a4", sources: ["France"] });
const FRANCE = COUNTRIES_UK_IRELAND_COUNTIES.length - 1;

const countyAt = boundaryLookup(counties.features.map((f, i) => ({ geometry: f.geometry, properties: i })));

export function countyOwner(source: string, lon: number, lat: number): number {
  if (source === "France") return FRANCE;
  if (!["United Kingdom", "Ireland", "Isle of Man"].includes(source)) return -2;
  const exact = countyAt(lon, lat);
  if (exact !== undefined) return exact;
  // Atlas coasts differ slightly from survey coasts: snap slivers to the nearest county.
  for (const d of [0.015, 0.04, 0.1, 0.25]) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const near = countyAt(lon + dx * d, lat + dy * d);
      if (near !== undefined) return near;
    }
  }
  return -1;
}
