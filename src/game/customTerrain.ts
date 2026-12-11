// Turns a studio map into the raw inputs the terrain builder needs: land/sea/lake grid, ownership,
// capitals and — when the map came from a real-world template — the projection for rivers,
// mountains, climate bands and real capital cities.
import { buildCustomGrids, uniqueNames, type CustomMapData } from "./customMap";
import { placeCapitals, placeImportantCities, type CapitalCity, type Projector } from "./capitals";
import type { MapBounds } from "./projection";
import { addCustomCities, customBridgeTerrain } from "./customFeatures";
import type { BridgeChord } from "./terrain";

export interface CustomTerrainSeed {
  terrain: Uint8Array; // SEA 0 / LAND 1 / LAKE 2
  owner: Int16Array;
  capitalCities: (CapitalCity | undefined)[];
  importantCities: CapitalCity[][];
  project?: Projector | undefined;
  centerLon: number;
  bounds?: MapBounds | undefined; // only when the grid is the template's full, uncropped extent
  biomes?: Uint8Array | undefined;
  mountains?: Uint8Array | undefined;
  bridge?: Uint8Array | undefined;
  bridges?: BridgeChord[] | undefined;
}

export async function customTerrainSeed(m: CustomMapData): Promise<CustomTerrainSeed> {
  const { land, owner, lakes, capitals } = buildCustomGrids(m);
  const { w, h } = m;
  const terrain = new Uint8Array(w * h);
  for (let i = 0; i < terrain.length; i++) terrain[i] = land[i] ? 1 : lakes[i] ? 2 : 0;
  let project: Projector | undefined, source: string | undefined, bounds: MapBounds | undefined, centerLon = 0;
  const tpl = m.template;
  if (tpl) {
    const { SCENARIOS } = await import("./scenarios");
    const src = SCENARIOS.find((s) => s.id === tpl.scenarioId)?.map.source;
    if (src && src !== "usaStates") {
      const [{ historicalMap }, { projectLocation }] = await Promise.all([import("./historicalMaps"), import("./projection")]);
      const hm = await historicalMap(src);
      source = src;
      project = (lon, lat) => { const [x, y] = projectLocation(lon, lat, tpl.fullW, tpl.fullH, hm.bounds); return [x - tpl.x0, y - tpl.y0]; };
      centerLon = (hm.bounds.west + hm.bounds.east) / 2;
      if (!tpl.x0 && !tpl.y0 && tpl.fullW === w && tpl.fullH === h) bounds = hm.bounds;
    }
  }
  const names = uniqueNames(m.countries.map((c) => c.name));
  const capitalCities = placeCapitals(w, h, project ?? (() => [-1e9, -1e9]), owner, names, source ?? "custom", source ? undefined : () => undefined);
  capitals.forEach((cell, id) => {
    if (cell === undefined) return;
    const name = m.countries[id].capitalName?.trim() || capitalCities[id]?.name || `${names[id]} capital`;
    capitalCities[id] = { cell, name, x: cell % w + 0.5, y: Math.floor(cell / w) + 0.5 };
  });
  const importantCities = placeImportantCities(w, h, owner, names, capitalCities, project);
  addCustomCities(m, owner, importantCities);
  const customBridges = customBridgeTerrain(m);
  return {
    terrain, owner, capitalCities, importantCities, project, centerLon, bounds,
    ...(m.biomes ? { biomes: m.biomes.slice() } : {}),
    ...(m.mountains ? { mountains: m.mountains.slice() } : {}),
    ...customBridges,
  };
}
