// Player-made maps: a single editable grid (sea / neutral land / country index) plus a country
// roster. Pure data and edit operations only — the studio UI and terrain builder consume them.
import type { EmpireDef, Scenario } from "./scenarios";
import { flagDataUrl, type FlagDesign } from "./flagDesign";
import { cleanCountryLeaders, type CountryLeaders } from "./leaderTraits";
import { allianceLeader, cleanDiplomacy, shiftDiplomacy, type CustomAlliance, type CustomRelation } from "./customDiplomacy";

export const SEA_CELL = -2;
export const NEUTRAL = -1;

export interface CustomCountry {
  name: string;
  color: string;
  flagPick?: string | undefined; // flag library id
  flagDesign?: FlagDesign | undefined; // designed in the flag creator; beats flagPick
  colonyOf?: number | undefined; // index of the parent country
  capital?: number | undefined; // cell index chosen in the studio
  capitalName?: string | undefined;
  aggression: number; // 0..1, how warlike the AI plays it
  leaders?: CountryLeaders | undefined; // custom ruler and field marshals
}

/** Where the grid was cut from, so real rivers, mountains, capitals and climate line up again at play time. */
export interface CustomTemplate { scenarioId: string; label: string; fullW: number; fullH: number; x0: number; y0: number }

export interface CustomRiver {
  id: number;
  name: string;
  points: [number, number][]; // fractional cell coordinates, source to mouth
  fords: number[]; // playable crossing cells
}
export interface CustomBridge { a: number; b: number }
export interface CustomCity { cell: number; name: string }
export interface CustomFort { cell: number; level: number }
export interface CustomSite { cell: number; kind: "silo" | "sam" | "airport" }

export interface CustomMapData {
  version: 1;
  id: string;
  name: string;
  updated: number;
  w: number;
  h: number;
  cells: Int16Array; // SEA_CELL, NEUTRAL or country index
  countries: CustomCountry[];
  template?: CustomTemplate | undefined;
  startDate: string;
  winShare: number;
  alliances?: CustomAlliance[] | undefined; // map-maker alliances (own name, colour, flag, supreme leader, land policy)
  relations?: CustomRelation[] | undefined; // starting NAPs, defensive pacts and wars
  biomes?: Uint8Array | undefined; // BIOME_NAMES index per cell; editable ecological geography
  mountains?: Uint8Array | undefined; // 0 lowland/pass, 110 hills, 255 high peaks
  roads?: Uint8Array | undefined; // painted land roads
  startTroops?: number | undefined;
  startCoins?: number | undefined;
  rivers?: CustomRiver[] | undefined;
  bridgesCustom?: CustomBridge[] | undefined;
  cities?: CustomCity[] | undefined; // additional fortified secondary cities
  forts?: CustomFort[] | undefined;
  sites?: CustomSite[] | undefined; // missile silos and SAM air defences
}

export const isLand = (v: number) => v !== SEA_CELL;

export function newMapId(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export type Recorder = (cell: number, before: number) => void;

/** Apply `fn` to every cell of a disk; `fn` returns the new value or null to leave the cell. */
export function brush(cells: Int16Array | Uint8Array, w: number, h: number, cx: number, cy: number, r: number, fn: (v: number) => number | null, record?: Recorder): number {
  let changed = 0;
  const r2 = r * r, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue;
    const i = y * w + x, v = cells[i], next = fn(v);
    if (next === null || next === v) continue;
    record?.(i, v);
    cells[i] = next;
    changed++;
  }
  return changed;
}

export type BrushMode = "country" | "neutral" | "land" | "sea";
/** What a brush does to one cell. Country paint never creates land; land paint never overwrites countries. */
export function brushRule(mode: BrushMode, value: number): (v: number) => number | null {
  switch (mode) {
    case "country": return (v) => (v === SEA_CELL ? null : value);
    case "neutral": return (v) => (v === SEA_CELL ? null : NEUTRAL);
    case "land": return (v) => (v === SEA_CELL ? value : null);
    case "sea": return () => SEA_CELL;
  }
}

/** Paint along a segment so fast strokes leave no gaps. */
export function brushLine(cells: Int16Array | Uint8Array, w: number, h: number, ax: number, ay: number, bx: number, by: number, r: number, fn: (v: number) => number | null, record?: Recorder): number {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(0.5, r * 0.5)));
  let changed = 0;
  for (let s = 0; s <= steps; s++) changed += brush(cells, w, h, ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps, r, fn, record);
  return changed;
}

