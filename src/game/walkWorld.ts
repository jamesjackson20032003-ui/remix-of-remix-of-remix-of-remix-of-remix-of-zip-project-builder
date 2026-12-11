// Pure sampler for the first-person walk mode: turns the strategy grid into
// continuous ground (height, colour, trees, buildings, crowd size). No DOM, no three.js.
import { LAND, type Terrain } from "./terrain";
import { biomeGrid, BIOME_NAMES } from "./biomes";
import type { GameState } from "./state";
import { cityRoads, RoadIndex, roadDistance, type RoadSegment } from "./walkRoads";

export const CELL_M = 20; // half each world axis: one quarter of the previous walkable area
export const EYE = 1.7;
export const SWIM_Y = -1.1; // feet depth while swimming: eyes stay just above the surface
export const SPEEDS = [1, 3, 8, 25] as const;
/** Ground detail (metres per vertex) for a given height above ground plus speed: higher and faster shows more world, coarser. */
export function viewStep(metric: number): number { return metric < 60 ? 4 : metric < 160 ? 8 : metric < 450 ? 16 : metric < 1100 ? 32 : 64; }
export const LOT = 14; // city lot size in metres
export const BUILDING_RANGES = [1200, 3500, 7000] as const;
export const BUILDING_CAPS = [1800, 1200, 1000] as const;
export const TREE_RANGES = BUILDING_RANGES;
export const TREE_CAPS = [1400, 1000] as const;
export const BUILDING_STRIDES = [1, 3, 8] as const;
export const WATER_Y = -0.2;
export const MIN_LAND_Y = 1.8;
export const WALK_FAR = 10000;
export const HORIZON_START = 7000;
export const HORIZON_END = 9800;
export const GROUND_EXTENT = 14000;
export const LOD_HYSTERESIS = 30;
export function buildingTier(distance: number, previous = -1): number {
  if (previous >= 0 && previous <= 2) {
    const min = previous === 0 ? 0 : (BUILDING_RANGES[previous - 1] ?? 0) - LOD_HYSTERESIS;
    const max = (BUILDING_RANGES[previous] ?? 0) + LOD_HYSTERESIS;
    if (distance >= min && distance <= max) return previous;
  }
  return distance < BUILDING_RANGES[0] ? 0 : distance < BUILDING_RANGES[1] ? 1 : distance <= BUILDING_RANGES[2] ? 2 : -1;
}
/** One continuous mesh: dense centre, geometrically spaced horizon, no overlapping patches. */
export function groundAxis(center: number, step: number, segments = 96, outer = GROUND_EXTENT): number[] {
  const half = segments * step / 2, edge = Math.max(outer, half * 2), rings = 24;
  const weights = Array.from({ length: rings }, (_, i) => 1.3 ** i);
  const total = weights.reduce((a, b) => a + b, 0);
  const offsets = [half];
  for (const weight of weights) offsets.push((offsets[offsets.length - 1] ?? half) + (edge - half) * weight / total);
  return [...offsets.slice(1).reverse().map((d) => center - d),
    ...Array.from({ length: segments + 1 }, (_, i) => center - half + i * step),
    ...offsets.slice(1).map((d) => center + d)];
}
/** Interpolate the very same triangles the renderer draws, including coarse distant ground. */
export function groundSurface(x: number, z: number, xs: readonly number[], zs: readonly number[], heights: ArrayLike<number>): number {
  const find = (axis: readonly number[], value: number) => {
    let lo = 0, hi = axis.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((axis[mid] ?? 0) <= value) lo = mid; else hi = mid; }
    return lo;
  };
  const i = find(xs, x), j = find(zs, z), x0 = xs[i] ?? 0, z0 = zs[j] ?? 0;
  const u = Math.max(0, Math.min(1, (x - x0) / ((xs[i + 1] ?? x0 + 1) - x0)));
  const v = Math.max(0, Math.min(1, (z - z0) / ((zs[j + 1] ?? z0 + 1) - z0)));
  const a = heights[j * xs.length + i] ?? 0, b = heights[j * xs.length + i + 1] ?? a;
  const c = heights[(j + 1) * xs.length + i] ?? a, d = heights[(j + 1) * xs.length + i + 1] ?? a;
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export interface BuildingBlock { x: number; z: number; height: number; width: number; tier: number }
/** Preserve the tallest occupied lot when reducing a city block. */
export function blockHeight(ix: number, iz: number, stride: number, sample: (x: number, z: number) => number): number {
  let height = 0;
  for (let j = 0; j < stride; j++) for (let i = 0; i < stride; i++) height = Math.max(height, sample(ix + i, iz + j));
  return height;
}
export const TREE_GRID = 9;
/** Regional architecture: wall palette and roof colour by biome class. */
export function buildingStyle(biome: number): { walls: readonly number[]; roof: number } {
  if ([4, 11, 12, 13].includes(biome)) return { walls: [0xd8c39a, 0xc9a877, 0xe2d3b0], roof: 0xbfa27a }; // adobe
  if (biome === 9) return { walls: [0xf0e8d8, 0xe8dcc0, 0xd9c7a5], roof: 0xb5532f }; // terracotta
  if ([1, 8, 10, 14, 15, 16].includes(biome)) return { walls: [0xe6dcc6, 0xcfb48a, 0xa8b49a], roof: 0x8a6a3c }; // tropical
  if ([3, 5, 6, 7, 17].includes(biome)) return { walls: [0x8a5a3c, 0xa0704a, 0x6e4a32, 0xc9c0b0], roof: 0x4a4e55 }; // timber
  return { walls: [0xd9cfc0, 0xb9a48c, 0xa9b3bd, 0xc98f6b, 0x8f9aa3, 0xe6e0d4], roof: 0x765e52 };
}
export const TREE = { broadleaf: 0, conifer: 1, palm: 2, shrub: 3 } as const;

