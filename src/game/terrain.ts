// Terrain generation: image classification, distance transforms, rivers.
import type { Scenario } from "./scenarios";
import type { CultureGrid } from "./cultures";
import { CONFIG } from "./config";
import { mapGridSize } from "./mapSize";
const CONFIG_BRIDGE_GAP = CONFIG.bridgeMaxGap;
import { capitalLocation, placeCapitals, placeImportantCities, type CapitalCity } from "./capitals";
import { capitalStart } from "./capitalStart";
import { textureImprovisedBorders } from "./improvisedBorders";

export const SEA = 0;
export const LAND = 1;
export const LAKE = 2;

export interface Continent {
  id: number;
  size: number;
}

export interface Terrain {
  w: number;
  h: number;
  terrain: Uint8Array;
  waterDist: Uint16Array; // water cells: distance to land
  landDist: Uint16Array; // land cells: distance to water
  roads?: Uint8Array | undefined;
  river: Uint8Array;
  ford: Uint8Array;
  riverWide: Uint8Array;
  continent: Int32Array;
  continents: Continent[];
  shore: Uint8Array;
  landCount: number;
  initialOwner?: Int16Array; // historical scenario country IDs, -1 = background
  playable?: Uint8Array; // optional mask; background land remains drawn, never capturable
  cultureGrid?: CultureGrid; // per-cell culture for rebellion scenarios
  capitalCities?: (CapitalCity | undefined)[];
  importantCities?: CapitalCity[][];
  setupWarnings?: string[];
  mapLines?: import("./rivers").MapLines; // projected river and mountain-spine polylines (visual)
  mountain?: Uint8Array; // 0 = lowland, else mountain height (real ranges)
  rowLat?: Float32Array; // visual only: approximate latitude of each grid row, drives biome colours
  geoBounds?: import("./projection").MapBounds; // real-world Mercator bounds for reference overlays
  geoUsa?: boolean; // true for the 3-panel USA inset Mercator map
  biome?: Uint8Array; // cached ecological geography, shared with demography and renderers
  bridge?: Uint8Array; // 1 = land-bridge cell (stored as LAND so all land rules apply; ships sail under it)
  bridges?: BridgeChord[];
}

export interface BridgeChord {
  id: number;
  cells: number[];
  landA: number;
  landB: number;
  length: number;
}

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

const tick = () => new Promise((r) => setTimeout(r, 0));

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

function hueSat(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d === 0) return { h: 0, s: 0 };
  let h: number;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s: d / mx };
}

function components(w: number, h: number, pred: (i: number) => boolean) {
  const id = new Int32Array(w * h).fill(-1);
  const sizes: number[] = [];
  const edge: boolean[] = [];
  const q = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (id[s] >= 0 || !pred(s)) continue;
    const cid = sizes.length;
    let head = 0,
      tail = 0,
      touches = false;
    q[tail++] = s;
    id[s] = cid;
    while (head < tail) {
      const c = q[head++];
      const x = c % w,
        y = (c / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      // Inlined 4-neighbour flood (same order as N4).
      if (x < w - 1 && id[c + 1] < 0 && pred(c + 1)) { id[c + 1] = cid; q[tail++] = c + 1; }
      if (x > 0 && id[c - 1] < 0 && pred(c - 1)) { id[c - 1] = cid; q[tail++] = c - 1; }
      if (y < h - 1 && id[c + w] < 0 && pred(c + w)) { id[c + w] = cid; q[tail++] = c + w; }
      if (y > 0 && id[c - w] < 0 && pred(c - w)) { id[c - w] = cid; q[tail++] = c - w; }
    }
    sizes.push(tail);
    edge.push(touches);
  }
  return { id, sizes, edge };
}

