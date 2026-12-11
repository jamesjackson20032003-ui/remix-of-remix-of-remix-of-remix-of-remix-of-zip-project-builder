// Pure geography editing and rasterization for player-made maps. No DOM or React.
import { BIOME_RGB, biomeGrid } from "./biomes";
import { chordCells } from "./bridges";
import { LAND, type BridgeChord, type Terrain } from "./terrain";
import { SEA_CELL, type CustomMapData, type CustomRiver } from "./customMap";
import { invertLocation, projectionParameters, type MapBounds } from "./projection";

export type ClimatePreset = "earth" | "arid" | "frozen" | "tropical";
export const CLIMATE_PRESETS: { id: ClimatePreset; label: string }[] = [
  { id: "earth", label: "Earth-like bands" },
  { id: "arid", label: "Arid wasteland" },
  { id: "frozen", label: "Frozen north" },
  { id: "tropical", label: "Tropical world" },
];

/** A deterministic starting climate; painting afterwards changes only the brushed cells. */
export function applyClimatePreset(m: CustomMapData, preset: ClimatePreset): Uint8Array {
  const out = new Uint8Array(m.w * m.h);
  for (let i = 0; i < out.length; i++) {
    const lat = Math.abs(90 - ((Math.floor(i / m.w) + 0.5) / m.h) * 180);
    if (preset === "arid") out[i] = lat > 60 ? 12 : (i % m.w + Math.floor(i / m.w)) % 5 === 0 ? 13 : 4;
    else if (preset === "frozen") out[i] = lat > 55 ? 7 : lat > 35 ? 5 : 3;
    else if (preset === "tropical") out[i] = lat > 55 ? 3 : lat > 30 ? 16 : (i % m.w) % 4 === 0 ? 14 : 1;
    else out[i] = lat > 72 ? 7 : lat > 62 ? 5 : lat > 52 ? 3 : lat > 32 ? 0 : lat > 20 ? 4 : lat > 12 ? 14 : 1;
  }
  m.biomes = out;
  return out;
}

/** Allocate an editable layer without disturbing the rest of an older saved map. */
export function ensureLayer(m: CustomMapData, key: "biomes" | "mountains"): Uint8Array {
  const existing = m[key];
  if (existing && existing.length === m.w * m.h) return existing;
  return key === "biomes" ? applyClimatePreset(m, "earth") : (m.mountains = new Uint8Array(m.w * m.h));
}

export function riverCells(river: Pick<CustomRiver, "points">, w: number, h: number): number[] {
  const out: number[] = [], seen = new Set<number>();
  for (let k = 0; k + 1 < river.points.length; k++) {
    const a = river.points[k]!, b = river.points[k + 1]!;
    const ai = Math.max(0, Math.min(h - 1, Math.floor(a[1]))) * w + Math.max(0, Math.min(w - 1, Math.floor(a[0])));
    const bi = Math.max(0, Math.min(h - 1, Math.floor(b[1]))) * w + Math.max(0, Math.min(w - 1, Math.floor(b[0])));
    for (const c of chordCells(w, ai, bi, 0, h)) if (!seen.has(c)) { seen.add(c); out.push(c); }
  }
  if (river.points.length === 1) {
    const p = river.points[0]!, c = Math.floor(p[1]) * w + Math.floor(p[0]);
    if (c >= 0 && c < w * h) out.push(c);
  }
  return out;
}

/** Custom rivers are real gameplay obstacles; only their marked ford cells are crossable. */
export function rasterizeCustomRivers(m: CustomMapData, terrain: Uint8Array) {
  const river = new Uint8Array(m.w * m.h), ford = new Uint8Array(m.w * m.h), riverWide = new Uint8Array(m.w * m.h);
  for (const r of m.rivers ?? []) {
    for (const c of riverCells(r, m.w, m.h)) if (terrain[c] === LAND) river[c] = 1;
    for (const c of r.fords) if (c >= 0 && c < river.length && river[c]) ford[c] = 1;
  }
  return { river, ford, riverWide };
}