interface Look { g: readonly [number, number, number]; trees: number; kind: number }
// Natural ground colour, tree density and tree type for each of the 18 biome classes.
const LOOKS: readonly Look[] = [
  { g: [0.33, 0.52, 0.22], trees: 0.45, kind: 0 }, // temperate broadleaf
  { g: [0.16, 0.4, 0.14], trees: 0.85, kind: 2 }, // tropical rainforest
  { g: [0.62, 0.63, 0.32], trees: 0.03, kind: 0 }, // temperate steppe
  { g: [0.24, 0.38, 0.24], trees: 0.65, kind: 1 }, // taiga
  { g: [0.86, 0.74, 0.5], trees: 0.01, kind: 3 }, // arid desert
  { g: [0.55, 0.6, 0.5], trees: 0.03, kind: 3 }, // tundra
  { g: [0.6, 0.62, 0.6], trees: 0.03, kind: 1 }, // alpine tundra
  { g: [0.93, 0.95, 0.98], trees: 0, kind: 3 }, // ice
  { g: [0.2, 0.45, 0.18], trees: 0.75, kind: 2 }, // subtropical rainforest
  { g: [0.58, 0.58, 0.32], trees: 0.18, kind: 0 }, // mediterranean
  { g: [0.28, 0.48, 0.2], trees: 0.55, kind: 0 }, // monsoon forest
  { g: [0.72, 0.6, 0.4], trees: 0.12, kind: 3 }, // xeric shrubland
  { g: [0.7, 0.64, 0.38], trees: 0.04, kind: 3 }, // dry steppe
  { g: [0.8, 0.68, 0.46], trees: 0.05, kind: 3 }, // semiarid desert
  { g: [0.7, 0.66, 0.3], trees: 0.03, kind: 0 }, // grass savanna
  { g: [0.62, 0.62, 0.28], trees: 0.14, kind: 0 }, // tree savanna
  { g: [0.45, 0.52, 0.25], trees: 0.38, kind: 0 }, // subtropical dry forest
  { g: [0.26, 0.42, 0.28], trees: 0.55, kind: 1 }, // montane forest
];

export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, 7), b = hash2(ix + 1, iy, 7), c = hash2(ix, iy + 1, 7), d = hash2(ix + 1, iy + 1, 7);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface City { x: number; z: number; r: number; name: string }
export interface TreeSpot { x: number; z: number; y: number; kind: number; scale: number }

