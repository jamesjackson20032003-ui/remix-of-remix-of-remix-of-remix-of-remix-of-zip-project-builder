// Pure map-grid sizing: every scenario is normalised to the same base cell budget
// (so a "Europe" map is the same size whichever era it is), then the chosen map size
// (1x-20x) multiplies the cell area, and the result is capped to a maximum grid box.

/** Smallest and largest map size multiplier (times the base cell area). */
export const MAP_SCALE_MIN = 1;
export const MAP_SCALE_MAX = 20;
/** Default map size for players who never chose one. */
export const MAP_SCALE_DEFAULT = 2;
/** Sizes above this get a "may be slow" warning in the menu. */
export const MAP_SCALE_SLOW = 4;
/** Base cell count every map is normalised to at 1x (about 800 x 800). */
export const STANDARD_BASE_CELLS = 640_000;
/** No map grid may be wider or taller than this (fits common GPU texture limits). */
export const MAX_GRID = { w: 4096, h: 4096 } as const;

/** Older saves stored a named detail tier; map them onto the new multiplier. */
const LEGACY_DETAIL: Record<string, number> = { smooth: 1, balanced: 2, ultra: 4 };

/** Clamp any number to a whole multiplier between 1x and 20x. */
export function clampMapScale(value: number): number {
  if (!Number.isFinite(value)) return MAP_SCALE_DEFAULT;
  return Math.min(MAP_SCALE_MAX, Math.max(MAP_SCALE_MIN, Math.round(value)));
}

/** Read a saved map size, falling back to an old saved detail tier, then to the default. */
export function parseMapScale(value: string | null | undefined, legacyDetail?: string | null): number {
  if (value != null && value.trim() !== "" && Number.isFinite(Number(value))) return clampMapScale(Number(value));
  if (legacyDetail && legacyDetail in LEGACY_DETAIL) return LEGACY_DETAIL[legacyDetail]!;
  return MAP_SCALE_DEFAULT;
}

/** Grid dimensions for a scenario's logical width/height at a map size; `scale` multiplies logical cells. */
export function mapGridSize(width: number, height: number, mapScale: number): { w: number; h: number; scale: number } {
  let scale = Math.sqrt((STANDARD_BASE_CELLS * clampMapScale(mapScale)) / (width * height));
  scale = Math.min(scale, MAX_GRID.w / width, MAX_GRID.h / height);
  const w = Math.min(MAX_GRID.w, Math.max(1, Math.round(width * scale)));
  const h = Math.min(MAX_GRID.h, Math.max(1, Math.round(height * scale)));
  return { w, h, scale };
}

/** Grid cells at the default map size: travel speeds and weapon ranges are tuned for this many cells. */
export const TRAVEL_BASE_CELLS = STANDARD_BASE_CELLS * MAP_SCALE_DEFAULT;

/** How many grid cells one default-size cell of distance spans on a `w` x `h` grid (never below 1).
 * Boats, missiles and weapon ranges multiply by this so a crossing takes the same time on any map size. */
export function distanceScale(w: number, h: number): number {
  return Math.sqrt(areaScale(w, h));
}

/** How many times more cells this grid has than the default size (never below 1). Whole-map scans
 * refresh this many times less often, so their cost per game day stays the same on bigger maps. */
export function areaScale(w: number, h: number): number {
  return Math.max(1, (w * h) / TRAVEL_BASE_CELLS);
}