export function nearestRiverCell(m: CustomMapData, cell: number, radius = 5): { river: number; cell: number } | null {
  let best: { river: number; cell: number } | null = null, bd = radius * radius;
  const x = cell % m.w, y = Math.floor(cell / m.w);
  (m.rivers ?? []).forEach((r, ri) => {
    for (const c of riverCells(r, m.w, m.h)) {
      if (m.cells[c] === SEA_CELL) continue;
      const d = (c % m.w - x) ** 2 + (Math.floor(c / m.w) - y) ** 2;
      if (d <= bd) { bd = d; best = { river: ri, cell: c }; }
    }
  });
  return best;
}

/** Explicit studio bridges share the game's ordinary bridge terrain and ship-crossing rules. */
export function customBridgeTerrain(m: CustomMapData): { bridge?: Uint8Array; bridges?: BridgeChord[] } {
  if (!m.bridgesCustom?.length) return {};
  const bridge = new Uint8Array(m.w * m.h), bridges: BridgeChord[] = [];
  for (const b of m.bridgesCustom) {
    if (b.a < 0 || b.b < 0 || b.a >= m.cells.length || b.b >= m.cells.length || m.cells[b.a] === SEA_CELL || m.cells[b.b] === SEA_CELL) continue;
    const cells = chordCells(m.w, b.a, b.b, 0, m.h).filter((c) => m.cells[c] === SEA_CELL);
    if (!cells.length) continue;
    for (const c of cells) bridge[c] = 1;
    bridges.push({ id: bridges.length, cells, landA: -1, landB: -1, length: cells.length });
  }
  return bridges.length ? { bridge, bridges } : {};
}

/** Convert a template's real ecology, relief and river geometry into editable studio layers once. */
export function adoptTerrainGeography(m: CustomMapData, t: Terrain, x0: number, y0: number): void {
  const crop = (source: Uint8Array) => {
    const out = new Uint8Array(m.w * m.h);
    for (let y = 0; y < m.h; y++) out.set(source.subarray((y + y0) * t.w + x0, (y + y0) * t.w + x0 + m.w), y * m.w);
    return out;
  };
  if (!m.biomes) m.biomes = crop(biomeGrid(t));
  if (!m.mountains && t.mountain) m.mountains = crop(t.mountain);
  if (!m.rivers && t.mapLines?.rivers.length) {
    m.rivers = t.mapLines.rivers.slice(0, 500).flatMap((line, k) => {
      const points = line.pts.map(([x, y]) => [x - x0, y - y0] as [number, number]);
      const cells = riverCells({ points }, m.w, m.h).filter((c) => m.cells[c] !== SEA_CELL);
      if (cells.length < 2) return [];
      return [{ id: k + 1, name: `River ${k + 1}`, points, fords: cells.filter((_c, i) => i % Math.max(6, Math.round(cells.length / 8)) === 0) }];
    });
  }
}

/** Geographic bounds for placing a cropped real-world template on the globe. */
export function studioTemplateBounds(m: CustomMapData, b: MapBounds): MapBounds {
  const tpl = m.template;
  if (!tpl) return { ...b };
  const { scale, center } = projectionParameters(tpl.fullW, tpl.fullH, b);
  // Longitude must stay unwrapped: +180 and -180 are different patch edges.
  const longitude = (x: number) => center + (x - tpl.fullW / 2) / (scale * Math.PI / 180);
  const fullWidth = tpl.x0 === 0 && m.w === tpl.fullW;
  const west = fullWidth ? b.west : longitude(tpl.x0);
  const east = fullWidth ? b.east : longitude(tpl.x0 + m.w);
  const north = tpl.y0 === 0 ? b.north : invertLocation(tpl.fullW / 2, tpl.y0, tpl.fullW, tpl.fullH, b)[1];
  const south = tpl.y0 + m.h === tpl.fullH ? b.south : invertLocation(tpl.fullW / 2, tpl.y0 + m.h, tpl.fullW, tpl.fullH, b)[1];
  return { west, east, south, north };
}

