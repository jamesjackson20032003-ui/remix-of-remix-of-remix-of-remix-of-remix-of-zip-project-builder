import atlas from 'world-atlas/countries-50m.json';
import { feature } from 'topojson-client';
import { geoArea } from 'd3-geo';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { invertLocation, projectionParameters } from './projection';
import type { Terrain } from './terrain';

type Polygon = number[][][];
const topology = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const countries = feature(topology, topology.objects.countries).features;
const regions = countries.map(f => ({ name: f.properties?.name ?? '', area: geoArea(f) }));
const bins = new Map<number, { id: number; polygon: Polygon }[]>();
const cache = new Int16Array(720 * 360).fill(-2);
for (const [id, f] of countries.entries()) {
  if (f.geometry.type !== 'Polygon' && f.geometry.type !== 'MultiPolygon') continue;
  const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const polygon of polygons) {
    const ring = polygon[0]; if (!ring?.length) continue;
    const xs = ring.map(p => p[0] ?? 0), ys = ring.map(p => p[1] ?? 0);
    const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
    // Date-line-spanning polygons are split in the atlas, not wrapped across the map.
    for (let y = Math.max(0, Math.floor((south + 90) / 5)); y <= Math.min(35, Math.floor((north + 90) / 5)); y++)
      for (let x = Math.max(0, Math.floor((west + 180) / 5)); x <= Math.min(71, Math.floor((east + 180) / 5)); x++) {
        const key = y * 72 + x, list = bins.get(key) ?? [];
        list.push({ id, polygon }); bins.set(key, list);
      }
  }
}
function inside(lon: number, lat: number, polygon: Polygon) {
  let inPolygon = false;
  for (const ring of polygon) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]; if (!a || !b) continue;
    const ax = a[0] ?? 0, ay = a[1] ?? 0, bx = b[0] ?? 0, by = b[1] ?? 0;
    if ((ay > lat) !== (by > lat) && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) inPolygon = !inPolygon;
  }
  return inPolygon;
}
/** Half-degree cached geographic lookup; ownership and capitals never affect it. */
export function populationRegion(lon: number, lat: number): number {
  const x = Math.min(719, Math.max(0, Math.floor((lon + 180) * 2))), y = Math.min(359, Math.max(0, Math.floor((lat + 90) * 2)));
  const key = y * 720 + x, saved = cache[key] ?? -2;
  if (saved !== -2) return saved;
  const px = x / 2 - 179.75, py = y / 2 - 89.75;
  const match = (bins.get(Math.floor(y / 10) * 72 + Math.floor(x / 10)) ?? []).find(p => inside(px, py, p.polygon));
  cache[key] = match?.id ?? -1;
  return cache[key] ?? -1;
}
export function populationRegionName(id: number) { return regions[id]?.name ?? ''; }

/** Allocate a sovereign pool between occupied geographic territories, then within each territory.
 * Modern boundaries are demographic partitions, not historical political borders. */
export function territoryPopulationWeights(t: Terrain, owner: Int16Array, weights: Float64Array, year: number, population: (name: string, year: number) => number | null) {
  if (!t.geoBounds || t.geoUsa) return;
  const ids = new Int16Array(owner.length).fill(-1);
  const totals = new Map<string, { weight: number; area: number; id: number }>();
  const { scale } = projectionParameters(t.w, t.h, t.geoBounds);
  const lons = Array.from({ length: t.w }, (_, x) => invertLocation(x + 0.5, 0, t.w, t.h, t.geoBounds as NonNullable<Terrain['geoBounds']>)[0]);
  const lats = Array.from({ length: t.h }, (_, y) => invertLocation(0, y + 0.5, t.w, t.h, t.geoBounds as NonNullable<Terrain['geoBounds']>)[1]);
  for (let c = 0; c < owner.length; c++) {
    if ((weights[c] ?? 0) <= 0 || owner[c] < 0) continue;
    const lon = lons[c % t.w] ?? 0, lat = lats[Math.floor(c / t.w)] ?? 0;
    const id = populationRegion(lon, lat); ids[c] = id;
    const key = `${owner[c]}:${id}`, value = totals.get(key) ?? { weight: 0, area: 0, id };
    value.weight += weights[c] ?? 0;
    value.area += Math.cos(lat * Math.PI / 180) ** 2 / (scale * scale);
    totals.set(key, value);
  }
  const factors = new Map<string, number>();
  const known = new Map<string, { budget: number; weight: number }>();
  const unknown: [string, number][] = [];
  for (const [key, v] of totals) {
    const region = regions[v.id], historic = region ? population(region.name, year) : null;
    if (historic === null || !region) { unknown.push([key, v.weight]); continue; }
    const budget = historic * Math.min(1, v.area / Math.max(1e-9, region.area));
    factors.set(key, budget / Math.max(1e-9, v.weight));
    const ownerKey = key.split(':')[0] ?? '', sum = known.get(ownerKey) ?? { budget: 0, weight: 0 };
    sum.budget += budget; sum.weight += v.weight; known.set(ownerKey, sum);
  }
  // Coastline quantization and unsupported territories inherit the sovereign's average,
  // not an arbitrary pool that could swamp the geographically sourced regions.
  for (const [key] of unknown) {
    const sum = known.get(key.split(':')[0] ?? '');
    factors.set(key, sum ? sum.budget / Math.max(1e-9, sum.weight) : 1);
  }
  for (let c = 0; c < owner.length; c++) weights[c] *= factors.get(`${owner[c]}:${ids[c]}`) ?? 1;
}