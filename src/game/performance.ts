// Performance tiers chosen on first launch (and in menu → Display).
// Pure data + persistence: Game reads the numbers, the simulation rules never change.
import { COLOURS_ONLY, FULL_DISPLAY, type DisplaySettings } from "./displaySettings";

export type PerfTier = "low" | "medium" | "high";

export interface PerfProfile {
  labelDprCap: number;      // sharpness cap for the names/flags canvas
  overlayMs: number;        // minimum ms between tactical overlay redraws while the camera is still
  simBudgetMs: number;      // sim time per frame on smooth devices
  slowSimBudgetMax: number; // cap when the device is already below 20 FPS
  flowBudgetMs: number;     // Flow border-flip budget per frame
  renderScale: number;      // internal map/overlay resolution (CSS stretches it to full size)
  maxTicksPerFrame: number; // game days a single frame may catch up
  idleOverlayMs: number;    // overlay refresh while nothing advanced and the camera is still
  display: Readonly<DisplaySettings>;
}

const LOW_DISPLAY: Readonly<DisplaySettings> = Object.freeze({ ...COLOURS_ONLY, countryNames: true, countryNamesOnly: true, fronts: true, unitFlags: false, leaders: true });
const MEDIUM_DISPLAY: Readonly<DisplaySettings> = Object.freeze({ ...FULL_DISPLAY, relief: false, shores: false, unrest: false, guards: false, airDefense: false, unitFlags: false });

export const PERF_PROFILES: Readonly<Record<PerfTier, PerfProfile>> = Object.freeze({
  low: { labelDprCap: 1, overlayMs: 33, simBudgetMs: 3, slowSimBudgetMax: 3, flowBudgetMs: 1, renderScale: 0.5, maxTicksPerFrame: 2, idleOverlayMs: 250, display: LOW_DISPLAY },
  medium: { labelDprCap: 1.25, overlayMs: 25, simBudgetMs: 3, slowSimBudgetMax: 4, flowBudgetMs: 2, renderScale: 0.75, maxTicksPerFrame: 2, idleOverlayMs: 120, display: MEDIUM_DISPLAY },
  high: { labelDprCap: 1.25, overlayMs: 20, simBudgetMs: 4, slowSimBudgetMax: 4, flowBudgetMs: 2, renderScale: 1, maxTicksPerFrame: 3, idleOverlayMs: 33, display: FULL_DISPLAY },
});

export const PERF_KEY = "landgrab.perfTier";

export function parsePerfTier(raw: string | null | undefined): PerfTier | null {
  return raw === "low" || raw === "medium" || raw === "high" ? raw : null;
}
export function loadPerfTier(): PerfTier | null {
  try { return parsePerfTier(localStorage.getItem(PERF_KEY)); } catch { return null; }
}
export function savePerfTier(t: PerfTier) {
  try { localStorage.setItem(PERF_KEY, t); } catch { /* storage unavailable */ }
}
/** Sim budget for a frame of `interval` ms: slipping frames get at most 4ms so drawing stays fluid. */
export function simBudgetFor(p: PerfProfile, interval: number): number {
  if (interval > 50) return Math.min(p.slowSimBudgetMax, interval * 0.3);
  return interval > 20 ? Math.min(p.simBudgetMs, 4) : p.simBudgetMs;
}
/** Total simulation + Flow combat budget; the rest of a 20ms frame is reserved for drawing. */
export function workBudgetFor(p: PerfProfile, interval: number): number {
  return simBudgetFor(p, interval) + p.flowBudgetMs;
}
/** Days one frame may simulate: a device below 30 FPS never catches up on low. */
export function ticksFor(p: PerfProfile, interval: number): number {
  return interval > 33 ? Math.min(2, Math.ceil(p.maxTicksPerFrame / 2)) : p.maxTicksPerFrame;
}
/** Tier to preselect when nothing is saved: constrained CPUs/memory and high-DPI touch screens start lighter. */
export function suggestedPerfTier(dpr: number, touch: boolean, cores = 8, memoryGb = 8): PerfTier {
  if (cores <= 2 || memoryGb <= 2) return "low";
  if (cores <= 4 || memoryGb <= 4 || dpr >= 2.5 || (touch && dpr >= 2)) return "medium";
  return "high";
}

/** Next lighter tier, or null when already on the lightest. */
export function lowerTier(t: PerfTier): PerfTier | null {
  return t === "high" ? "medium" : t === "medium" ? "low" : null;
}
/** Detects sustained stutter: true once frames have run below 28 FPS for about two seconds of play. */
export class SlowFrameWatch {
  private slowMs = 0;
  push(interval: number): boolean {
    if (interval > 500) return false; // tab was hidden or the page was loading, not a slow device
    if (interval > 36) this.slowMs += interval; else this.slowMs = Math.max(0, this.slowMs - interval * 2);
    if (this.slowMs < 2000) return false;
    this.slowMs = 0;
    return true;
  }
}
