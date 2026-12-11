import { customGroundRgb } from "@/game/customFeatures";
import { packPixel } from "@/game/topography";
import { SEA_CELL, type CustomMapData } from "@/game/customMap";

export type Rgb = [number, number, number];
export const hexRgb = (h: string): Rgb => {
  const n = parseInt(h.replace("#", "").slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function studioPalette(map: CustomMapData, allied: boolean) {
  const alliances = allied ? map.alliances ?? [] : [];
  const own = (i: number) => alliances.findIndex((a) => a.members.includes(i));
  const groups = Int16Array.from(map.countries, (c, i) => own(c.colonyOf !== undefined ? c.colonyOf : i));
  const colors = map.countries.map((c, i) => { const g = groups[i] ?? -1; return hexRgb(g >= 0 ? alliances[g]!.color : c.color); });
  return { groups, colors };
}

/** One pixel of the editable map, shared by the 2D canvas and the globe texture. */
export function studioPixel(map: CustomMapData, ground: Uint8Array, i: number, selected: number | null, colors: Rgb[], groups: Int16Array): number {
  const { cells, w, h } = map, v = cells[i]!, x = i % w;
  let edge = false, coast = false, landNear = false;
  const look = (k: number) => {
    const nv = cells[k]!;
    if (v === SEA_CELL) { if (nv !== SEA_CELL) landNear = true; return; }
    if (nv === SEA_CELL) coast = true;
    else if (nv !== v) {
      if (!(v >= 0 && nv >= 0 && (groups[v] ?? -1) >= 0 && groups[v] === groups[nv])) edge = true;
    }
  };
  if (x > 0) look(i - 1); if (x < w - 1) look(i + 1); if (i >= w) look(i - w); if (i < (h - 1) * w) look(i + w);
  if (v === SEA_CELL) return landNear ? packPixel(118, 168, 204) : packPixel(70, 120, 168);
  let [r, g, b] = customGroundRgb(map, ground, i);
  if (v >= 0) {
    const c = colors[v] ?? [128, 128, 128];
    r = r * 0.4 + c[0] * 0.6; g = g * 0.4 + c[1] * 0.6; b = b * 0.4 + c[2] * 0.6;
    if (v === selected) { r = r * 0.85 + 38; g = g * 0.85 + 38; b = b * 0.85 + 38; }
  }
  if (map.roads?.[i]) { r = r * 0.3 + 175; g = g * 0.3 + 155; b = b * 0.3 + 112; }
  if (edge) return v === selected && v >= 0 ? packPixel(255, 255, 255) : packPixel(r * 0.45, g * 0.45, b * 0.45);
  if (coast) return packPixel(r * 0.72, g * 0.72, b * 0.72);
  return packPixel(r, g, b);
}
