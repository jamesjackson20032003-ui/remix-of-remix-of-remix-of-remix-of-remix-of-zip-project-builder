// Starting canvases for the map studio: real-world regions (optionally cropped by latitude),
// any existing scenario, generated islands or an empty ocean.
import { SCENARIOS, type Scenario } from "./scenarios";
import { generateTerrain, LAND, type Terrain } from "./terrain";
import { mapGridSize } from "./mapSize";
import { CONFIG } from "./config";
import { biomeColor, elevation } from "./topography";
import { NEUTRAL, SEA_CELL, newMapId, type CustomCountry, type CustomMapData } from "./customMap";
import { arenaMap } from "./customEditing";
import { adoptTerrainGeography } from "./customFeatures";

export interface TemplateDef {
  players?: number;
  id: string;
  label: string;
  scenarioId?: string; // "blank" when absent
  /** Keep only rows between these latitudes (north edge, south edge). */
  crop?: { north?: number; south?: number };
}

export const REGION_TEMPLATES: TemplateDef[] = [
  { id: "world", label: "World", scenarioId: "worldModern" },
  { id: "europe", label: "Europe", scenarioId: "europeModern" },
  { id: "asia", label: "Asia", scenarioId: "asiaModern" },
  { id: "africa", label: "Africa", scenarioId: "africaModern" },
  { id: "northAmerica", label: "North America", scenarioId: "americas", crop: { south: 6 } },
  { id: "southAmerica", label: "South America", scenarioId: "americas", crop: { north: 14 } },
  { id: "americas", label: "The Americas", scenarioId: "americas" },
  { id: "middleEast", label: "Middle East", scenarioId: "middleEast" },
  { id: "eurasia", label: "Eurasia", scenarioId: "eurasia" },
  { id: "southeastAsia", label: "Southeast Asia", scenarioId: "southeastAsia" },
  { id: "oceania", label: "Oceania", scenarioId: "oceania" },
  { id: "britishIsles", label: "British Isles", scenarioId: "britishIsles" },
  { id: "usa", label: "USA states", scenarioId: "usaStates" },
  { id: "islands", label: "Fantasy islands", scenarioId: "atlantic" },
  { id: "blank", label: "Empty ocean" },
];

export const ARENA_TEMPLATES: TemplateDef[] = [2, 4, 8].map(players => ({ id: `arena:${players}`, label: `${players}-player ${players === 2 ? "Duel" : players === 4 ? "Crossroads" : "Wheel"}`, players }));

/** Every scenario can also be used as a starting point (its era's countries and borders). */
export const SCENARIO_TEMPLATES: TemplateDef[] = SCENARIOS.filter((s) => s.map.source).map((s) => ({ id: `sc:${s.id}`, label: s.name, scenarioId: s.id }));

export interface LoadedTemplate {
  map: CustomMapData;
  /** Per-cell ground colour (RGB) used as the studio's paper: biomes for every cell, land or sea. */
  ground: Uint8Array;
}

function groundFor(t: Pick<Terrain, "w" | "h"> & Partial<Terrain>, x0: number, y0: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 3);
  const full = t as Terrain;
  const heights = full.terrain ? elevation(full) : undefined;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const src = (y + y0) * t.w + (x + x0), dst = y * w + x;
    const c = biomeColor(full, src, heights?.[src] ?? 0);
    out[dst * 3] = c[0]; out[dst * 3 + 1] = c[1]; out[dst * 3 + 2] = c[2];
  }
  return out;
}

/** Synthetic paper for cells with no source terrain: same latitude sweep as generated maps. */
function blankTerrain(w: number, h: number): Pick<Terrain, "w" | "h" | "rowLat" | "landDist" | "terrain"> {
  const rowLat = new Float32Array(h);
  for (let y = 0; y < h; y++) rowLat[y] = 62 - (y / Math.max(1, h - 1)) * 54;
  return { w, h, rowLat, landDist: new Uint16Array(w * h).fill(8), terrain: new Uint8Array(w * h) };
}

