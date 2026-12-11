// Culture rebellions: minority cultures under a foreign ruler grow restless,
// revolt into new countries, and are liberated without unrest by their
// original owner. The data tables live in cultures.data.ts.
import { transferPopulation } from "./demographics";
import { CULTURE_TABLES, type CultureRow } from "./cultures.data";
import { CONFIG } from "./config";
import type { Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { godWar, type GameState } from "./state";
import { grantRebelTreasury, unrestMultiplier } from "./treasury";
import { markFlowChange } from "./flow";
import { fbm } from "./borderNoise";
import { areaScale } from "./mapSize";
import { canAddCountry } from "./chaosIdentity";

let revoltScratch: Int16Array | null = null;

export interface CultureGrid {
  names: string[]; // culture index -> name (rulers' own cultures included)
  grid: Int16Array; // per cell culture index, -1 = none
  origin: string[]; // culture index -> ruler that first seeded it ("" for core cultures)
}

export interface CultureState {
  grid: CultureGrid;
  unrest: Float32Array; // per cell, 0..CONFIG.cultureRevoltAt
  core: number[]; // empire id -> its own culture index (-1 if unknown)
  rivals: Set<string>; // "originRuler|rulerName" pairs with extra unrest
  sweep: number; // rotating scan cursor (cells per tick)
}

const RIVAL_KEY = (a: string, b: string) => `${a}|${b}`;

const radians = Math.PI / 180;
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * radians) / 2));

type Inverter = (x: number, y: number) => [number, number];

function mercatorInverter(w: number, h: number, b: { west: number; east: number; south: number; north: number }): Inverter {
  const scale = Math.min(w / ((b.east - b.west) * radians), h / (mercY(b.north) - mercY(b.south)));
  const tx = w / 2 - scale * (b.west + b.east) * radians / 2;
  const ty = h / 2 + scale * (mercY(b.north) + mercY(b.south)) / 2;
  return (x, y) => {
    const lon = (x - tx) / (scale * radians);
    const lat = (2 * Math.atan(Math.exp((ty - y) / scale)) - Math.PI / 2) / radians;
    return [lon, lat];
  };
}

// The USA map paints three Mercator panels (mainland plus Alaska/Hawaii insets).
function usaInverter(w: number, h: number): Inverter {
  const panels = [
    { x: 0, y: 0, width: w, height: h * 0.78, west: -132, east: -58, south: 8, north: 58 },
    { x: 0, y: h * 0.8, width: w * 0.4, height: h * 0.2, west: -180, east: -128, south: 50, north: 72 },
    { x: w * 0.45, y: h * 0.8, width: w * 0.26, height: h * 0.2, west: -161, east: -154, south: 18, north: 23 },
  ];
  return (x, y) => {
    for (const p of panels) {
      if (x < p.x || x >= p.x + p.width || y < p.y || y >= p.y + p.height) continue;
      return mercatorInverter(p.width, p.height, p)(x - p.x, y - p.y);
    }
    return [NaN, NaN];
  };
}

/**
 * Assign a culture to every owned cell: the nearest seed within its radius
 * wins, everything else keeps the ruler's own culture. `project` maps pixel
 * coordinates to (lon, lat); real maps use the same Mercator as the
 * rasterizer, tests pass a simple identity function.
 */
