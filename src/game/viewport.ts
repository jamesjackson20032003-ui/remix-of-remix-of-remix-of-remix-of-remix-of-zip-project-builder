/** Pure camera helpers and frame-rate statistics for the renderer (no DOM). */

/** How many times closer than fit-to-screen the camera may zoom on a standard 2x map. */
export const ZOOM_IN_LIMIT = 60;
/** Closest zoom: ZOOM_IN_LIMIT x the fit-to-screen zoom on a standard 2x map; bigger maps allow
 *  proportionally more, so each land square can still be zoomed to the same size. */
export function maxZoom(fit: number, mapCells: number, standardCells = 1_280_000): number {
  return fit * ZOOM_IN_LIMIT * Math.max(1, Math.sqrt(mapCells / standardCells));
}

export interface CellRect {
  x0: number; // inclusive
  y0: number; // inclusive
  x1: number; // exclusive
  y1: number; // exclusive
}

/**
 * Map cells covered by the screen for a camera `{scale, ox, oy}` (screen = cell * scale + offset).
 * `margin` adds extra cells on every side; returns null when the map is entirely off-screen.
 */
export function visibleCells(
  view: { scale: number; ox: number; oy: number },
  screenW: number,
  screenH: number,
  mapW: number,
  mapH: number,
  margin = 0,
): CellRect | null {
  if (!(view.scale > 0)) return null;
  const x0 = Math.max(0, Math.floor(-view.ox / view.scale) - margin);
  const y0 = Math.max(0, Math.floor(-view.oy / view.scale) - margin);
  const x1 = Math.min(mapW, Math.ceil((screenW - view.ox) / view.scale) + margin);
  const y1 = Math.min(mapH, Math.ceil((screenH - view.oy) / view.scale) + margin);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

/** True when `inner` lies completely inside `outer`. */
export function rectContains(outer: CellRect | null, inner: CellRect | null): boolean {
  if (!inner) return true;
  if (!outer) return false;
  return inner.x0 >= outer.x0 && inner.y0 >= outer.y0 && inner.x1 <= outer.x1 && inner.y1 <= outer.y1;
}

/** Conservative effect culling: includes the entire glow, plume or curved-path bounds. */
export function effectVisible(rect: CellRect, x: number, y: number, radius: number): boolean {
  return x + radius >= rect.x0 && x - radius <= rect.x1 && y + radius >= rect.y0 && y - radius <= rect.y1;
}

export interface FrameReport {
  fps: number;
  avgMs: number;
  worstMs: number;
  /** Share of frames slower than 1.5 × the 60 Hz budget (~25 ms). */
  jank: number;
  phases: Record<string, number>; // average ms per frame
  cells: number; // visible cells in the last frame
}

/** Rolling window of recent frame durations plus averaged per-phase timings. */
export class FrameStats {
  private times: number[] = [];
  private phaseSums = new Map<string, number[]>();
  cells = 0;
  constructor(private size = 120) {}

  frame(ms: number, phases: Record<string, number> = {}) {
    this.times.push(ms);
    if (this.times.length > this.size) this.times.shift();
    for (const [k, v] of Object.entries(phases)) {
      const arr = this.phaseSums.get(k) ?? [];
      arr.push(v);
      if (arr.length > this.size) arr.shift();
      this.phaseSums.set(k, arr);
    }
  }

  report(): FrameReport {
    const t = this.times;
    const sum = t.reduce((a, b) => a + b, 0);
    const avg = t.length ? sum / t.length : 0;
    const phases: Record<string, number> = {};
    for (const [k, arr] of this.phaseSums) phases[k] = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    return {
      fps: avg > 0 ? 1000 / avg : 0,
      avgMs: avg,
      worstMs: t.length ? Math.max(...t) : 0,
      jank: t.length ? t.filter((x) => x > 25).length / t.length : 0,
      phases,
      cells: this.cells,
    };
  }
}

/**
 * Free-roam camera: the map can be dragged anywhere, past its edges and off-centre.
 * The only limit is a safety net — at least `keep` screen pixels of the map stay on
 * screen on each axis, so it can never be lost entirely.
 */
export function clampView(
  view: { scale: number; ox: number; oy: number },
  screenW: number,
  screenH: number,
  mapW: number,
  mapH: number,
  keep = 64,
): { scale: number; ox: number; oy: number } {
  const axis = (o: number, screen: number, size: number) => {
    const k = Math.min(keep, size, screen);
    return Math.min(screen - k, Math.max(k - size, o));
  };
  return { scale: view.scale, ox: axis(view.ox, screenW, mapW * view.scale), oy: axis(view.oy, screenH, mapH * view.scale) };
}

/** Pixel density for the names-and-flags canvas: the screen's density, capped at 3x and
 *  at about 8 million pixels so huge monitors stay fast; never below 1. */
export function labelCanvasDpr(deviceDpr: number, cssW: number, cssH: number, maxPixels = 8_000_000): number {
  const want = Math.min(3, Math.max(1, deviceDpr || 1));
  const area = Math.max(1, cssW * cssH);
  return Math.max(1, Math.min(want, Math.sqrt(maxPixels / area)));
}