function flood(cells: Int16Array, w: number, h: number, start: number, match: (v: number) => boolean, set: number, record?: Recorder): number {
  if (start < 0 || start >= cells.length || !match(cells[start])) return 0;
  const n = cells.length, seen = new Uint8Array(n), q = new Int32Array(n);
  let head = 0, tail = 0;
  q[tail++] = start; seen[start] = 1;
  while (head < tail) {
    const c = q[head++], x = c % w;
    const push = (k: number) => { if (!seen[k] && match(cells[k])) { seen[k] = 1; q[tail++] = k; } };
    if (x > 0) push(c - 1);
    if (x < w - 1) push(c + 1);
    if (c >= w) push(c - w);
    if (c + w < n) push(c + w);
  }
  let changed = 0;
  for (let k = 0; k < tail; k++) {
    const c = q[k];
    if (cells[c] === set) continue;
    record?.(c, cells[c]);
    cells[c] = set;
    changed++;
  }
  return changed;
}

/** Bucket fill: the connected patch of land sharing the clicked cell's owner becomes `value`. */
export function fillRegion(cells: Int16Array, w: number, h: number, start: number, value: number, record?: Recorder): number {
  const from = cells[start];
  if (from === SEA_CELL || from === value) return 0;
  return flood(cells, w, h, start, (v) => v === from, value, record);
}

/** Sink a whole connected landmass (island or continent) into the sea. */
export function deleteLandmass(cells: Int16Array, w: number, h: number, start: number, record?: Recorder): number {
  return flood(cells, w, h, start, isLand, SEA_CELL, record);
}

export function cellCounts(m: Pick<CustomMapData, "cells" | "countries">): number[] {
  const out = new Array<number>(m.countries.length).fill(0);
  for (const v of m.cells) if (v >= 0 && v < out.length) out[v]++;
  return out;
}

/** Delete a country: its land becomes neutral, later indices shift down and its colonies become independent. */
export function removeCountry(m: CustomMapData, idx: number): void {
  if (idx < 0 || idx >= m.countries.length) return;
  for (let i = 0; i < m.cells.length; i++) {
    const v = m.cells[i];
    if (v === idx) m.cells[i] = NEUTRAL;
    else if (v > idx) m.cells[i] = v - 1;
  }
  m.countries.splice(idx, 1);
  for (const c of m.countries) {
    if (c.colonyOf === idx) c.colonyOf = undefined;
    else if (c.colonyOf !== undefined && c.colonyOf > idx) c.colonyOf--;
  }
  shiftDiplomacy(m, idx);
  // Buildings on the deleted country's land are removed; geographic layers remain intact.
  m.cities = m.cities?.filter((x) => m.cells[x.cell] >= 0);
  m.forts = m.forts?.filter((x) => m.cells[x.cell] >= 0);
  m.sites = m.sites?.filter((x) => m.cells[x.cell] >= 0);
}

const hexRgb = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;

/** A colony gets a lighter or darker shade of its parent's colour so the empire reads as one family. */
export function colonyColor(parent: string, nth: number): string {
  const [r, g, b] = hexRgb(parent);
  const lighter = nth % 2 === 0, k = 0.22 + 0.1 * Math.floor(nth / 2);
  return lighter ? rgbHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k) : rgbHex(r * (1 - k), g * (1 - k), b * (1 - k));
}

const PALETTE = ["#d1495b", "#2e86ab", "#f2a541", "#3c9d5d", "#8e5ea2", "#e07a5f", "#1b998b", "#c44536", "#5c80bc", "#b5a642", "#6d597a", "#ef8354"];
export function nextColor(m: Pick<CustomMapData, "countries">): string {
  const used = new Set(m.countries.map((c) => c.color.toLowerCase()));
  return PALETTE.find((c) => !used.has(c)) ?? rgbHex(Math.random() * 200 + 30, Math.random() * 200 + 30, Math.random() * 200 + 30);
}

export function addCountry(m: CustomMapData, partial: Partial<CustomCountry> = {}): number {
  const base = partial.name ?? "New Country";
  let name = base, k = 2;
  while (m.countries.some((c) => c.name === name)) name = `${base} ${k++}`;
  m.countries.push({ color: nextColor(m), aggression: 0.5, ...partial, name });
  return m.countries.length - 1;
}

export function addColony(m: CustomMapData, parent: number): number {
  const p = m.countries[parent];
  if (!p) return -1;
  const nth = m.countries.filter((c) => c.colonyOf === parent).length;
  return addCountry(m, { name: `${p.name} Colony`, color: colonyColor(p.color, nth), colonyOf: parent, aggression: p.aggression, flagPick: p.flagPick, flagDesign: p.flagDesign });
}

