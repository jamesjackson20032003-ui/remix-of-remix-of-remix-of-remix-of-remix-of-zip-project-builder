import { brushLine, brushRule, NEUTRAL, SEA_CELL, type BrushMode, type CustomMapData } from "@/game/customMap";
import { smoothSegment } from "@/game/customEditing";
import { ensureLayer } from "@/game/customFeatures";

export type Tool = "select" | "landmass" | "pan" | "country" | "fill" | "neutral" | "land" | "sea" | "deleteLand" | "capital" | "pick"
  | "biome" | "mountain" | "hills" | "pass" | "river" | "ford" | "bridge"
  | "smooth" | "island" | "road" | "eraseRoad" | "city" | "fort" | "silo" | "sam" | "airport" | "remove";
export type PaintLayer = "cells" | "biomes" | "mountains" | "roads";
export const BRUSH_TOOLS = new Set<Tool>(["country", "neutral", "land", "sea", "biome", "mountain", "hills", "pass", "smooth", "road", "eraseRoad", "island"]);
export const CLICK_TOOLS = new Set<Tool>(["pan", "pick", "capital", "fill", "deleteLand", "ford", "bridge", "city", "fort", "silo", "sam", "airport", "remove", "island"]);

export interface PaintOptions {
  tool: Tool;
  selected: number | null;
  landJoins: boolean;
  biome: number;
  brushSize: number;
}

/** One shared brush implementation for the flat canvas and raycast globe. */
export function paintStudioSegment(m: CustomMapData, o: PaintOptions, a: { x: number; y: number }, b: { x: number; y: number }, rec: Map<number, number>, mark: (cell: number) => void): PaintLayer | null {
  if (o.tool === "smooth") return smoothSegment(m, a, b, o.brushSize, (i,v) => { if (!rec.has(i)) rec.set(i,v); }, mark) ? "cells" : null;
  let data: Int16Array | Uint8Array = m.cells, layer: PaintLayer = "cells";
  let fn: ((v: number) => number | null) | null = null;
  if (o.tool === "country") {
    if (o.selected === null) return null;
    fn = brushRule("country", o.selected);
  } else if (o.tool === "land") fn = brushRule("land", o.landJoins && o.selected !== null ? o.selected : NEUTRAL);
  else if (o.tool === "neutral" || o.tool === "sea") fn = brushRule(o.tool as BrushMode, 0);
  else if (o.tool === "biome" || o.tool === "mountain" || o.tool === "hills" || o.tool === "pass" || o.tool === "road" || o.tool === "eraseRoad") {
    layer = o.tool === "biome" ? "biomes" : o.tool === "road" || o.tool === "eraseRoad" ? "roads" : "mountains";
    data = layer === "roads" ? (m.roads ??= new Uint8Array(m.cells.length)) : ensureLayer(m, layer);
    const value = o.tool === "biome" ? o.biome : o.tool === "mountain" ? 255 : o.tool === "hills" ? 110 : o.tool === "road" ? 1 : 0;
    // Geography uses a cell-aware loop so water and existing coastlines are never painted over.
    const before = rec;
    let changed = 0;
    const r = Math.max(0.5, o.brushSize);
    const r2 = r * r, x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)), x1 = Math.min(m.w - 1, Math.ceil(Math.max(a.x, b.x) + r));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)), y1 = Math.min(m.h - 1, Math.ceil(Math.max(a.y, b.y) + r));
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, r * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const cx = a.x + (b.x - a.x) * s / steps, cy = a.y + (b.y - a.y) * s / steps;
      for (let y = Math.max(y0, Math.floor(cy - r)); y <= Math.min(y1, Math.ceil(cy + r)); y++) for (let x = Math.max(x0, Math.floor(cx - r)); x <= Math.min(x1, Math.ceil(cx + r)); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue;
        const i = y * m.w + x;
        if (m.cells[i] === SEA_CELL || data[i] === value) continue;
        if (!before.has(i)) before.set(i, data[i]);
        data[i] = value; mark(i); changed++;
      }
    }
    return changed ? layer : null;
  }
  if (!fn) return null;
  const changed = brushLine(data, m.w, m.h, a.x, a.y, b.x, b.y, Math.max(0.5, o.brushSize), fn, (i, before) => {
    if (!rec.has(i)) rec.set(i, before); mark(i);
  });
  return changed ? layer : null;
}