export function assignCultures(
  w: number,
  h: number,
  initialOwner: Int16Array,
  rows: CultureRow[],
  rulerNames: string[],
  project: Inverter,
): CultureGrid {
  const names: string[] = [];
  const idx = new Map<string, number>();
  const origin: string[] = [];
  const nameOf = (name: string, by: string) => {
    let i = idx.get(name);
    if (i === undefined) {
      i = names.length;
      names.push(name);
      origin.push(by);
      idx.set(name, i);
    }
    return i;
  };
  for (const name of rulerNames) nameOf(name, "");

  interface Seed { cul: number; lon: number; lat: number; cos: number; r2: number }
  const byRuler = new Map<string, Seed[]>();
  for (const row of rows) {
    const seeds: Seed[] = byRuler.get(row.ruler) ?? [];
    for (const [name, lon, lat, r = 1] of row.cultures) {
      seeds.push({ cul: nameOf(name, row.ruler), lon, lat, cos: Math.cos(lat * radians), r2: r * r });
    }
    byRuler.set(row.ruler, seeds);
  }

  // Longitude depends only on the column, latitude only on the row (Mercator).
  const lonCol = new Float64Array(w);
  for (let x = 0; x < w; x++) lonCol[x] = project(x + 0.5, 0)[0];
  const latRow = new Float64Array(h);
  for (let y = 0; y < h; y++) latRow[y] = project(0, y + 0.5)[1];

  const grid = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    const lat = latRow[y];
    for (let x = 0; x < w; x++) {
      const ruler = initialOwner[y * w + x];
      if (ruler < 0) continue;
      const seeds = byRuler.get(rulerNames[ruler] ?? "");
      if (!seeds) {
        grid[y * w + x] = idx.get(rulerNames[ruler] ?? "") ?? -1;
        continue;
      }
      const lon = lonCol[x];
      let best = -1,
        bestD = Infinity;
      for (const s of seeds) {
        const dx = (lon - s.lon) * s.cos;
        const dy = lat - s.lat;
        // Wobbly, irregular culture areas instead of perfect circles.
        const f = 0.55 + 0.9 * fbm(lon * 1.1 + s.cul * 7.3, lat * 1.1 + s.cul * 3.1);
        const d = (dx * dx + dy * dy) / (s.r2 * f * f);
        if (d <= 1 && d < bestD) {
          bestD = d;
          best = s.cul;
        }
      }
      grid[y * w + x] = best >= 0 ? best : (idx.get(rulerNames[ruler] ?? "") ?? -1);
    }
  }
  return { names, grid, origin };
}

/** Build the culture grid for a historical map source, or null when it has no table. */
export function buildCultureGrid(
  source: NonNullable<Scenario["map"]["source"]>,
  w: number,
  h: number,
  initialOwner: Int16Array,
  rulerNames: string[],
  bounds: { west: number; east: number; south: number; north: number },
): CultureGrid | null {
  const table = CULTURE_TABLES[source];
  if (!table) return null;
  const project = source === "usaStates" ? usaInverter(w, h) : mercatorInverter(w, h, bounds);
  return assignCultures(w, h, initialOwner, table.rows, rulerNames, project);
}

export function createCultureState(s: GameState): CultureState | null {
  const grid = s.t.cultureGrid;
  if (!grid) return null;
  const table = s.sc.map.source ? CULTURE_TABLES[s.sc.map.source] : undefined;
  const rivals = new Set<string>();
  for (const [a, b] of table?.rivals ?? []) rivals.add(RIVAL_KEY(a, b));
  const core = s.empires.map((e) => grid.names.indexOf(e.name));
  return { grid, unrest: new Float32Array(s.t.w * s.t.h), core, rivals, sweep: 0 };
}

/** The culture index of an empire, or -1 when unknown. */
const coreOf = (s: GameState, id: number) => s.cultures?.core[id] ?? -1;

/** Liberation: the original owner (or a same-culture ruler) recaptures a cell. */
export function welcomeBack(s: GameState, c: number, newOwner: number) {
  const cs = s.cultures;
  if (!cs) return;
  const cul = cs.grid.grid[c];
  if (cul < 0) return;
  const e = s.empires[newOwner];
  if (!e) return;
  if (coreOf(s, newOwner) === cul || cs.grid.origin[cul] === e.name) cs.unrest[c] = 0;
}

