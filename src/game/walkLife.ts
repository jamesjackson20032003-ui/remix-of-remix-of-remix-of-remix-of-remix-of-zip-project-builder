// Read-only local observations. No simulation mutation or global land scans.
import type { GameState } from './state';
import { missilePos, type MissileKind } from './missiles';
import { CELL_M, LOT, hash2, type WalkSampler } from './walkWorld';
export type Architecture = 'gabled' | 'adobe' | 'alpine' | 'eastern' | 'mediterranean';
export function architectureFor(name: string, biome: number): Architecture {
  if (/china|japan|korea|joseon|qing|ming|han|wei|wu|shu|vietnam|siam/i.test(name)) return 'eastern';
  if ([4, 11, 12, 13].includes(biome)) return 'adobe';
  if ([3, 5, 6, 7, 17].includes(biome)) return 'alpine';
  return biome === 9 ? 'mediterranean' : 'gabled';
}
export interface WalkMarker { x: number; z: number; owner: number; kind: 'border' | 'front' | 'army' | 'garrison' | 'impact' | 'silo' | 'sam' | 'launch' | 'missile' | 'interceptor'; heading: number; moving: boolean; key: string; weapon?: MissileKind; age?: number; radius?: number; altitude?: number }
export function localWarMarkers(s: GameState, x: number, z: number, radius = 450): WalkMarker[] {
  const out: WalkMarker[] = [], w = s.t.w;
  const point = (c: number) => ({ x: (c % w + 0.5) * CELL_M, z: (Math.floor(c / w) + 0.5) * CELL_M });
  const add = (cell: number, owner: number, kind: WalkMarker['kind'], key: string, moving = false, heading = 0) => {
    const p = point(cell);
    if (Math.hypot(p.x - x, p.z - z) <= radius) out.push({ ...p, owner, kind, key, moving, heading });
  };
  for (const d of s.tokens?.divisions ?? []) {
    if (d.strength <= 0 || d.ferry) continue;
    const p = point(d.cell), dest = point(d.goal >= 0 ? d.goal : d.cell);
    add(d.cell, d.empire, d.fighting ? 'front' : 'army', `division-${d.id}`, d.goal !== d.cell && !d.fighting && !d.recovering, Math.atan2(dest.x - p.x, dest.z - p.z));
  }
  for (const g of s.tokens?.garrisons ?? []) add(g.cell, g.empire, 'garrison', `guard-${g.cell}`);
  for (const o of s.offensives ?? []) for (const f of o.fronts ?? []) add(Math.max(0, Math.min(s.owner.length - 1, Math.round(f.cy) * w + Math.round(f.cx))), o.from, 'front', `front-${o.id}-${f.cx}`, o.order === 'advance', Math.atan2(f.dirx, f.diry));
  for (const c of s.capital ?? []) if (c >= 0) {
    const owner = s.owner[c];
    if (owner >= 0 && (s.empires[owner]?.troops ?? 0) > 0) add(c, owner, 'garrison', `capital-${c}`);
  }
  const r = Math.min(24, Math.ceil(radius / CELL_M)), cx = Math.floor(x / CELL_M), cz = Math.floor(z / CELL_M);
  for (let j = Math.max(0, cz - r); j < Math.min(s.t.h, cz + r); j++) for (let i = Math.max(0, cx - r); i < Math.min(w - 1, cx + r); i++) {
    const c = j * w + i, a = s.owner[c];
    if (a < 0) continue;
    for (const n of [c + 1, c + w]) {
      const b = s.owner[n];
      if (b === undefined || b < 0 || a === b || c % 3 !== 0) continue;
      const war = s.wars?.has(Math.min(a, b) * 4096 + Math.max(a, b));
      add(c, a, war ? 'front' : 'border', `border-${c}`, false, n === c + 1 ? Math.PI / 2 : 0); break;
    }
  }
  for (const site of s.missiles?.silos ?? []) add(site.cell, site.owner, 'silo', `silo-${site.cell}`);
  for (const site of s.missiles?.sams ?? []) add(site.cell, site.owner, 'sam', `sam-${site.cell}`);
  for (const mi of s.missiles?.inFlight ?? []) {
    const p = missilePos(s, mi), wx = (p.x + 0.5) * CELL_M, wz = (p.y + 0.5) * CELL_M;
    out.push({ x: wx, z: wz, owner: mi.owner, kind: 'missile', heading: Math.atan2(mi.target % w - mi.from % w, Math.floor(mi.target / w) - Math.floor(mi.from / w)), moving: true, key: `missile-${mi.id}`, weapon: mi.kind ?? 'conventional', altitude: Math.sin(p.p * Math.PI) * 550 + 8 });
    add(mi.from, mi.owner, 'launch', `launch-${mi.id}`);
  }
  for (const it of s.missiles?.interceptors ?? []) {
    const p = Math.max(0, Math.min(1, (s.tick - it.launchTick) / Math.max(1, it.hitTick - it.launchTick)));
    const start = point(it.sam), end = missilePos(s, it.missile, it.hitTick);
    const wx = start.x + ((end.x + 0.5) * CELL_M - start.x) * p, wz = start.z + ((end.y + 0.5) * CELL_M - start.z) * p;
    out.push({ x: wx, z: wz, owner: it.owner, kind: 'interceptor', heading: Math.atan2(wx - start.x, wz - start.z), moving: true, key: `interceptor-${it.id}`, altitude: Math.sin(end.p * Math.PI) * 550 * p + 8 });
  }
  for (const c of s.missiles?.craters ?? []) {
    const p = { x: c.x * CELL_M, z: c.y * CELL_M };
    if (Math.hypot(p.x - x, p.z - z) <= radius * (c.kind === 'nuke' ? 8 : 1)) out.push({ ...p, owner: c.owner, kind: 'impact', heading: 0, moving: false, key: `impact-${c.cell}-${c.tick}`, weapon: c.kind ?? 'conventional', age: s.tick - c.tick, radius: c.radius * CELL_M });
  }
  // Infrastructure/effects have their own budget so crowded borders cannot hide them.
  const distance = (a: WalkMarker, b: WalkMarker) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z);
  return [...out.filter((m) => m.kind === 'missile' || m.kind === 'interceptor').sort(distance).slice(0, 64), ...out.filter((m) => ['silo', 'sam', 'launch', 'impact'].includes(m.kind)).sort(distance).slice(0, 32), ...out.filter((m) => ['army', 'front', 'border', 'garrison'].includes(m.kind)).sort(distance).slice(0, 48)];
}
export function walkDamage(s: GameState, cell: number): number {
  const scar = s.demography?.devastation?.get(cell);
  if (scar && scar.until > s.tick) return 1;
  return (s.siegeProgress?.[cell] ?? 0) > 0 ? 0.45 : 0;
}
export function streetPoint(x: number, z: number, lane = 0): { x: number; z: number } {
  const block = LOT * 4;
  return lane % 2 === 0 ? { x, z: Math.round((z - LOT / 2) / block) * block + LOT / 2 + 3 } : { x: Math.round((x - LOT / 2) / block) * block + LOT / 2 + 3, z };
}
export function civilianRoute(world: WalkSampler, x: number, z: number, seed: number): { x: number; z: number }[] {
  if (world.urban(x, z) > 0.02) {
    const p = streetPoint(x, z, seed), distance = (1 + Math.floor(hash2(seed, 0, 83) * 3)) * LOT * 4;
    const q = seed % 2 === 0 ? { x: p.x + distance, z: p.z } : { x: p.x, z: p.z + distance };
    return [p, q].filter((v) => world.canStand(v.x, v.z));
  }
  const segments = world.roadSegmentsNear(x, z, 150).sort((a, b) => Math.hypot(a.a.x - x, a.a.z - z) - Math.hypot(b.a.x - x, b.a.z - z));
  const start = segments[0]; if (!start) return [];
  const path = segments.filter((p) => p.road === start.road && Math.abs(p.index - start.index) < 5).sort((a, b) => a.index - b.index);
  const lane = seed % 2 ? 2.5 : -2.5;
  return path.map(({ a, b }) => { const d = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z)); return { x: a.x - (b.z - a.z) / d * lane, z: a.z + (b.x - a.x) / d * lane }; }).filter((p) => world.canStand(p.x, p.z));
}
