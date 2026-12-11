import type { GameState } from "./state";
import { LAND } from "./terrain";

/** Only geography masks residents; political ownership never clips the density. */
export function populatedLand(s: GameState, c: number): boolean {
  return c >= 0 && c < s.owner.length && s.t.terrain[c] === LAND && !s.t.bridge?.[c] && (!s.t.playable || Boolean(s.t.playable[c]));
}

/** Display-only smoothing; never spreads people into wilderness or over water. */
export function populationDisplayField(s: GameState, troops: Float32Array, out: Float32Array, tmp: Float32Array) {
  const { w, h } = s.t;
  for (let c = 0; c < out.length; c++) {
    tmp[c] = populatedLand(s, c) ? Math.max(0, s.demography?.people[c] ?? 0) + Math.max(0, troops[c] ?? 0) * 1.6 : 0;
  }
  for (let c = 0; c < out.length; c++) {
    const local = tmp[c] ?? 0;
    if (local <= 0) { out[c] = 0; continue; }
    const x = c % w, y = Math.floor(c / w);
    let sum = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nb = ny * w + nx;
      if ((tmp[nb] ?? 0) <= 0) continue;
      sum += tmp[nb] ?? 0; count++;
    }
    out[c] = local * 0.75 + (count ? sum / count : local) * 0.25;
  }
}

/** Stable stipple placement; does not consume the simulation's random stream. */
export function stippleNoise(x: number, y: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Logarithmic midtones: retain rural detail while reserving the top of the ramp for urban cores. */
export function populationHeat(value: number, reference: number): number {
  if (value <= 0) return 0;
  return Math.min(1, Math.log1p(value / Math.max(1e-9, reference) * 18) / Math.log(19));
}