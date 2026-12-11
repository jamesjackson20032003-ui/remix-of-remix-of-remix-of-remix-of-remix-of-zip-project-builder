// Static scenery network; never changes ownership or simulation travel rules.
import { CELL_M, hash2 } from './walkWorld';
import type { Terrain } from './terrain';
export interface RoadPoint { x: number; z: number }
export interface RoadSegment { a: RoadPoint; b: RoadPoint; road: number; index: number }
export function roadDistance(p: RoadPoint, a: RoadPoint, b: RoadPoint): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / Math.max(0.001, dx * dx + dz * dz)));
  return Math.hypot(p.x - a.x - u * dx, p.z - a.z - u * dz);
}
export function cityRoads(t: Terrain, cities: readonly RoadPoint[]): RoadPoint[][] {
  const roads: RoadPoint[][] = [], pairs = new Set<string>();
  const dry = (p: RoadPoint) => {
    const x = Math.floor(p.x / CELL_M), z = Math.floor(p.z / CELL_M);
    return x >= 0 && z >= 0 && x < t.w && z < t.h && t.terrain[z * t.w + x] === 1;
  };
  for (let i = 0; i < cities.length; i++) {
    const a = cities[i]; if (!a) continue;
    const neighbors = cities.map((b, j) => ({ b, j, d: Math.hypot(a.x - b.x, a.z - b.z) })).filter((v) => v.j !== i && v.d > 1).sort((u, v) => u.d - v.d).slice(0, 3);
    for (const { b, j, d } of neighbors) {
      const key = `${Math.min(i, j)}:${Math.max(i, j)}`; if (pairs.has(key)) continue; pairs.add(key);
      const n = Math.ceil(d / 12), path: RoadPoint[] = [];
      for (let k = 0; k <= n; k++) {
        const u = k / n, bend = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 3 + hash2(i, j) * 2) * Math.min(60, d * 0.07);
        path.push({ x: a.x + (b.x - a.x) * u - (b.z - a.z) / d * bend, z: a.z + (b.z - a.z) * u + (b.x - a.x) / d * bend });
      }
      if (path.every(dry)) { roads.push(path); continue; }
      // Bounded land routing around coastlines. No ocean roads or fabricated bridges.
      const start = Math.floor(a.z / CELL_M) * t.w + Math.floor(a.x / CELL_M), end = Math.floor(b.z / CELL_M) * t.w + Math.floor(b.x / CELL_M);
      const queue = [start], prev = new Map<number, number>([[start, -1]]);
      for (let h = 0; h < queue.length && h < 12000 && !prev.has(end); h++) {
        const c = queue[h]; if (c === undefined) continue;
        const x = c % t.w, z = Math.floor(c / t.w);
        for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const nx = x + (dx ?? 0), nz = z + (dz ?? 0), cell = nz * t.w + nx;
          if (nx < 0 || nz < 0 || nx >= t.w || nz >= t.h || t.terrain[cell] !== 1 || prev.has(cell)) continue;
          prev.set(cell, c); queue.push(cell);
        }
      }
      if (prev.has(end)) {
        const cells: RoadPoint[] = [];
        for (let c = end; c >= 0; c = prev.get(c) ?? -1) cells.push({ x: (c % t.w + 0.5) * CELL_M, z: (Math.floor(c / t.w) + 0.5) * CELL_M });
        roads.push(cells.reverse());
      }
    }
  }
  return roads;
}
export class RoadIndex {
  private buckets = new Map<string, RoadSegment[]>();
  constructor(readonly paths: RoadPoint[][]) {
    paths.forEach((path, road) => path.forEach((b, index) => {
      const a = path[index - 1]; if (!a) return;
      const seg = { a, b, road, index };
      for (let z = Math.floor(Math.min(a.z, b.z) / 256); z <= Math.floor(Math.max(a.z, b.z) / 256); z++)
        for (let x = Math.floor(Math.min(a.x, b.x) / 256); x <= Math.floor(Math.max(a.x, b.x) / 256); x++) {
          const key = `${x}:${z}`, bucket = this.buckets.get(key) ?? []; bucket.push(seg); this.buckets.set(key, bucket);
        }
    }));
  }
  near(x: number, z: number, radius: number): RoadSegment[] {
    const out = new Set<RoadSegment>();
    for (let j = Math.floor((z - radius) / 256); j <= Math.floor((z + radius) / 256); j++)
      for (let i = Math.floor((x - radius) / 256); i <= Math.floor((x + radius) / 256); i++)
        for (const seg of this.buckets.get(`${i}:${j}`) ?? []) if (roadDistance({ x, z }, seg.a, seg.b) <= radius) out.add(seg);
    return [...out];
  }
}