async function classify(src: string, w: number, h: number): Promise<Uint8Array> {
  const key = `landgrab:grid:v2:${src}:${w}x${h}`;
  try {
    const c = localStorage.getItem(key);
    if (c && c.length === w * h) {
      const a = new Uint8Array(w * h);
      for (let i = 0; i < a.length; i++) a[i] = c.charCodeAt(i) - 48;
      return a;
    }
  } catch {
    /* ignore */
  }
  const img = await loadImage(src);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Map canvas is unavailable");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const ir = img.width / img.height;
  const gr = w / h;
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height;
  if (ir > gr) {
    sw = img.height * gr;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / gr;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const { h: hu, s } = hueSat(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    g[i] = s > 0.18 && (hu < 60 || hu > 330) ? LAND : SEA;
  }
  // Remove specks
  const land = components(w, h, (i) => g[i] === LAND);
  for (let i = 0; i < w * h; i++) if (land.id[i] >= 0 && land.sizes[land.id[i]] < 4) g[i] = SEA;
  const water = components(w, h, (i) => g[i] !== LAND);
  for (let i = 0; i < w * h; i++)
    if (water.id[i] >= 0 && water.sizes[water.id[i]] < 4) g[i] = LAND;
  // Lakes: enclosed water bodies
  const water2 = components(w, h, (i) => g[i] !== LAND);
  for (let i = 0; i < w * h; i++) if (water2.id[i] >= 0 && !water2.edge[water2.id[i]]) g[i] = LAKE;
  try {
    let s = "";
    for (let i = 0; i < g.length; i++) s += String.fromCharCode(48 + g[i]);
    localStorage.setItem(key, s);
  } catch {
    /* ignore */
  }
  return g;
}

function distFrom(w: number, h: number, src: (i: number) => boolean) {
  // Two-pass chessboard distance transform: identical results to 8-neighbour BFS, no queue.
  const dist = new Uint16Array(w * h).fill(65535);
  for (let i = 0; i < w * h; i++) if (src(i)) dist[i] = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0, c = y * w; x < w; x++, c++) {
      let d = dist[c];
      if (d === 0) continue;
      if (x > 0 && dist[c - 1] + 1 < d) d = dist[c - 1] + 1;
      if (y > 0) {
        const u = c - w;
        if (dist[u] + 1 < d) d = dist[u] + 1;
        if (x > 0 && dist[u - 1] + 1 < d) d = dist[u - 1] + 1;
        if (x < w - 1 && dist[u + 1] + 1 < d) d = dist[u + 1] + 1;
      }
      dist[c] = d;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1, c = y * w + x; x >= 0; x--, c--) {
      let d = dist[c];
      if (d === 0) continue;
      if (x < w - 1 && dist[c + 1] + 1 < d) d = dist[c + 1] + 1;
      if (y < h - 1) {
        const b = c + w;
        if (dist[b] + 1 < d) d = dist[b] + 1;
        if (x > 0 && dist[b - 1] + 1 < d) d = dist[b - 1] + 1;
        if (x < w - 1 && dist[b + 1] + 1 < d) d = dist[b + 1] + 1;
      }
      dist[c] = d;
    }
  return dist;
}

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed),
    b = hash(xi + 1, yi, seed),
    c = hash(xi, yi + 1, seed),
    d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number) {
  return (
    vnoise(x * 0.05, y * 0.05, seed) * 0.6 +
    vnoise(x * 0.11, y * 0.11, seed + 7) * 0.3 +
    vnoise(x * 0.23, y * 0.23, seed + 13) * 0.1
  );
}

class Heap {
  k: number[] = [];
  v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k,
      v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop(): number {
    const k = this.k,
      v = this.v;
    const top = v[0];
    const lk = k.pop(),
      lv = v.pop();
    if (lk === undefined || lv === undefined) return top;
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let m = i * 2 + 1;
        if (m >= n) break;
        if (m + 1 < n && k[m + 1] < k[m]) m++;
        if (k[m] >= lk) break;
        k[i] = k[m];
        v[i] = v[m];
        i = m;
      }
      k[i] = lk;
      v[i] = lv;
    }
    return top;
  }
}