/** Growing unrest across a rotating slice of the map; revolts checked periodically. */
export function stepCultures(s: GameState) {
  const cs = s.cultures;
  if (!cs || !s.culturesOn || s.chaosMode) return; // Chaos schedules regional revolts on its own clock.
  const n = s.t.w * s.t.h;
  // Huge maps sweep a thinner slice per day with a matching larger step, so unrest grows at the same pace.
  const k = Math.min(8, Math.max(1, Math.round(areaScale(s.t.w, s.t.h))));
  const end = Math.min(n, cs.sweep + Math.ceil(n / (10 * k)));
  for (let i = cs.sweep; i < end; i++) {
    const o = s.owner[i];
    if (o < 0 || !s.empires[o]?.alive) {
      cs.unrest[i] = 0;
      continue;
    }
    const cul = cs.grid.grid[i];
    if (cul < 0) continue;
    if (cul === coreOf(s, o)) {
      cs.unrest[i] = Math.max(0, cs.unrest[i] - k);
      continue;
    }
    const originRuler = cs.grid.origin[cul];
    const rival = originRuler !== "" && cs.rivals.has(RIVAL_KEY(originRuler, s.empires[o].name));
    cs.unrest[i] = Math.min(CONFIG.cultureRevoltAt, cs.unrest[i] + k * CONFIG.cultureUnrestPerTick * (s.sc.rebellionRate ?? 1) * (rival ? CONFIG.cultureRivalMult : 1) * unrestMultiplier(s, o));
  }
  cs.sweep = end >= n ? 0 : end;
  if (s.tick % (CONFIG.cultureRevoltEvery * k) === 0) resolveRevolts(s);
}

/** Distinct, saturated color for a rebel culture, derived from its name. */
function rebelColor(name: string): [number, number, number] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = (h % 360) / 60;
  const f = (k: number) => {
    const v = 1 - Math.max(0, Math.min(1, Math.abs(((k + hue) % 6) - 2) - 1));
    return Math.round((0.55 + 0.35 * v) * 255);
  };
  return [f(5), f(3), f(1)];
}

function transferCell(s: GameState, c: number, to: number) {
  const from = s.owner[c];
  if (from === to) return;
  if (from >= 0) {
    const e = s.empires[from];
    e.troops -= e.troops / Math.max(1, e.cells);
    e.cells--;
    if (e.cells <= 0) {
      e.alive = false;
      e.troops = 0;
      s.offensives = s.offensives.filter((o) => o.from !== from);
      s.fleets = s.fleets.filter((f) => f.empire !== from);
    }
  }
  transferPopulation(s, c, from, to);
  const target = s.empires[to];
  if (target && target.homeBiome === undefined) { target.homeBiome = s.demography?.biome[c] ?? 0; target.populationCap = s.empires[from]?.populationCap ?? false; target.popScale = s.empires[from]?.popScale; target.populationSource = "Estimated"; }
  s.owner[c] = to;
  s.empires[to].cells++;
  if (s.cultures) s.cultures.unrest[c] = 0;
  markFlowChange(s, c);
}