export async function customStudioBounds(m: CustomMapData): Promise<{ west: number; east: number; south: number; north: number } | undefined> {
  const tpl = m.template;
  if (!tpl) return undefined;
  const { SCENARIOS } = await import("./scenarios");
  const source = SCENARIOS.find((s) => s.id === tpl.scenarioId)?.map.source;
  if (!source || source === "usaStates") return undefined;
  const { historicalMap } = await import("./historicalMaps");
  const b = (await historicalMap(source)).bounds;
  return studioTemplateBounds(m, b);
}

/** Studio ground colours mirror the game's biome and elevation palette. */
export function customGroundRgb(m: CustomMapData, ground: Uint8Array, i: number): [number, number, number] {
  if (!m.biomes) return [ground[i * 3] ?? 128, ground[i * 3 + 1] ?? 128, ground[i * 3 + 2] ?? 128];
  let c: [number, number, number] = [...(BIOME_RGB[m.biomes[i] ?? 0] ?? BIOME_RGB[0]!)];
  const height = (m.mountains?.[i] ?? 0) / 255;
  if (height > 0.3) {
    const f = Math.min(1, (height - 0.3) / 0.35);
    c = c.map((v, k) => v + ([150, 146, 138][k]! - v) * f) as [number, number, number];
  }
  if (height > 0.7) {
    const f = Math.min(1, (height - 0.7) / 0.25);
    c = c.map((v, k) => v + ([240, 242, 244][k]! - v) * f) as [number, number, number];
  }
  return c;
}

/** Additional named cities join the ordinary secondary-city siege and income systems. */
export function addCustomCities(m: CustomMapData, owner: Int16Array, important: { cell: number; name: string; x: number; y: number }[][]): void {
  for (const city of m.cities ?? []) {
    const id = owner[city.cell];
    if (id === undefined || id < 0 || m.cells[city.cell] === SEA_CELL) continue;
    const list = important[id] ??= [];
    if (list.some((c) => c.cell === city.cell)) continue;
    list.unshift({ cell: city.cell, name: city.name.trim() || `City ${city.cell}`, x: city.cell % m.w + 0.5, y: Math.floor(city.cell / m.w) + 0.5 });
  }
}

/** Sample every traversed cell, splitting at water; supports old strokes and live drafts. */
export function clipLandLines(m: Pick<CustomMapData, "w" | "h" | "cells">, points: [number, number][]): [number, number][][] {
  const segments: [number, number][][] = []; let current: [number, number][] = [];
  const flush = () => { if (current.length > 1) segments.push(current); current = []; };
  for (let k = 0; k + 1 < points.length; k++) {
    const a = points[k], b = points[k + 1], steps = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1])*4));
    for (let j = k ? 1 : 0; j <= steps; j++) {
      const x=a[0]+(b[0]-a[0])*j/steps,y=a[1]+(b[1]-a[1])*j/steps;
      if (x<0 || y<0 || x>=m.w || y>=m.h || m.cells[Math.floor(y)*m.w+Math.floor(x)]===SEA_CELL) { flush(); continue; }
      current.push([x,y]);
    }
  }
  flush(); return segments;
}
/** Compact horizontal runs for exact land-only stroke masks, including wide strokes. */
export function landRuns(m: Pick<CustomMapData, "w" | "h" | "cells">): [number, number, number][] {
  const runs: [number,number,number][]=[];
  for(let y=0;y<m.h;y++) for(let x=0;x<m.w;) {
    if(m.cells[y*m.w+x]===SEA_CELL){x++;continue;}
    const start=x;while(x<m.w&&m.cells[y*m.w+x]!==SEA_CELL)x++;runs.push([start,y,x-start]);
  }
  return runs;
}