function makeRivers(t: Terrain, seed: number) {
  const { w, h, terrain, landDist, continent, continents } = t;
  const n = w * h;
  const height = new Float32Array(n);
  for (let i = 0; i < n; i++)
    if (terrain[i] === LAND) height[i] = landDist[i] * 0.6 + fbm(i % w, (i / w) | 0, seed) * 22;
  // Priority-flood pit filling, seeded from water.
  const filled = new Float32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new Heap();
  for (let i = 0; i < n; i++)
    if (terrain[i] !== LAND) {
      closed[i] = 1;
      const x = i % w,
        y = (i / w) | 0;
      for (const [dx, dy] of N4) {
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nn = ny * w + nx;
        if (terrain[nn] === LAND && !closed[nn]) {
          closed[nn] = 1;
          filled[nn] = height[nn];
          heap.push(filled[nn], nn);
        }
      }
    }
  while (heap.size) {
    const c = heap.pop();
    const x = c % w,
      y = (c / w) | 0;
    for (const [dx, dy] of N8) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nn = ny * w + nx;
      if (closed[nn] || terrain[nn] !== LAND) continue;
      closed[nn] = 1;
      filled[nn] = Math.max(height[nn], filled[c] + 0.02 + hash(nn, 7, seed) * 0.4);
      heap.push(filled[nn], nn);
    }
  }
  // D8 steepest descent
  const recv = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (terrain[i] !== LAND) continue;
    const x = i % w,
      y = (i / w) | 0;
    let best = -1,
      bs = 0;
    for (const [dx, dy] of N8) {
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nn = ny * w + nx;
      const s = (filled[i] - filled[nn]) / (dx && dy ? Math.SQRT2 : 1);
      if (s > bs) {
        bs = s;
        best = nn;
      }
    }
    recv[i] = best;
  }
  // Flow accumulation
  const order: number[] = [];
  for (let i = 0; i < n; i++) if (terrain[i] === LAND) order.push(i);
  order.sort((a, b) => filled[b] - filled[a]);
  const acc = new Float32Array(n);
  for (const i of order) acc[i] += 1;
  for (const i of order) {
    const r = recv[i];
    if (r >= 0 && terrain[r] === LAND) acc[r] += acc[i];
  }
  const T = 70;
  const isRiver = (i: number) => terrain[i] === LAND && acc[i] >= T;
  const children: number[][] = [];
  const mouths: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!isRiver(i)) continue;
    const r = recv[i];
    if (r < 0 || terrain[r] !== LAND) mouths.push(i);
    else if (isRiver(r)) (children[r] ||= []).push(i);
  }
  const nets = mouths.map((m) => {
    const cells: number[] = [m];
    const depth: number[] = [0];
    for (let k = 0; k < cells.length; k++)
      for (const ch of children[cells[k]] || []) {
        cells.push(ch);
        depth.push(depth[k] + 1);
      }
    return { m, cells, depth, cont: continent[m] };
  });
  nets.sort((a, b) => b.cells.length - a.cells.length);
  const kept = new Map<number, number>();
  for (const net of nets) {
    const cs = continents[net.cont]?.size ?? 0;
    if (cs < 3000 || net.cells.length < 18) continue;
    const k = kept.get(net.cont) ?? 0;
    if (k >= 8) continue;
    kept.set(net.cont, k + 1);
    net.cells.forEach((c, j) => {
      t.river[c] = 1;
      const d = net.depth[j];
      if (d % 24 === 8) t.ford[c] = 1; // hidden crossing points
      if (d < 8) t.riverWide[c] = 1;
    });
  }
}

/** USA map panel for a point: Alaska (including the panhandle), Hawaii or the mainland. */
export function usaRegion(lon: number, lat: number): "Alaska" | "Hawaii" | "main" {
  if (lat > 51 && (lon < -141 || (lon < -129.9 && lat > 54.6 && lat < 60))) return "Alaska";
  return lon < -150 && lat < 30 ? "Hawaii" : "main";
}

const terrainCache = new Map<string, Promise<Terrain>>();

export function generateTerrain(sc: Scenario, onProgress?: (msg: string) => void, bridges = true, mapScale = CONFIG.mapScale): Promise<Terrain> {
  const key = `${sc.id}:${sc.map.width}x${sc.map.height}@${mapScale}:${bridges ? "b" : ""}`;
  const cached = terrainCache.get(key);
  if (cached) return cached;
  const pending = generateTerrainOnce(sc, onProgress, bridges, mapScale).then((t) => (sc.freeplay ? openTerrain(t) : t)).catch((error) => {
    terrainCache.delete(key);
    throw error;
  });
  terrainCache.set(key, pending);
  return pending;
}

/** Freeplay keeps the real geography but drops starting ownership, cities and cultures: all land is open. */
function openTerrain(t: Terrain): Terrain {
  const { initialOwner: _o, playable: _p, capitalCities: _c, importantCities: _i, cultureGrid: _g, ...open } = t;
  return open;
}