/** Label anchor per country: the owned cell nearest its centre of mass (or -1 with no land). */
export function countryAnchors(m: Pick<CustomMapData, "cells" | "countries" | "w">): { cell: number; count: number }[] {
  const n = m.countries.length, sx = new Float64Array(n), sy = new Float64Array(n), cnt = new Int32Array(n);
  for (let i = 0; i < m.cells.length; i++) {
    const v = m.cells[i];
    if (v < 0 || v >= n) continue;
    sx[v] += i % m.w; sy[v] += Math.floor(i / m.w); cnt[v]++;
  }
  const best = new Int32Array(n).fill(-1), bestD = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < m.cells.length; i++) {
    const v = m.cells[i];
    if (v < 0 || v >= n) continue;
    const d = (i % m.w - sx[v] / cnt[v]) ** 2 + (Math.floor(i / m.w) - sy[v] / cnt[v]) ** 2;
    if (d < bestD[v]) { bestD[v] = d; best[v] = i; }
  }
  return Array.from({ length: n }, (_, v) => ({ cell: best[v], count: cnt[v] }));
}

/** Names must be unique in play (treaties, flags and labels look countries up by name). */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw) => {
    const name = raw.trim() || "Unnamed";
    const k = seen.get(name) ?? 0;
    seen.set(name, k + 1);
    return k ? `${name} (${k + 1})` : name;
  });
}

/** Game terrain + ownership from the grid: enclosed water becomes lakes, chosen capitals are kept when still owned. */
export function buildCustomGrids(m: CustomMapData): { land: Uint8Array; owner: Int16Array; lakes: Uint8Array; capitals: (number | undefined)[] } {
  const { w, h } = m, n = w * h;
  const land = new Uint8Array(n), owner = new Int16Array(n).fill(-1), lakes = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = m.cells[i];
    if (v === SEA_CELL) continue;
    land[i] = 1;
    owner[i] = v >= 0 && v < m.countries.length ? v : -1;
  }
  // Water not connected to the map edge is a lake.
  const ocean = new Uint8Array(n), q = new Int32Array(n);
  let head = 0, tail = 0;
  const seed = (i: number) => { if (!land[i] && !ocean[i]) { ocean[i] = 1; q[tail++] = i; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (head < tail) {
    const c = q[head++], x = c % w;
    if (x > 0) seed(c - 1);
    if (x < w - 1) seed(c + 1);
    if (c >= w) seed(c - w);
    if (c + w < n) seed(c + w);
  }
  for (let i = 0; i < n; i++) if (!land[i] && !ocean[i]) lakes[i] = 1;
  const capitals = m.countries.map((c, id) => (c.capital !== undefined && owner[c.capital] === id ? c.capital : undefined));
  return { land, owner, lakes, capitals };
}

/** A playable scenario for a studio map; the grid travels on `custom` and the terrain builder reads it. */
export function customScenario(m: CustomMapData): Scenario {
  const names = uniqueNames(m.countries.map((c) => c.name));
  // Re-validate diplomacy so a stale or hand-edited map can never start allies at war.
  const dip = cleanDiplomacy({ alliances: m.alliances, relations: m.relations }, m.countries);
  const counts = new Array<number>(m.countries.length).fill(0);
  for (const v of m.cells) if (v >= 0 && v < counts.length) counts[v]++;
  const blocs = (dip.alliances ?? []).flatMap((a) => {
    const members = a.members.filter((c) => (counts[c] ?? 0) > 0);
    if (!members.length) return [];
    const lead = allianceLeader({ ...a, members }, counts);
    const landTo = a.landTo !== undefined && members.includes(a.landTo) ? a.landTo : lead;
    return [{ a, members, lead, landTo }];
  });
  const supreme = new Map(blocs.filter((b) => b.a.ruler).map((b) => [b.lead, b.a.ruler!]));
  const pairs = (kind: string) => (dip.relations ?? []).filter((r) => r.kind === kind).map((r) => [names[r.a]!, names[r.b]!] as [string, string]);
  const empires: EmpireDef[] = m.countries.map((c, i) => {
    const parent = c.colonyOf !== undefined ? names[c.colonyOf] : undefined;
    let leaders = cleanCountryLeaders(c.leaders); // drops blank editor fields so automatic names stay
    const sup = supreme.get(i);
    if (sup) leaders = { ...(leaders ?? {}), ruler: { ...sup } }; // the alliance's supreme leader rules its leading country

    return {
      name: names[i],
      color: c.color,
      personality: { aggression: Math.max(0, Math.min(1, c.aggression)), expandBias: 0.6, naval: 0.3 },
      ...(c.flagDesign ? { flagSvg: flagDataUrl(c.flagDesign) } : c.flagPick ? { flagPick: c.flagPick } : {}),
      ...(parent && c.colonyOf !== i ? { colonyOf: parent } : {}),
      ...(leaders ? { leaders } : {}),
    };
  });
  return {
    id: `custom:${m.id}:${m.updated}`,
    name: m.name || "Custom map",
    map: { src: "", width: m.w, height: m.h, bridges: true },
    player: { name: "You", color: "#f5c542" },
    empires,
    alliances: blocs.flatMap(({ members }) => members.flatMap((x, k) => members.slice(k + 1).map((y) => [names[x]!, names[y]!] as [string, string]))),
    blocs: blocs.map(({ a, members, lead, landTo }) => ({
      name: a.name, color: a.color, members: members.map((c) => names[c]!), leader: names[lead]!, land: a.land, landTo: names[landTo]!,
      ...(a.flagDesign ? { flagSvg: flagDataUrl(a.flagDesign) } : a.flagPick ? { flagPick: a.flagPick } : {}),
      ...(a.ruler ? { ruler: a.ruler } : {}),
    })),
    naps: pairs("nap"), defensivePacts: pairs("defensive"), initialWars: pairs("war"),
    winShare: Math.max(0.2, Math.min(1, m.winShare)),
    aiSpawn: { minRegion: 3000, minDistance: 63 },
    startTroops: m.startTroops ?? 500,
    ...(m.startCoins !== undefined ? { economy: { startCoins: m.startCoins } } : {}),
    randomNames: false,
    startDate: m.startDate,
    custom: m,
  };
}

// ---- Sharing: compact JSON with run-length encoded cells ----

export function encodeRuns(cells: Int16Array | Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < cells.length;) {
    const v = cells[i];
    let j = i + 1;
    while (j < cells.length && cells[j] === v) j++;
    out.push(v, j - i);
    i = j;
  }
  return out;
}

