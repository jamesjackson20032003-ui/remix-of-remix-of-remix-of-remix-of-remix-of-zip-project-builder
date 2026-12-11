// Read-only local ownership edges. Bounds prevent full-world scans while walking.
import type { GameState } from './state';
import { CELL_M } from './walkWorld';

export interface WalkBorder { ax: number; az: number; bx: number; bz: number; owner: number }
export function walkBorders(s: GameState, x: number, z: number, radius = 650): WalkBorder[] {
  const out: WalkBorder[] = [], w = s.t.w, h = s.t.h;
  const r = Math.min(40, Math.ceil(radius / CELL_M)), cx = Math.floor(x / CELL_M), cz = Math.floor(z / CELL_M);
  for (let j = Math.max(0, cz - r); j <= Math.min(h - 1, cz + r); j++) {
    for (let i = Math.max(0, cx - r); i <= Math.min(w - 1, cx + r); i++) {
      const c = j * w + i, owner = s.owner[c];
      if (owner === undefined || owner < 0) continue;
      const east = i + 1 < w ? s.owner[c + 1] : -1;
      const south = j + 1 < h ? s.owner[c + w] : -1;
      if (east !== undefined && east >= 0 && east !== owner) out.push({ ax: (i + 1) * CELL_M, az: j * CELL_M, bx: (i + 1) * CELL_M, bz: (j + 1) * CELL_M, owner });
      if (south !== undefined && south >= 0 && south !== owner) out.push({ ax: i * CELL_M, az: (j + 1) * CELL_M, bx: (i + 1) * CELL_M, bz: (j + 1) * CELL_M, owner });
    }
  }
  return out.sort((a, b) => Math.hypot((a.ax + a.bx) / 2 - x, (a.az + a.bz) / 2 - z) - Math.hypot((b.ax + b.bx) / 2 - x, (b.az + b.bz) / 2 - z)).slice(0, 600);
}