async function generateTerrainOnce(
  sc: Scenario,
  onProgress?: (msg: string) => void,
  withBridges = true,
  mapScale = CONFIG.mapScale,
): Promise<Terrain> {
  const { src } = sc.map;
  let { w, h, scale: gridScale } = mapGridSize(sc.map.width, sc.map.height, mapScale);
  // Studio maps keep the grid they were drawn on.
  if (sc.custom) { w = sc.custom.w; h = sc.custom.h; gridScale = Math.sqrt((w * h) / (570 * 760)); }
  onProgress?.("Reading the map");
  let initialOwner: Int16Array | undefined;
  let cultureGrid: CultureGrid | undefined;
  let capitalCities: (CapitalCity | undefined)[] | undefined;
  let importantCities: CapitalCity[][] | undefined;
  let setupWarnings: string[] = [];
  let terrain: Uint8Array;
  let bridgeBounds: import("./projection").MapBounds | undefined;
  let mountainProject: ((lon: number, lat: number) => [number, number]) | undefined;
  let rowLatLon = 0;
  let customBiomes: Uint8Array | undefined, customMountains: Uint8Array | undefined;
  let customBridge: Uint8Array | undefined, customChords: BridgeChord[] | undefined;
  if (sc.custom) {
    onProgress?.("Drawing your map");
    const seed = await (await import("./customTerrain")).customTerrainSeed(sc.custom);
    terrain = seed.terrain;
    initialOwner = seed.owner;
    capitalCities = seed.capitalCities;
    importantCities = seed.importantCities;
    bridgeBounds = seed.bounds;
    mountainProject = seed.project;
    rowLatLon = seed.centerLon;
    customBiomes = seed.biomes;
    customMountains = seed.mountains;
    customBridge = seed.bridge;
    customChords = seed.bridges;
  } else if (sc.map.source) {
    const { historicalMap } = await import("./historicalMaps");
    const hm = await historicalMap(sc.map.source);
    if (sc.map.source !== "usaStates") bridgeBounds = hm.bounds;
    onProgress?.(hm.loading);
    const { withSnapshot } = await import("./historicalSnapshots");
    const snap = await withSnapshot(sc.map.source, sc.empires.map((e) => e.name), hm.owner);
    const { rasterizeEurope1939 } = await import("./europe1939");
    const raster = sc.map.source === "usaStates"
      ? (await import("./usaStates")).rasterizeUsaStates(w, h)
      : sc.map.source === "philippinesProvinces" ? (await import("./provinceRaster")).rasterizeProvinces(w, h, hm.bounds) : rasterizeEurope1939(w, h, snap.owner, hm.bounds);
    setupWarnings.push(...snap.warnings);
    terrain = raster.land;
    initialOwner = raster.ownership;
    const names = sc.empires.map((e) => e.name);
    if (sc.start !== "capitals") {
      const confederacy = names.indexOf("Tecumseh's Confederacy"), us = names.indexOf("United States"), tribes = names.indexOf("North American Tribes");
      textureImprovisedBorders(initialOwner, terrain, w, h, names,
        Math.floor(Math.random() * 2147483647), snap.protectedOwners,
        sc.map.source === "war1812" && confederacy >= 0 && us >= 0 ? [confederacy, us, tribes] : undefined);
    }
    let usa: { project: (lon: number, lat: number, name?: string) => [number, number]; capital: (n: string) => import("./capitals.data").CapitalLocation | undefined; city: (n: string) => import("./capitals.data").CapitalLocation[] } | undefined;
    if (sc.map.source === "usaStates") {
      const [{ projectUsa }, cities] = await Promise.all([import("./usaStates"), import("./usaCities.data")]);
      usa = { project: (lon, lat) => projectUsa(w, h, lon, lat, usaRegion(lon, lat)), capital: (n) => cities.usaCapital(n) ?? capitalLocation(n), city: cities.usaCity };
    }
    if (usa) mountainProject = (lon, lat) => usa!.project(lon, lat);
    else { const { projectLocation } = await import("./projection"); mountainProject = (lon, lat) => projectLocation(lon, lat, w, h, hm.bounds); }
    rowLatLon = (hm.bounds.west + hm.bounds.east) / 2;
    // Period capitals and ranked major cities (from 1500); older maps and sub-national maps keep their own tables.
    const { majorCities, capitalCandidates, scenarioYear } = await import("./majorCities");
    const year = scenarioYear(sc.startDate), source = sc.map.source;
    const curated = new Map(names.map((n) => [n, majorCities(n, year, source)] as const));
    const capitalLookup = (name: string) => {
      // Off-map capitals fall back to the realm's largest on-map city.
      const list = [...capitalCandidates(curated.get(name), capitalLocation(name, source), year), ...(curated.get(name)?.cities ?? [])];
      const fixed = sc.capitals?.find((c) => c.realm === name);
      return fixed ? [fixed, ...list] : list;
    };
    const cityLookup = (name: string) => curated.get(name)?.cities;
    // Real towns name off-map capitals and fill missing cities on maps from 1850 (and county/province maps).
    const fb = await import("./fallbackCities");
    const towns = year >= fb.FALLBACK_TOWNS_FROM_YEAR ? fb.fallbackTowns() : undefined;
    capitalCities = usa ? placeCapitals(w, h, usa.project, initialOwner, names, sc.map.source, usa.capital, towns) : placeCapitals(w, h, hm.bounds, initialOwner, names, sc.map.source, capitalLookup, towns);
    const regions = components(w, h, (i) => terrain[i] === LAND);
    for (let i = 0; i < terrain.length; i++) {
      if (regions.id[i] >= 0 && regions.sizes[regions.id[i]] < 4) {
        terrain[i] = SEA;
        initialOwner[i] = -1;
      }
    }
    const water = components(w, h, (i) => terrain[i] !== LAND);
    for (let i = 0; i < terrain.length; i++)
      if (water.id[i] >= 0 && !water.edge[water.id[i]]) terrain[i] = LAKE;
    fillUnownedLand(w, h, terrain, initialOwner);
    if (sc.start === "capitals") {
      const setup = capitalStart(w, h, terrain, hm.bounds, names, sc.capitals ?? [], capitalCities, sc.id === "capitalDefense" ? 0 : CONFIG.capitalStartRadius, sc.id === "capitalDefense" ? 0 : 10);
      initialOwner = setup.owner; capitalCities = setup.capitals; setupWarnings = [...setupWarnings, ...setup.warnings];
      importantCities = [];
      for (const warning of setupWarnings) console.warn(warning);
    } else importantCities = placeImportantCities(w, h, initialOwner, names, capitalCities, usa ? usa.project : hm.bounds, usa ? usa.city : cityLookup, towns);
    if (initialOwner) {
      const { buildCultureGrid } = await import("./cultures");
      cultureGrid = buildCultureGrid(sc.map.source, w, h, initialOwner, sc.empires.map((e) => e.name), hm.bounds) ?? undefined;
    }
  } else terrain = await classify(src, w, h);
  await tick();
  onProgress?.("Measuring the ocean");
  const waterDist = distFrom(w, h, (i) => terrain[i] === LAND);
  const landDist = distFrom(w, h, (i) => terrain[i] !== LAND);
  const shore = new Uint8Array(w * h);
  let landCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (terrain[i] !== LAND) continue;
    landCount++;
    const x = i % w,
      y = (i / w) | 0;
    if ((x < w - 1 && terrain[i + 1] !== LAND) || (x > 0 && terrain[i - 1] !== LAND) ||
      (y < h - 1 && terrain[i + w] !== LAND) || (y > 0 && terrain[i - w] !== LAND)) shore[i] = 1;
  }
  // Land bridges: carved after the shoreline is measured, so ships never land on them.
  let bridge = customBridge, chords = customChords;
  if (withBridges && sc.map.bridges !== false) {
    onProgress?.("Building land bridges");
    const { carveBridges, geographicBridgeOptions } = await import("./bridges");
    const pre = components(w, h, (i) => terrain[i] === LAND);
    const auto = carveBridges(w, h, terrain, pre.id, { ...(bridgeBounds ? geographicBridgeOptions(w, h, bridgeBounds) : { maxGap: (sc.map.bridgeMaxGap ?? CONFIG_BRIDGE_GAP) * gridScale }), seed: 1337 });
    if (auto.chords.length) {
      bridge ??= new Uint8Array(w * h); chords ??= [];
      for (let i = 0; i < w * h; i++) if (auto.bridge[i]) bridge[i] = 1;
      for (const chord of auto.chords) chords.push({ ...chord, id: chords.length });
    }
  }
  if (bridge) for (let i = 0; i < w * h; i++) if (bridge[i]) { terrain[i] = LAND; if (initialOwner) initialOwner[i] = -1; }
  let mountain: Uint8Array | undefined = customMountains;
  let mapLines: import("./rivers").MapLines | undefined;
  if (mountainProject) {
    mapLines = (await import("./rivers")).projectMapLines(w, h, mountainProject);
    if (!mountain) {
      const { rasterizeMountains } = await import("./mountains");
      mountain = rasterizeMountains(w, h, terrain, mountainProject, Math.floor(Math.random() * 100000));
    }
    if (bridge) for (let i = 0; i < w * h; i++) if (bridge[i]) mountain![i] = 0;
  }
  const rowLat = rowLatitudes(w, h, mountainProject, sc.map.source === "usaStates" ? -98 : rowLatLon);
  const cc = components(w, h, (i) => terrain[i] === LAND);
  const t: Terrain = {
    rowLat,
    w,
    h,
    terrain,
    waterDist,
    landDist,
    river: new Uint8Array(w * h),
    ford: new Uint8Array(w * h),
    riverWide: new Uint8Array(w * h),
    continent: cc.id,
    continents: cc.sizes.map((size, id) => ({ id, size })),
    shore,
    landCount,
    setupWarnings,
    ...(initialOwner ? {
      initialOwner,
      // Studio maps keep neutral land capturable; historical maps hide unowned background land.
      playable: Uint8Array.from(initialOwner, (o, i) => Number(sc.start === "capitals" || sc.custom ? terrain[i] === LAND : o >= 0 || Boolean(bridge?.[i]))),
    } : {}),
    ...(cultureGrid ? { cultureGrid } : {}),
    ...(mountain ? { mountain } : {}),
    ...(customBiomes ? { biome: customBiomes } : {}),
    ...(mapLines ? { mapLines } : {}),
    ...(bridgeBounds ? { geoBounds: bridgeBounds } : sc.id === "atlantic" ? { geoBounds: { west: -100, east: 25.6, south: -42.4, north: 48.7 } } : {}),
    ...(sc.map.source === "usaStates" ? { geoUsa: true } : {}),
    ...(bridge && chords ? { bridge, bridges: chords } : {}),
    ...(capitalCities ? { capitalCities } : {}),
    ...(importantCities ? { importantCities } : {}),
  };
  if (sc.map.rivers) {
    onProgress?.("Tracing rivers");
    makeRivers(t, 1337);
  }
  if (sc.custom?.roads) t.roads = sc.custom.roads.slice();
  if (sc.custom?.rivers?.length) {
    const { rasterizeCustomRivers } = await import("./customFeatures");
    const custom = rasterizeCustomRivers(sc.custom, terrain);
    t.river.set(custom.river); t.ford.set(custom.ford); t.riverWide.set(custom.riverWide);
  }
  t.landCount = 0;
  for (let i = 0; i < w * h; i++)
    if (terrain[i] === LAND && (!t.playable || t.playable[i]) && (!t.river[i] || t.ford[i])) t.landCount++;
  await tick();
  return t;
}