export function decodeRuns(runs: number[], n: number): Int16Array {
  const out = new Int16Array(n).fill(SEA_CELL);
  let p = 0;
  for (let k = 0; k + 1 < runs.length && p < n; k += 2) {
    const v = runs[k] | 0, len = Math.max(0, runs[k + 1] | 0);
    out.fill(v, p, Math.min(n, p + len));
    p += len;
  }
  return out;
}

export function decodeByteRuns(runs: number[], n: number): Uint8Array {
  return new Uint8Array(decodeRuns(runs, n).map((v) => Math.max(0, Math.min(255, v))));
}

/** Deep-copy every editable layer for play, so later studio edits cannot mutate a running game. */
export function cloneCustomLayers(m: CustomMapData): Pick<CustomMapData, "biomes" | "mountains" | "roads" | "rivers" | "bridgesCustom" | "cities" | "forts" | "sites"> {
  return {
    ...(m.roads ? { roads: m.roads.slice() } : {}),
    ...(m.biomes ? { biomes: m.biomes.slice() } : {}),
    ...(m.mountains ? { mountains: m.mountains.slice() } : {}),
    ...(m.rivers ? { rivers: structuredClone(m.rivers) } : {}),
    ...(m.bridgesCustom ? { bridgesCustom: structuredClone(m.bridgesCustom) } : {}),
    ...(m.cities ? { cities: structuredClone(m.cities) } : {}),
    ...(m.forts ? { forts: structuredClone(m.forts) } : {}),
    ...(m.sites ? { sites: structuredClone(m.sites) } : {}),
  };
}

export function exportCustomMap(m: CustomMapData): string {
  return JSON.stringify({
    format: "landgrab-map", ...m, cells: encodeRuns(m.cells),
    ...(m.roads ? { roads: encodeRuns(m.roads) } : {}),
    ...(m.biomes ? { biomes: encodeRuns(m.biomes) } : {}),
    ...(m.mountains ? { mountains: encodeRuns(m.mountains) } : {}),
  });
}

