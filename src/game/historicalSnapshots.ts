// Runtime historical border snapshots (aourednik/historical-basemaps, GPL-3.0).
// Files are fetched from GitHub in the browser, never bundled. A lookup raster
// maps lon/lat to the snapshot polygon; names resolve to scenario empires via
// aliases, exact names, or a "(Sovereign)" suffix. Unresolved land keeps the
// scenario's existing rule, so coasts and fallback ownership are unchanged.
import { geoEquirectangular } from "d3-geo";
import { rasterizeFeatures } from "./provinceRaster";

export const SNAPSHOT_YEARS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1279, 1300, 1400, 1492, 1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815, 1878, 1880, 1900, 1914, 1920, 1930, 1938, 1945, 1960, 1994, 2000, 2010];
const BASE = "https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/";

export interface OwnershipSource { kind: "snapshot"; year: number; aliases?: Record<string, string> }

export const OWNERSHIP_SOURCES: Partial<Record<string, OwnershipSource>> = {
  world1790: { kind: "snapshot", year: 1790, aliases: {
    "Viceroyalty of Brazil": "Portuguese Empire", Portugal: "Portuguese Empire", France: "French Empire", Netherlands: "Dutch Republic",
    "Dutch East Indies": "Dutch Republic", "Ceylon (Dutch)": "Dutch Republic", "Austrian Empire": "Habsburg Monarchy",
    "Austrian Netherlands": "Habsburg Monarchy", "Milano (Austria)": "Habsburg Monarchy", "United Kingdom": "British Empire",
    "Kingdom of Ireland": "British Empire", Quebec: "British Empire", "Rupert's Land": "British Empire", "Cape Colony": "Dutch Republic",
    Poland: "Polish-Lithuanian Commonwealth", Sweden: "Sweden", Luisiana: "Spanish Empire",
  } },
  world1939: { kind: "snapshot", year: 1939, aliases: {
    "Empire of Japan": "Japan", "British Raj": "British Empire", "United Kingdom": "British Empire", Canada: "British Empire",
    Australia: "British Empire", "Union of South Africa": "British Empire", "British Somaliland": "British Empire",
    "French West Africa": "French Empire", "French Equatorial Africa": "French Empire", "French Indo-China": "French Empire",
    "French Cameroons": "French Empire", "French Somaliland": "French Empire", "French Guiana": "French Empire",
    "Belgian Congo": "Belgium", "Dutch East Indies": "Netherlands", "Italian Somaliland": "Italy", "Ethiopia (Italy)": "Italy",
    "Eritrea (Italy)": "Italy", Spain: "Spanish Empire", "Spanish Sahara": "Spanish Empire", "Rio De Oro": "Spanish Empire",
    "Spanish Morocco": "Spanish Empire", "Spanish Guinea": "Spanish Empire", "Equatorial Guinea": "Spanish Empire", "Ifni": "Spanish Empire",
  } },
  europe1939: { kind: "snapshot", year: 1939, aliases: { "United Kingdom": "UK", Estonia: "Baltics", Latvia: "Baltics", Lithuania: "Baltics", "Empire of Japan": "Japan" } },
  napoleon1805: { kind: "snapshot", year: 1805 },
  pacific1941: { kind: "snapshot", year: 1941, aliases: { "Empire of Japan": "Japan" } },
  ww1Europe: { kind: "snapshot", year: 1914 },
  colonialWorld: { kind: "snapshot", year: 1914 },
  mali1325: { kind: "snapshot", year: 1325, aliases: {
    Mali: "Mali Empire", Morocco: "Marinid Sultanate", "Hafsid Caliphate": "Hafsid Sultanate",
    "Mamluke Sultanate": "Mamluk Sultanate", "Kanem-Bornu": "Kanem Empire", Benin: "Benin Kingdom",
    Ethiopia: "Ethiopian Empire", Makkura: "Makuria", "Islamic city-states": "Swahili City-States",
  } },
  darkAgesTerritories800: { kind: "snapshot", year: 800, aliases: {
    "Carolingian Empire": "Frankish Empire", "Emirate of Córdoba": "Emirate of Cordoba", Asturias: "Kingdom of Asturias",
    Britany: "Brittany", "Lombard duchies": "Duchy of Benevento", Bulgars: "First Bulgarian Empire",
    Khazars: "Khazar Khaganate", "Idrisid Caliphate": "Idrisids", "Aghlabid Emirate": "Aghlabids",
    Axum: "Aksum", Makkura: "Makuria", Alwa: "Alodia", Picts: "Pictish Kingdom", Scots: "Dal Riata",
    Welsh: "Welsh Kingdoms", "Swedes and Goths": "Svear (Sweden)", Northmen: "Norwegian Chiefdoms", Danes: "Denmark",
    "Baltic tribes": "Baltic Tribes", "Slavonic tribes": "East Slavic Tribes", Czechs: "Moravian Slavs", Avars: "Avar Remnants",
    Kent: "Wessex", Essex: "Mercia",
  } },
};