/** Give every unclaimed land pixel to the nearest country (across water too) so no map has empty land. */
export function fillUnownedLand(w: number, h: number, terrain: Uint8Array, owner: Int16Array) {
  const n = w * h;
  const label = new Int16Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (terrain[i] === LAND && owner[i] >= 0) { label[i] = owner[i]; queue[tail++] = i; }
  if (!tail) return;
  while (head < tail) {
    const i = queue[head++];
    const x = i % w, l = label[i];
    if (x > 0 && label[i - 1] < 0) { label[i - 1] = l; queue[tail++] = i - 1; }
    if (x < w - 1 && label[i + 1] < 0) { label[i + 1] = l; queue[tail++] = i + 1; }
    if (i >= w && label[i - w] < 0) { label[i - w] = l; queue[tail++] = i - w; }
    if (i + w < n && label[i + w] < 0) { label[i + w] = l; queue[tail++] = i + w; }
  }
  for (let i = 0; i < n; i++) if (terrain[i] === LAND && owner[i] < 0) owner[i] = label[i];
}

/** Visual only: latitude per grid row by sampling the map projection; generated maps get a
 * temperate-to-tropical sweep. Feeds biome colours, never gameplay. */
function rowLatitudes(w: number, h: number, project: ((lon: number, lat: number) => [number, number]) | undefined, lon: number): Float32Array {
  const out = new Float32Array(h);
  if (!project) { for (let y = 0; y < h; y++) out[y] = 62 - (y / Math.max(1, h - 1)) * 54; return out; }
  const lats: number[] = [], ys: number[] = [];
  for (let lat = 84; lat >= -84; lat -= 0.5) { const p = project(lon, lat); if (Number.isFinite(p[1])) { lats.push(lat); ys.push(p[1]); } }
  let k = 0;
  for (let y = 0; y < h; y++) {
    while (k < ys.length - 2 && ys[k + 1] < y) k++;
    const y0 = ys[k], y1 = ys[k + 1] ?? y0;
    const f = y1 === y0 ? 0 : Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
    out[y] = lats[k] + ((lats[k + 1] ?? lats[k]) - lats[k]) * f;
  }
  return out;
}