/** Flip every rebel-ready cell of each culture to an existing or new rebel state. */
export function resolveRevolts(s: GameState) {
  const cs = s.cultures;
  if (!cs || !s.culturesOn) return;
  const { t } = s;
  if (!revoltScratch || revoltScratch.length !== t.w * t.h) revoltScratch = new Int16Array(t.w * t.h);
  const hotCul = revoltScratch; hotCul.fill(-1); // reused: no large allocation every check
  const counts = new Map<number, number>();
  for (let c = 0; c < t.w * t.h; c++) {
    if (s.owner[c] < 0 || cs.unrest[c] < CONFIG.cultureRevoltAt) continue;
    if (s.chaosMode && s.empires[s.owner[c]]?.isPlayer) continue;
    const cul = cs.grid.grid[c];
    if (cul < 0 || coreOf(s, s.owner[c]) === cul) continue;
    hotCul[c] = cul;
    counts.set(cul, (counts.get(cul) ?? 0) + 1);
  }
  if (!counts.size) return;
  const nb: number[] = [];
  for (const [cul, count] of counts) {
    if (count < CONFIG.cultureRevoltMinCells) continue;
    // A living rebel state of this culture absorbs adjacent unrest.
    const rebel = s.empires.findIndex((e) => e.alive && e.culture === cul);
    if (rebel >= 0) {
      let flipped = 0;
      let against = "";
      for (let c = 0; c < t.w * t.h; c++) {
        if (hotCul[c] !== cul) continue;
        if (!against) against = s.empires[s.owner[c]]?.name ?? "";
        for (const m of neighbors4(t, c, nb))
          if (s.owner[m] === rebel) {
            transferCell(s, c, rebel);
            flipped++;
            break;
          }
      }
      if (flipped > 0) msg(s, `${cs.grid.names[cul]} rises in revolt against ${against}`);
      continue;
    }
    // Spawn: take the largest connected ready region.
    let start = -1;
    for (let c = 0; c < t.w * t.h; c++)
      if (hotCul[c] === cul) { start = c; break; }
    if (start < 0) continue;
    const seen = new Set<number>([start]);
    const region = [start];
    for (let k = 0; k < region.length; k++)
      for (const m of neighbors4(t, region[k], nb))
        if (hotCul[m] === cul && !seen.has(m)) {
          seen.add(m);
          region.push(m);
        }
    if (region.length < CONFIG.cultureRevoltMinCells) continue;
    const ruler = s.empires[s.owner[start]]?.name ?? "their rulers";
    const name = rebellionName(cs.grid.names[cul], ruler);
    if (!canAddCountry(s)) continue;
    const id = s.empires.length;
    s.empires.push({
      id,
      name,
      color: rebelColor(name),
      troops: region.length * 2,
      cells: 0,
      alive: true,
      isPlayer: false,
      culture: cul,
      personality: { aggression: 0.8, expandBias: 0.6, naval: 0.3 },
      nextThink: s.tick,
      reserveShare: CONFIG.reserveShare,
    });
    if (s.owner[start] >= 0) grantRebelTreasury(s, id, s.owner[start], region.length);
    cs.core.push(cul);
    const cap = new Int32Array(id + 1).fill(-1);
    cap.set(s.capital);
    s.capital = cap;
    s.capital[id] = region[0];
    const rulerId = s.owner[start];
    for (const c of region) transferCell(s, c, id);
    msg(s, `${name} revolts against ${ruler}`);
    if (rulerId >= 0 && s.empires[rulerId]?.alive) godWar(s, rulerId, id);
  }
}

function neighbors4(t: Terrain, c: number, out: number[]) {
  out.length = 0;
  const x = c % t.w,
    y = (c / t.w) | 0;
  if (x > 0) out.push(c - 1);
  if (x < t.w - 1) out.push(c + 1);
  if (y > 0) out.push(c - t.w);
  if (y < t.h - 1) out.push(c + t.w);
  return out;
}

function msg(s: GameState, text: string) {
  s.messages.push({ text, tick: s.tick });
  if (s.messages.length > 8) s.messages.shift();
}

// ---- God mode actions ----

export function godIncite(s: GameState, id: number): string {
  const cs = s.cultures;
  const e = s.empires[id];
  if (!s.culturesOn) return "Rebellions are off";
  if (!cs || !e?.alive) return "Pick a country first";
  let stirred = 0;
  for (let c = 0; c < s.owner.length; c++) {
    if (s.owner[c] !== id) continue;
    const cul = cs.grid.grid[c];
    if (cul >= 0 && cul !== coreOf(s, id)) {
      cs.unrest[c] = CONFIG.cultureRevoltAt;
      stirred++;
    }
  }
  return stirred ? `${e.name}'s minorities are in open unrest` : `${e.name} has no restless minorities`;
}

export function godSuppress(s: GameState, id: number): string {
  const cs = s.cultures;
  const e = s.empires[id];
  if (!cs || !e?.alive) return "Pick a country first";
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === id) cs.unrest[c] = 0;
  return `${e.name} calms its unrest`;
}