export const snapshotYearFor = (year: number) => SNAPSHOT_YEARS.filter((y) => y <= year).pop() ?? SNAPSHOT_YEARS[0];

const PX = 8; // lookup cells per degree
const LW = 360 * PX, LH = 180 * PX;
const cache = new Map<number, Promise<{ names: string[]; sovereigns: string[]; grid: Int16Array }>>();

function loadSnapshot(year: number) {
  let p = cache.get(year);
  if (!p) {
    p = (async () => {
      const res = await fetch(`${BASE}world_${year}.geojson`, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`Snapshot ${year}: HTTP ${res.status}`);
      const fc = await res.json() as { features: { type: string; geometry: unknown; properties?: Record<string, unknown> }[] };
      const features = fc.features.filter((f) => f.geometry);
      const projection = geoEquirectangular().scale(LW / (2 * Math.PI)).translate([LW / 2, LH / 2]);
      const { land, ownership } = rasterizeFeatures(features, LW, LH, undefined, projection);
      for (let i = 0; i < land.length; i++) if (!land[i]) ownership[i] = -1;
      const names = features.map((f) => String(f.properties?.["NAME"] ?? f.properties?.["name"] ?? "").trim());
      const sovereigns = features.map((f) => String(f.properties?.["SUBJECTO"] ?? "").trim());
      return { names, sovereigns, grid: ownership };
    })();
    p.catch(() => cache.delete(year));
    cache.set(year, p);
  }
  return p;
}

export function resolveSnapshotName(name: string, empires: string[], aliases: Record<string, string> = {}): number {
  const direct = (n: string) => { const a = aliases[n]; const i = empires.indexOf(a ?? n); return i >= 0 ? i : a ? -1 : -1; };
  let i = direct(name);
  if (i >= 0) return i;
  const m = /\(([^)]+)\)\s*$/.exec(name);
  if (m) { i = direct(m[1].trim()); if (i >= 0) return i; }
  return -1;
}

export type OwnerFn = (source: string, lon: number, lat: number) => number;

/** A 1938 outline must not undo the annexations and Slovak independence of 1939. */
export function preserveScenarioBorder(sourceId: string, source: string): boolean {
  return ["europe1939", "world1939", "pacific1941"].includes(sourceId) &&
    ["Austria", "Czechia", "Slovakia", "Albania", "Lithuania"].includes(source);
}

/** Realms the snapshot has no polygon for, but the scenario rule places precisely; keep the rule's result. */
export const PRESERVED_REALMS: Partial<Record<string, string[]>> = {
  darkAgesTerritories800: ["Venice", "Principality of Iberia"],
};

/** Wrap a scenario owner rule with snapshot polygons. Returns the rule and empires with no polygon. */
export async function withSnapshot(sourceId: string, empires: string[] | undefined, base: OwnerFn): Promise<{ owner: OwnerFn; warnings: string[]; protectedOwners?: number[] }> {
  const src = OWNERSHIP_SOURCES[sourceId];
  if (!src || !empires?.length || typeof document === "undefined") return { owner: base, warnings: [] };
  const year = snapshotYearFor(src.year);
  try {
    const { names, sovereigns, grid } = await loadSnapshot(year);
    const map = names.map((n, i) => {
      const exact = resolveSnapshotName(n, empires, src.aliases);
      return exact >= 0 ? exact : resolveSnapshotName(sovereigns[i], empires, src.aliases);
    });
    const covered = new Set(map.filter((i) => i >= 0));
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= LW || y >= LH ? -1 : grid[y * LW + x]);
    const keep = new Set((PRESERVED_REALMS[sourceId] ?? []).map((n) => empires.indexOf(n)).filter((i) => i >= 0));
    const owner: OwnerFn = (s, lon, lat) => {
      if (preserveScenarioBorder(sourceId, s)) return base(s, lon, lat);
      if (keep.size) { const b = base(s, lon, lat); if (keep.has(b)) return b; }
      const L = ((lon + 540) % 360) - 180;
      const x = Math.floor((L + 180) * PX), y = Math.floor((90 - lat) * PX);
      // Mode of centre + 4 neighbours rejects antialiased edge IDs.
      const v = [at(x, y), at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)];
      let id = v[0];
      if (!(v.filter((k) => k === id).length >= 2)) id = v.find((k) => v.filter((q) => q === k).length >= 2) ?? -1;
      const e = id >= 0 ? map[id] : -1;
      return e >= 0 ? e : base(s, lon, lat);
    };
    const missing = empires.filter((_, i) => !covered.has(i));
    return { owner, protectedOwners: [...covered], warnings: [
      ...(year !== src.year ? [`Historical outline dated ${year}; scenario remains ${src.year}. Later changes use built-in borders where available.`] : []),
      ...(missing.length ? [`${year} snapshot: no polygon for ${missing.join(", ")} — using the previous rule`] : []),
    ] };
  } catch (err) {
    return { owner: base, warnings: [`Historical borders for ${year} could not be downloaded; using the built-in approximation (${(err as Error).message})`] };
  }
}