async function cropRows(sc: Scenario, t: Terrain, crop: TemplateDef["crop"]): Promise<[number, number]> {
  if (!crop || !sc.map.source) return [0, t.h];
  const [{ historicalMap }, { projectLocation }] = await Promise.all([import("./historicalMaps"), import("./projection")]);
  const b = (await historicalMap(sc.map.source)).bounds, lon = (b.west + b.east) / 2;
  const yOf = (lat: number) => Math.round(projectLocation(lon, lat, t.w, t.h, b)[1]);
  const top = crop.north !== undefined ? Math.max(0, Math.min(t.h - 1, yOf(crop.north))) : 0;
  const bottom = crop.south !== undefined ? Math.max(top + 1, Math.min(t.h, yOf(crop.south))) : t.h;
  return [top, bottom];
}

export async function loadTemplate(def: TemplateDef, keepCountries: boolean, onProgress?: (msg: string) => void): Promise<LoadedTemplate> {
  const base = { version: 1 as const, id: newMapId(), name: `My ${def.label}`, updated: Date.now(), startDate: "2026-01-01", winShare: 0.7 };
  const sc = def.scenarioId ? SCENARIOS.find((s) => s.id === def.scenarioId) : undefined;
  if (!sc) {
    const { w, h } = mapGridSize(1000, 700, Math.min(CONFIG.mapScale, 2));
    const map: CustomMapData = { ...base, w, h, cells: new Int16Array(w * h).fill(SEA_CELL), countries: [] };
    if (def.players) arenaMap(map, def.players);
    return { map, ground: groundFor(blankTerrain(w, h), 0, 0, w, h) };
  }
  const t = await generateTerrain(sc, onProgress, false, Math.min(CONFIG.mapScale, 4));
  onProgress?.("Preparing the canvas");
  const [y0, y1] = await cropRows(sc, t, def.crop);
  const w = t.w, h = y1 - y0, n = w * h;
  const cells = new Int16Array(n).fill(SEA_CELL);
  const owner = t.initialOwner;
  const counts = new Map<number, number>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const src = (y + y0) * w + x, dst = y * w + x;
    if (t.terrain[src] !== LAND) continue;
    const o = keepCountries && owner ? owner[src] : -1;
    cells[dst] = o >= 0 ? o : NEUTRAL;
    if (o >= 0) counts.set(o, (counts.get(o) ?? 0) + 1);
  }
  // Only countries that actually hold land on this canvas join the roster.
  const remap = new Map<number, number>();
  const countries: CustomCountry[] = [];
  [...counts.keys()].sort((a, b) => a - b).forEach((o) => {
    const e = sc.empires[o];
    if (!e) return;
    remap.set(o, countries.length);
    const city = t.capitalCities?.[o];
    const cy = city ? Math.floor(city.cell / w) - y0 : -1;
    countries.push({ name: e.name, color: e.color, aggression: e.personality.aggression, ...(city && cy >= 0 && cy < h ? { capital: cy * w + (city.cell % w), capitalName: city.name } : {}) });
  });
  for (let i = 0; i < n; i++) if (cells[i] >= 0) cells[i] = remap.get(cells[i]) ?? NEUTRAL;
  const map: CustomMapData = {
    ...base, w, h, cells, countries, startDate: keepCountries ? sc.startDate ?? "2026-01-01" : "2026-01-01",
    template: { scenarioId: sc.id, label: def.label, fullW: t.w, fullH: t.h, x0: 0, y0 },
  };
  adoptTerrainGeography(map, t, 0, y0);
  return { map, ground: groundFor(t, 0, y0, w, h) };
}

/** Paper colours for a saved map: rebuilt from its template (land/sea shapes come from the saved grid). */
export async function groundForMap(m: CustomMapData): Promise<Uint8Array> {
  const sc = m.template ? SCENARIOS.find((s) => s.id === m.template!.scenarioId) : undefined;
  if (sc && m.template) {
    const t = await generateTerrain(sc, undefined, false, Math.min(CONFIG.mapScale, 4));
    if (t.w === m.template.fullW && t.h === m.template.fullH && m.template.y0 + m.h <= t.h && m.w <= t.w) {
      adoptTerrainGeography(m, t, m.template.x0, m.template.y0);
      return groundFor(t, m.template.x0, m.template.y0, m.w, m.h);
    }
  }
  return groundFor(blankTerrain(m.w, m.h), 0, 0, m.w, m.h);
}