export class WalkSampler {
  readonly w: number;
  readonly h: number;
  private readonly biome: Uint8Array;
  private readonly cities: City[] = [];
  private readonly cityBuckets = new Map<string, City[]>();
  private near: City[] = [];
  private readonly meanPeople: number;
  private readonly lotCache = new Map<City, { ix: number; iz: number; height: number }[]>();
  private readonly lod = new Map<string, number>();
  private readonly roads: RoadIndex;
  private readonly homes = new Map<string, BuildingBlock[]>();

  constructor(readonly t: Terrain, readonly s: GameState) {
    this.w = t.w; this.h = t.h;
    this.biome = biomeGrid(t);
    const add = (c: { x: number; y: number; name: string } | undefined, r: number) => {
      if (c) this.cities.push({ x: (c.x + 0.5) * CELL_M, z: (c.y + 0.5) * CELL_M, r, name: c.name });
    };
    for (const c of t.capitalCities ?? []) add(c, 230);
    for (const list of t.importantCities ?? []) for (const c of list ?? []) add(c, 150);
    for (const city of this.cities) {
      for (let iz = Math.floor((city.z - city.r) / 512); iz <= Math.floor((city.z + city.r) / 512); iz++)
        for (let ix = Math.floor((city.x - city.r) / 512); ix <= Math.floor((city.x + city.r) / 512); ix++) {
          const key = `${ix}:${iz}`, bucket = this.cityBuckets.get(key) ?? [];
          bucket.push(city); this.cityBuckets.set(key, bucket);
        }
    }
    this.roads = new RoadIndex(cityRoads(t, this.cities));
    this.roads.paths.forEach((path, r) => {
      for (let i = 5; i < path.length - 5; i += 7) {
        const p = path[i], q = path[i + 1]; if (!p || !q || hash2(r, i, 91) > 0.6 || this.urban(p.x, p.z) > 0.05) continue;
        const d = Math.max(1, Math.hypot(q.x - p.x, q.z - p.z));
        for (const side of [-1, 1]) {
          const offset = side * (14 + hash2(r, i, 93) * 6), x = p.x - (q.z - p.z) / d * offset, z = p.z + (q.x - p.x) / d * offset;
          if (this.height(x, z) < 0.9 || this.urban(x, z) > 0.05 || this.onRoad(x, z, 9)) continue;
          const key = `${Math.floor(x / 256)}:${Math.floor(z / 256)}`, homes = this.homes.get(key) ?? [];
          if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 22)) continue;
          homes.push({ x, z, height: 4 + hash2(r, i, side + 96) * 3, width: 8, tier: 0 }); this.homes.set(key, homes);
        }
      }
    });
    const people = s.demography?.people;
    let sum = 0;
    if (people) for (let i = 0; i < people.length; i++) sum += people[i];
    this.meanPeople = sum / Math.max(1, t.landCount);
  }

  private land(ix: number, iy: number): number {
    return ix >= 0 && iy >= 0 && ix < this.w && iy < this.h && this.t.terrain[iy * this.w + ix] === LAND ? 1 : 0;
  }
  private mtn(ix: number, iy: number): number {
    return ix >= 0 && iy >= 0 && ix < this.w && iy < this.h && this.t.mountain?.[iy * this.w + ix] ? 1 : 0;
  }
  private bilinear(x: number, z: number, f: (ix: number, iy: number) => number): number {
    const u = x / CELL_M - 0.5, v = z / CELL_M - 0.5, ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy;
    const a = f(ix, iy), b = f(ix + 1, iy), c = f(ix, iy + 1), d = f(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  cellAt(x: number, z: number): number {
    const ix = Math.min(this.w - 1, Math.max(0, Math.floor(x / CELL_M)));
    const iy = Math.min(this.h - 1, Math.max(0, Math.floor(z / CELL_M)));
    return iy * this.w + ix;
  }
  /** Biome with a wavy offset so region edges are not square. */
  biomeAt(x: number, z: number): number {
    const jx = x + (vnoise(x / 31, z / 31) - 0.5) * CELL_M * 0.9, jz = z + (vnoise(x / 31 + 40, z / 31 + 40) - 0.5) * CELL_M * 0.9;
    return Math.min(LOOKS.length - 1, this.biome[this.cellAt(jx, jz)] ?? 0);
  }
  /** Call when the player moves far: limits city lookups to those nearby. */
  focus(x: number, z: number, range = 700) {
    range = Math.max(range, BUILDING_RANGES[2] + 300);
    this.near = this.cities.filter((c) => Math.abs(c.x - x) < range + c.r && Math.abs(c.z - z) < range + c.r);
  }
  /** City-only sampling, capped per tier; no full-world lot sweep. */
  buildingBlocks(x: number, z: number, caps: readonly number[]): BuildingBlock[] {
    const out: BuildingBlock[] = [], counts = [0, 0, 0], seen = new Set<string>();
    const cities = [...this.near].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const nextLod = new Map<string, number>();
    for (const c of cities) {
      if (Math.hypot(c.x - x, c.z - z) - c.r > BUILDING_RANGES[2] + LOD_HYSTERESIS) continue;
      let lots = this.lotCache.get(c);
      if (!lots) {
        lots = [];
        for (let iz = Math.floor((c.z - c.r) / LOT); iz * LOT < c.z + c.r; iz++)
          for (let ix = Math.floor((c.x - c.r) / LOT); ix * LOT < c.x + c.r; ix++) {
            const height = this.building(ix, iz);
            if (height > 0) lots.push({ ix, iz, height });
          }
        this.lotCache.set(c, lots);
      }
      for (const { ix, iz, height } of lots) {
        const key = `${ix}:${iz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const bx = (ix + 0.5) * LOT, bz = (iz + 0.5) * LOT;
        const tier = buildingTier(Math.hypot(bx - x, bz - z), this.lod.get(key));
        if (tier < 0) continue;
        nextLod.set(key, tier);
        if ((counts[tier] ?? 0) >= (caps[tier] ?? 0)) continue;
        counts[tier] = (counts[tier] ?? 0) + 1;
        out.push({ x: bx, z: bz, height, width: 10.5, tier });
      }
    }
    for (const home of this.homesNear(x, z, BUILDING_RANGES[0])) {
      const tier = buildingTier(Math.hypot(home.x - x, home.z - z));
      if (tier < 0 || (counts[tier] ?? 0) >= (caps[tier] ?? 0)) continue;
      out.push({ ...home, tier }); counts[tier] = (counts[tier] ?? 0) + 1;
    }
    this.lod.clear(); nextLod.forEach((tier, key) => this.lod.set(key, tier));
    return out;
  }
  private nearestCity(x: number, z: number): { u: number; city: City | null } {
    let u = 0, city: City | null = null;
    for (const c of this.cityBuckets.get(`${Math.floor(x / 512)}:${Math.floor(z / 512)}`) ?? []) {
      const v = 1 - Math.hypot(c.x - x, c.z - z) / c.r;
      if (v > u) { u = v; city = c; }
    }
    return { u, city };
  }
  /** 0 outside towns, 1 at a city centre. */
  urban(x: number, z: number): number { return this.nearestCity(x, z).u; }

  roadPointsNear(x: number, z: number, radius: number): { x: number; z: number }[] {
    const nearby = this.roads.near(x, z, radius).sort((a, b) => roadDistance({ x, z }, a.a, a.b) - roadDistance({ x, z }, b.a, b.b));
    const first = nearby[0]; if (!first) return [];
    return nearby.filter((v) => v.road === first.road).sort((a, b) => a.index - b.index).flatMap((v) => [v.a, v.b]);
  }
  roadSegmentsNear(x: number, z: number, radius: number): RoadSegment[] { return this.roads.near(x, z, radius); }
  onRoad(x: number, z: number, width = 4): boolean { return this.roads.near(x, z, width).length > 0; }
  homesNear(x: number, z: number, radius: number): BuildingBlock[] {
    const out: BuildingBlock[] = [];
    for (let j = Math.floor((z - radius) / 256); j <= Math.floor((z + radius) / 256); j++)
      for (let i = Math.floor((x - radius) / 256); i <= Math.floor((x + radius) / 256); i++)
        for (const home of this.homes.get(`${i}:${j}`) ?? []) if (Math.hypot(home.x - x, home.z - z) < radius) out.push(home);
    return out;
  }

  /** Physical ground height in metres; keep the seabed for swimming and shoreline rules. */
  height(x: number, z: number): number {
    const f = this.bilinear(x, z, (a, b) => this.land(a, b));
    if (f <= 0.35) return -5;
    const rolling = ((vnoise(x / 140, z / 140) - 0.5) * 16 + (vnoise(x / 45, z / 45) - 0.5) * 5 + (vnoise(x / 12, z / 12) - 0.5) * 0.8) * (1 - 0.8 * Math.min(1, this.urban(x, z) * 2));
    const m = this.t.mountain ? this.bilinear(x, z, (a, b) => this.mtn(a, b)) : 0;
    const ground = Math.max(MIN_LAND_Y, 3 + rolling + m * (25 + 50 * vnoise(x / 70 + 9, z / 70)));
    return -5 + (ground + 5) * smooth(0.35, 0.6, f);
  }

  /** The only rendered surface: dry terrain or flat water, never overlapping meshes. */
  surfaceHeight(x: number, z: number): number { return Math.max(WATER_Y, this.height(x, z)); }

  /** Building height for a city lot, or 0 for streets and open ground. */
  building(ix: number, iz: number): number {
    if ((ix & 3) === 0 || (iz & 3) === 0) return 0;
    const cx = (ix + 0.5) * LOT, cz = (iz + 0.5) * LOT, u = this.urban(cx, cz);
    if (this.onRoad(cx, cz, 10) || u <= 0.05 || hash2(ix, iz, 3) > 0.25 + u * 0.7 || this.height(cx, cz) < 0.5) return 0;
    return 4 + hash2(ix, iz, 5) * (6 + u * u * 40);
  }
  private blocked(x: number, z: number): boolean {
    const ix = Math.floor(x / LOT), iz = Math.floor(z / LOT);
    if (this.homesNear(x, z, 8).some((h) => Math.abs(h.x - x) < h.width / 2 && Math.abs(h.z - z) < h.width / 2)) return true;
    return Math.abs(x - (ix + 0.5) * LOT) < 5.8 && Math.abs(z - (iz + 0.5) * LOT) < 5.8 && this.building(ix, iz) > 0;
  }
  /** Walkers stay on dry land and outside buildings. */
  canStand(x: number, z: number): boolean { return this.height(x, z) > 0.2 && !this.blocked(x, z); }
  /** The player may also wade and swim: only building walls stop them. */
  canTraverse(x: number, z: number): boolean { return !this.blocked(x, z); }
  /** Where the player's feet are: the ground, or just under the surface when swimming. */
  footing(x: number, z: number): number { return Math.max(this.height(x, z), SWIM_Y); }
  /** Nearest point to (x, z) inside the map that is not inside a building. */
  freeSpot(x: number, z: number): { x: number; z: number } {
    x = Math.min(this.w * CELL_M - 1, Math.max(1, x)); z = Math.min(this.h * CELL_M - 1, Math.max(1, z));
    this.focus(x, z);
    for (let r = 0; r <= 8; r++) for (let a = 0; a < 8; a++) {
      const px = x + Math.cos(a * 0.785) * r * 6, pz = z + Math.sin(a * 0.785) * r * 6;
      if (!this.blocked(px, pz)) return { x: px, z: pz };
    }
    return { x, z };
  }
  /** Landing point (metres) for a map cell position; water is allowed. */
  spawn(cx: number, cy: number): { x: number; z: number } { return this.freeSpot(cx * CELL_M, cy * CELL_M); }

  groundColor(x: number, z: number, h: number, out: Float32Array, o: number) {
    if (h <= WATER_Y) {
      // Sand under water vertices: the shader paints sea per pixel, so blue never smears onto land.
      out[o] = 0.8; out[o + 1] = 0.74; out[o + 2] = 0.56;
      return;
    }
    const look = LOOKS[this.biomeAt(x, z)], n = 0.88 + 0.24 * vnoise(x / 6, z / 6);
    let r = look.g[0] * n, g = look.g[1] * n, b = look.g[2] * n;
    const mix = (k: number, cr: number, cg: number, cb: number) => { r += (cr - r) * k; g += (cg - g) * k; b += (cb - b) * k; };
    const u = this.urban(x, z);
    if (u > 0) {
      const ix = Math.floor(x / LOT), iz = Math.floor(z / LOT);
      const street = (ix & 3) === 0 || (iz & 3) === 0;
      mix(Math.min(1, u * 3), street ? 0.3 * n : 0.5 * n, street ? 0.3 * n : 0.48 * n, street ? 0.32 * n : 0.44 * n);
    } else if (look.trees < 0.6 && h > 1.5 && h < 30) {
      // Farmland patchwork: fields of wheat, fallow and green crops near settled land.
      const fx = Math.floor(x / 90 + vnoise(x / 200, z / 200) * 0.6), fz = Math.floor(z / 70);
      const pick = hash2(fx, fz, 31);
      if (pick < 0.5 * (1 - look.trees)) {
        const tone = hash2(fx, fz, 32);
        mix(0.45, tone < 0.33 ? 0.78 : tone < 0.66 ? 0.5 : 0.36, tone < 0.33 ? 0.68 : tone < 0.66 ? 0.42 : 0.55, tone < 0.33 ? 0.36 : tone < 0.66 ? 0.28 : 0.22);
      }
    }
    if (h > 30) mix(smooth(30, 45, h), 0.5, 0.48, 0.46);
    if ((this.s.demography?.devastation?.get(this.cellAt(x, z))?.until ?? 0) > this.s.tick) mix(0.8, 0.2, 0.18, 0.16);
    if (h > 55) mix(smooth(55, 68, h), 0.95, 0.96, 0.98);
    if (h < 1.2) mix(1 - smooth(0.2, 1.2, h), 0.8, 0.74, 0.56);
    if (h < 0) mix(smooth(0, 3, -h) * 0.7, 0.2, 0.36, 0.42);
    out[o] = r; out[o + 1] = g; out[o + 2] = b;
  }

  tree(ix: number, iz: number): TreeSpot | null {
    const x = (ix + hash2(ix, iz, 12)) * TREE_GRID, z = (iz + hash2(ix, iz, 13)) * TREE_GRID;
    const look = LOOKS[this.biomeAt(x, z)];
    if (hash2(ix, iz, 11) > look.trees * (look.kind === 3 ? 0.35 : 0.7) || this.urban(x, z) > 0.08 || this.onRoad(x, z, 7) || this.homesNear(x, z, 12).length) return null;
    const y = this.height(x, z);
    if (y < 0.9 || y > 50) return null;
    return { x, z, y, kind: look.kind, scale: 0.7 + hash2(ix, iz, 14) * 0.7 };
  }

  /** How many people walk around here, from local population and town size. */
  crowd(x: number, z: number, max: number): number {
    const p = this.s.demography?.people[this.cellAt(x, z)] ?? 0;
    const ratio = this.meanPeople > 0 ? p / this.meanPeople : 1;
    return Math.max(2, Math.min(max, Math.round(6 * Math.sqrt(ratio) + 45 * this.urban(x, z))));
  }

  describe(x: number, z: number): string {
    const c = this.cellAt(x, z), { u, city } = this.nearestCity(x, z);
    if (this.t.terrain[c] !== LAND) return this.height(x, z) < -1 ? "Open water" : "Shoreline";
    const owner = this.s.owner[c];
    const country = this.s.empires[owner]?.name ?? "Unclaimed land";
    return `${u > 0.1 && city ? city.name : BIOME_NAMES[this.biomeAt(x, z)] ?? "Wilderness"} • ${country}`;
  }

  /** Dry spawn point (metres) nearest to a map cell. */
  nearestLand(cx: number, cy: number): { x: number; z: number } {
    const sx = Math.min(this.w - 1, Math.max(0, Math.floor(cx))), sy = Math.min(this.h - 1, Math.max(0, Math.floor(cy)));
    for (let r = 0; r < Math.max(this.w, this.h); r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = (sx + dx + 0.5) * CELL_M, z = (sy + dy + 0.5) * CELL_M;
        if (this.land(sx + dx, sy + dy) && (this.focus(x, z), this.canStand(x, z))) return { x, z };
      }
    }
    return { x: (sx + 0.5) * CELL_M, z: (sy + 0.5) * CELL_M };
  }
}
