import type { CapitalCity } from "./capitals";
import type { CapitalLocation } from "./capitals.data";
import { CONFIG } from "./config";
import { projectLocation, type MapBounds } from "./projection";

export interface RealmCapital extends CapitalLocation { realm: string }

/** Claims only initial city footprints. Ownership partitions are deliberately ignored. */
export function capitalStart(w: number, h: number, land: Uint8Array, bounds: MapBounds, names: string[], locations: RealmCapital[], existing?: (CapitalCity | undefined)[], radius = CONFIG.capitalStartRadius, minSpacing = 10) {
  const owner = new Int16Array(w * h).fill(-1);
  const capitals: (CapitalCity | undefined)[] = Array.from({ length: names.length });
  const warnings: string[] = [];
  for (let id = 0; id < names.length; id++) {
    const location = locations.find((c) => c.realm === names[id]);
    let cell = existing?.[id]?.cell ?? -1;
    let label = existing?.[id]?.name ?? `${names[id]} capital`;
    if (location) {
      if (location.lon < bounds.west || location.lon > bounds.east || location.lat < bounds.south || location.lat > bounds.north) continue;
      const [px, py] = projectLocation(location.lon, location.lat, w, h, bounds);
      let best = Infinity;
      cell = -1;
      for (let c = 0; c < land.length; c++) {
        if (land[c] !== 1) continue;
        const d = (c % w + .5 - px) ** 2 + (Math.floor(c / w) + .5 - py) ** 2;
        if (d < best) { best = d; cell = c; }
      }
      label = location.name;
    }
    if (cell < 0 || land[cell] !== 1) continue;
    const cx = cell % w, cy = Math.floor(cell / w);
    if (capitals.some((c) => c && Math.hypot(c.cell % w - cx, Math.floor(c.cell / w) - cy) < minSpacing)) {
      warnings.push(`${names[id]}: capital within 10 cells of an earlier capital; skipped`);
      continue;
    }
    capitals[id] = { cell, name: label, x: cx + .5, y: cy + .5 };
    const reach = Math.max(2, Math.ceil(radius));
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (!(Math.abs(dx) <= 2 && Math.abs(dy) <= 2) && dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const c = y * w + x;
      if (land[c] === 1 && owner[c] < 0) owner[c] = id;
    }
    owner[cell] = id;
  }
  return { owner, capitals, warnings };
}