export function importCustomMap(text: string): CustomMapData {
  const raw = JSON.parse(text) as { format?: unknown; w?: unknown; h?: unknown; name?: unknown; countries?: unknown; cells?: unknown; template?: unknown; startDate?: unknown; winShare?: unknown; alliances?: unknown; relations?: unknown; biomes?: unknown; mountains?: unknown; roads?: unknown; startTroops?: unknown; startCoins?: unknown; rivers?: CustomRiver[]; bridgesCustom?: CustomBridge[]; cities?: CustomCity[]; forts?: CustomFort[]; sites?: CustomSite[] };
  if (raw.format !== "landgrab-map") throw new Error("This file is not a LandGrab map");
  const w = Number(raw.w), h = Number(raw.h);
  if (!(w > 0 && h > 0 && w <= 4000 && h <= 4000)) throw new Error("Map size is invalid");
  const countries = Array.isArray(raw.countries) ? (raw.countries as CustomCountry[]).slice(0, 2000).map((c) => ({
    ...c, name: String(c.name ?? "Country").slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(String(c.color)) ? c.color : "#888888", aggression: Number(c.aggression ?? 0.5),
    leaders: cleanCountryLeaders(c.leaders),
  })) : [];
  const cells = decodeRuns(Array.isArray(raw.cells) ? (raw.cells as number[]) : [], w * h);
  for (let i = 0; i < cells.length; i++) if (cells[i] >= countries.length || cells[i] < SEA_CELL) cells[i] = NEUTRAL;
  const n = w * h, validCell = (c: number) => Number.isInteger(c) && c >= 0 && c < n;
  const biomes = Array.isArray(raw.biomes) ? decodeByteRuns(raw.biomes as number[], n) : undefined;
  const roads = Array.isArray(raw.roads) ? decodeByteRuns(raw.roads as number[], n) : undefined;
  const mountains = Array.isArray(raw.mountains) ? decodeByteRuns(raw.mountains as number[], n) : undefined;
  if (biomes) for (let i = 0; i < n; i++) if (biomes[i] >= 18) biomes[i] = 0;
  const rivers = (Array.isArray(raw.rivers) ? raw.rivers : []).slice(0, 500).flatMap((r, k) => {
    const points = (Array.isArray(r.points) ? r.points : []).slice(0, 5000).filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    return points.length ? [{ id: k + 1, name: String(r.name ?? `River ${k + 1}`).slice(0, 60), points, fords: (r.fords ?? []).filter(validCell).slice(0, 1000) }] : [];
  });
  const cities = (Array.isArray(raw.cities) ? raw.cities : []).filter((c) => validCell(c.cell)).slice(0, 5000).map((c) => ({ cell: c.cell, name: String(c.name ?? "City").slice(0, 60) }));
  const forts = (Array.isArray(raw.forts) ? raw.forts : []).filter((c) => validCell(c.cell)).slice(0, 20000).map((c) => ({ cell: c.cell, level: Math.max(1, Math.min(5, c.level | 0)) }));
  const sites = (Array.isArray(raw.sites) ? raw.sites : []).filter((c) => validCell(c.cell) && (c.kind === "silo" || c.kind === "sam" || c.kind === "airport")).slice(0, 5000).map((c) => ({ cell: c.cell, kind: c.kind }));
  const bridgesCustom = (Array.isArray(raw.bridgesCustom) ? raw.bridgesCustom : []).filter((c) => validCell(c.a) && validCell(c.b)).slice(0, 2000).map((c) => ({ a: c.a, b: c.b }));
  return {
    version: 1, id: newMapId(), name: String(raw.name ?? "Imported map").slice(0, 80), updated: Date.now(), w, h, cells, countries,
    template: raw.template as CustomTemplate | undefined,
    startDate: /^(?:\d{4}|-\d{6})-\d{2}-\d{2}$/.test(String(raw.startDate)) ? String(raw.startDate) : "2026-01-01",
    winShare: Number(raw.winShare) || 0.7,
    ...(Number.isFinite(raw.startTroops) ? { startTroops: Math.max(1, Math.min(100000, Number(raw.startTroops))) } : {}),
    ...(Number.isFinite(raw.startCoins) ? { startCoins: Math.max(0, Math.min(1e9, Number(raw.startCoins))) } : {}),
    ...(roads ? { roads } : {}),
    ...cleanDiplomacy(raw, countries),
    ...(biomes ? { biomes } : {}), ...(mountains ? { mountains } : {}),
    ...(rivers.length ? { rivers } : {}), ...(bridgesCustom.length ? { bridgesCustom } : {}),
    ...(cities.length ? { cities } : {}), ...(forts.length ? { forts } : {}), ...(sites.length ? { sites } : {}),
  };
}
