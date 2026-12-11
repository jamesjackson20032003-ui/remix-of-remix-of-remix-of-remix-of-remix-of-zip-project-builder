// Keeps every living country and rebellion visually distinct. Pure; touches colours only.
import type { GameState } from "./state";

const MIN_DIST2 = 28 * 28; // squared RGB distance below which two colours look alike
const checked = new WeakMap<GameState, { empire: GameState["empires"][number]; alive: boolean; color: number }[]>();
const colorKey = (c: number[]) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);

/** Nudge any living empire whose colour is too close to an earlier one. Returns number changed. */
export function ensureUniqueColors(s: GameState): number {
  const previous = checked.get(s);
  if (previous?.length === s.empires.length && s.empires.every((e, i) => {
    const old = previous[i];
    return old?.empire === e && old.alive === e.alive && old.color === colorKey(e.color);
  })) return 0;
  const taken: [number, number, number][] = [];
  let changed = 0;
  for (const e of s.empires) {
    if (!e.alive) continue;
    let c = e.color.map((v) => Math.round(v)) as [number, number, number];
    for (let tries = 0; tries < 64 && taken.some((t) => dist2(t, c) < MIN_DIST2); tries++) {
      // Deterministic golden-ratio walk through RGB space seeded by the id.
      const k = (e.id * 0.618034 + tries * 0.381966) % 1;
      c = [(c[0] + 97 + Math.floor(k * 60)) % 256, (c[1] + 53 + tries * 7) % 256, (c[2] + 151) % 256] as [number, number, number];
    }
    if (c.some((v, i) => v !== Math.round(e.color[i]))) { e.color = c; changed++; }
    taken.push(c);
  }
  checked.set(s, s.empires.map((e) => ({ empire: e, alive: e.alive, color: colorKey(e.color) })));
  return changed;
}

function dist2(a: number[], b: number[]) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}