/** Start a revolution right now: minorities break away, or a rebel faction seizes part of the country. */
export function godRevolt(s: GameState, id: number, chaos?: { name: string; flagPick?: string; start: number; regional: boolean }): string {
  if (!s.culturesOn && !chaos) return "Rebellions are off";
  const e = s.empires[id];
  if (!e?.alive) return "Pick a country first";
  if (chaos && e.isPlayer) return "The player is protected from random revolutions";
  if (e.cells < 4) return `${e.name} is too small to revolt`;
  if (!canAddCountry(s)) return "The map has reached its 250-country limit";
  const before = s.empires.length;
  if (s.cultures && !chaos) {
    godIncite(s, id);
    resolveRevolts(s);
    const last = s.messages.at(-1);
    if (s.empires.length > before || (last?.tick === s.tick && /revolt/.test(last.text))) {
      return s.messages.at(-1)?.text ?? `Revolution in ${e.name}`;
    }
  }
  // No restless minorities: a rebel faction seizes a connected region.
  const owned: number[] = [];
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === id) owned.push(c);
  const start = chaos?.start ?? owned[Math.floor(Math.random() * owned.length)];
  if (start === undefined || s.owner[start] !== id) return "No land available for revolution";
  const cul = s.cultures?.grid.grid[start] ?? -1;
  const target = Math.max(2, Math.floor(owned.length * (chaos ? 0.2 + Math.random() * 0.15 : 0.3)));
  // Random frontier growth: ragged, irregular rebel areas instead of round blobs.
  const seen = new Set([start]);
  const region = [start];
  const frontier: number[] = [];
  const nb: number[] = [];
  const addNb = (c: number) => {
    for (const m of neighbors4(s.t, c, nb))
      if (s.owner[m] === id && !seen.has(m) && (!chaos?.regional || s.cultures?.grid.grid[m] === cul)) { seen.add(m); frontier.push(m); }
  };
  addNb(start);
  while (frontier.length && region.length < target) {
    const k = (Math.random() * frontier.length) | 0;
    const c = frontier[k];
    frontier[k] = frontier[frontier.length - 1];
    frontier.pop();
    region.push(c);
    addNb(c);
  }
  if (region.length < 2) return `${e.name}'s region is too small to break away`;
  const name = chaos?.name ?? rebellionName(null, e.name);
  const rid = s.empires.length;
  const color = rebelColor(name);
  while (s.empires.some((country) => country.color.every((value, i) => value === color[i]))) color[0] = (color[0] + 1) % 256;
  s.empires.push({
    id: rid, name, color, troops: Math.max(region.length * (chaos ? 4 : 2), e.troops * (chaos ? 0.5 : 0.3)),
    ...(chaos ? { revolt: { parent: id, tick: s.tick } } : {}),
    ...(chaos?.flagPick ? { flagPick: chaos.flagPick } : {}),
    ...(chaos ? { flagIdentity: name } : {}),
    cells: 0, alive: true, isPlayer: false,
    personality: chaos ? { aggression: 0.95, expandBias: 0.9, naval: 0.4 } : { aggression: 0.8, expandBias: 0.6, naval: 0.3 },
    nextThink: s.tick, reserveShare: CONFIG.reserveShare,
  });
  grantRebelTreasury(s, rid, e.id, region.length);
  s.cultures?.core.push(chaos?.regional ? cul : -1);
  const cap = new Int32Array(rid + 1).fill(-1);
  cap.set(s.capital);
  s.capital = cap;
  s.capital[rid] = region[0];
  for (const c of region) {
    const from = s.owner[c];
    const fe = s.empires[from];
    fe.troops -= fe.troops / Math.max(1, fe.cells);
    fe.cells--;
    transferPopulation(s, c, from, rid);
    s.empires[rid].homeBiome ??= s.demography?.biome[c] ?? 0;
    s.empires[rid].populationCap = e.populationCap ?? false;
    s.empires[rid].popScale = e.popScale;
    s.empires[rid].populationSource = "Estimated";
    s.owner[c] = rid;
    s.empires[rid].cells++;
    markFlowChange(s, c);
    if (s.cultures) s.cultures.unrest[c] = 0;
  }
  const text = `Revolution! ${name} rise up in ${e.name}`;
  msg(s, text);
  if (e.alive) godWar(s, id, rid);
  return text;
}

/** Keep original cultural country identities; generic factions inherit their country name. */
export function rebellionName(original: string | null, country: string): string {
  return original?.trim() || `${country.replace(/(?: Rebels| Revolutionaries)+$/i, "")} Rebels`;
}
