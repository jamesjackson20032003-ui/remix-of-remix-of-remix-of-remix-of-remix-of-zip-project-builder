import atlas from "world-atlas/countries-50m.json";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { HistoricCountry } from "./pacific1941.data";

export const WORLD_BOUNDS = { west: -180, east: 180, south: -60, north: 82 };
const topology = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const excluded = new Set(["Antarctica", "S. Geo. and the Is.", "Fr. S. Antarctic Lands", "Heard I. and McDonald Is."]);
const palette = ["#c75d55", "#507cae", "#5f956d", "#d1a447", "#8a6eaa", "#4f9ca3", "#bd7652", "#72915c", "#b85f82", "#6c86b4", "#a58d50", "#568b78"];

const names = topology.objects.countries.geometries
  .map((geometry) => {
    const properties = geometry.properties;
    return properties && "name" in properties && typeof properties.name === "string" ? properties.name : undefined;
  })
  .filter((name): name is string => !!name && !excluded.has(name));

export const COUNTRIES_WORLD: HistoricCountry[] = names.map((name, index) => ({
  name,
  faction: name,
  color: palette[(index * 7) % palette.length],
  sources: [name],
}));

export function countryOwnerWorld(source: string): number {
  return COUNTRIES_WORLD.findIndex((country) => country.sources[0] === source);
}

export interface LonLatBox { west: number; east: number; south: number; north: number }
let boxes: Map<string, LonLatBox[]> | undefined;
/** Per-country bounding boxes, one per polygon, from the atlas geometry. */
export function countryBoxes(): Map<string, LonLatBox[]> {
  if (boxes) return boxes;
  boxes = new Map();
  const fc = feature(topology, topology.objects.countries) as unknown as { features: { properties: { name: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } | null }[] };
  for (const f of fc.features) {
    if (!f.geometry) continue;
    const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    const list = polys.map((poly) => {
      const b = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
      for (const [lon, lat] of poly[0]) { b.west = Math.min(b.west, lon); b.east = Math.max(b.east, lon); b.south = Math.min(b.south, lat); b.north = Math.max(b.north, lat); }
      return b;
    });
    boxes.set(f.properties.name, [...(boxes.get(f.properties.name) ?? []), ...list]);
  }
  return boxes;
}

/** True when any polygon of the atlas country touches the map bounds (date-line aware). */
export function countryOnMap(name: string, bounds: LonLatBox, margin = 1): boolean {
  const list = countryBoxes().get(name);
  if (!list) return true;
  return list.some((b) => b.north >= bounds.south - margin && b.south <= bounds.north + margin &&
    [-360, 0, 360].some((d) => b.east + d >= bounds.west - margin && b.west + d <= bounds.east + margin));
}
