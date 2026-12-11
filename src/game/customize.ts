// Player customization: rename and recolor any living country. Pure sim edits; IDs, treaties and combat are untouched.
import type { GameState } from "./state";

export const PALETTE: [number, number, number][] = [
  [196, 58, 49], [221, 132, 46], [222, 190, 66], [120, 164, 72], [52, 128, 92], [58, 150, 160],
  [56, 106, 180], [92, 76, 168], [150, 72, 150], [196, 92, 140], [128, 92, 60], [90, 96, 104],
];

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = (c: [number, number, number]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0))).toString(16).padStart(2, "0")).join("");

/** Rename a country; returns an error or null. Names are trimmed and limited to 32 characters. */
export function renameEmpire(s: GameState, id: number, name: string): string | null {
  const e = s.empires[id];
  if (!e?.alive) return "That country is unavailable";
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 32);
  if (!clean) return "Enter a name";
  e.name = clean;
  return null;
}

/** Recolor a country; returns an error or null. */
export function recolorEmpire(s: GameState, id: number, color: [number, number, number]): string | null {
  const e = s.empires[id];
  if (!e?.alive) return "That country is unavailable";
  if (color.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return "Invalid colour";
  e.color = [color[0], color[1], color[2]];
  s.flow.revision++;
  return null;
}
