import type { GameState } from "./state";
import { airEra, airPower, airportsOf } from "./air";
import { yearOf } from "./leaderNames";

/** Render-only air war: squadrons fly from capitals to fronts and dogfight there. Never touches sim state. */
const MAX_FRONTS = 10;
const frontCache = new WeakMap<GameState, { tick: number; rev: number; fronts: { a: number; b: number; cell: number }[] }>();

/** One representative contested border cell per war pair, refreshed at most every 20 days. */
export function airFronts(s: GameState) {
  const hit = frontCache.get(s);
  if (hit && (s.tick - hit.tick < 20 || hit.rev === s.flow.revision)) return hit.fronts;
  const fronts: { a: number; b: number; cell: number }[] = [];
  const want = new Map<number, number[]>();
  for (const key of s.wars.keys()) { const a = Math.floor(key / 4096), b = key % 4096; if (airPower(s, a) > 0 || airPower(s, b) > 0) want.set(key, []); }
  if (want.size && s.flow.ready) {
    const { w } = s.t, n = s.owner.length;
    for (let i = 0; i < s.flow.count; i++) {
      const c = s.flow.border[i] ?? -1; if (c < 0) continue;
      const o = s.owner[c] ?? -1; if (o < 0) continue;
      for (const d of [c + 1, c - 1, c + w, c - w]) {
        if (d < 0 || d >= n) continue;
        const p = s.owner[d] ?? -1; if (p < 0 || p === o) continue;
        const list = want.get(Math.min(o, p) * 4096 + Math.max(o, p));
        if (list && list.length < 400) list.push(c);
      }
    }
    for (const [key, list] of want) {
      const cell = list[list.length >> 1];
      if (cell !== undefined) fronts.push({ a: Math.floor(key / 4096), b: key % 4096, cell });
    }
    fronts.sort((x, y) => (airPower(s, y.a) + airPower(s, y.b)) - (airPower(s, x.a) + airPower(s, x.b)));
    fronts.length = Math.min(fronts.length, MAX_FRONTS);
  }
  frontCache.set(s, { tick: s.tick, rev: s.flow.revision, fronts });
  return fronts;
}

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function plane(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, size: number, era: number, fill: string) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(size, size);
  ctx.fillStyle = fill; ctx.strokeStyle = "rgba(0,0,0,0.75)"; ctx.lineWidth = 0.12;
  ctx.beginPath();
  if (era >= 1) { // swept jet
    ctx.moveTo(1, 0); ctx.lineTo(-0.3, 0.7); ctx.lineTo(-0.5, 0.15); ctx.lineTo(-0.8, 0.35); ctx.lineTo(-0.7, 0);
    ctx.lineTo(-0.8, -0.35); ctx.lineTo(-0.5, -0.15); ctx.lineTo(-0.3, -0.7);
  } else { // straight-wing prop / biplane
    ctx.moveTo(0.9, 0.08); ctx.lineTo(0.2, 0.1); ctx.lineTo(0.15, 0.8); ctx.lineTo(-0.1, 0.8); ctx.lineTo(-0.15, 0.1);
    ctx.lineTo(-0.6, 0.08); ctx.lineTo(-0.75, 0.35); ctx.lineTo(-0.85, 0.35); ctx.lineTo(-0.8, 0);
    ctx.lineTo(-0.85, -0.35); ctx.lineTo(-0.75, -0.35); ctx.lineTo(-0.6, -0.08); ctx.lineTo(-0.15, -0.1);
    ctx.lineTo(-0.1, -0.8); ctx.lineTo(0.15, -0.8); ctx.lineTo(0.2, -0.1); ctx.lineTo(0.9, -0.08);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  if (era < 0.5) { ctx.fillRect(-0.05, -0.65, 0.18, 1.3); } // biplane upper wing hint
  ctx.restore();
}

/** Draws sorties and dogfights; `now` (ms) drives everything, so frames are deterministic per wall clock. */
export function drawAirWar(ctx: CanvasRenderingContext2D, s: GameState, u: number, now: number, colorOf: (id: number) => string) {
  if (!now || s.wars.size === 0) return;
  const era = airEra(yearOf(s.sc.startDate) + Math.floor(s.tick / 365));
  if (era === 0) return;
  const fronts = airFronts(s); if (!fronts.length) return;
  const { w } = s.t, t = now / 1000, size = 5 * u, speed = era >= 1 ? 0.45 : era >= 0.8 ? 0.3 : 0.2;
  ctx.save();
  for (let f = 0; f < fronts.length; f++) {
    const fr = fronts[f]!; const bx = (fr.cell % w) + 0.5, by = Math.floor(fr.cell / w) + 0.5;
    const R = 10 * u;
    for (const side of [fr.a, fr.b]) {
      const pw = airPower(s, side); if (pw <= 0) continue;
      const count = Math.max(1, Math.min(4, Math.round(Math.sqrt(pw) / 3)));
      // An air patrol over this enemy pulls the side's sorties and dogfights to that sector.
      const pat = s.empires[side]?.airPatrol ?? -1, onPatrol = pat >= 0 && s.owner[pat] === (side === fr.a ? fr.b : fr.a);
      const fx = onPatrol ? (pat % w) + 0.5 : bx, fy = onPatrol ? Math.floor(pat / w) + 0.5 : by;
      // Fly from the nearest operational airfield (capital only as a fallback).
      let cap = s.capital[side] ?? -1, best = Infinity;
      for (const c of airportsOf(s, side)) { const d = ((c % w) + 0.5 - fx) ** 2 + (Math.floor(c / w) + 0.5 - fy) ** 2; if (d < best) { best = d; cap = c; } }
      const col = colorOf(side);
      for (let k = 0; k < count; k++) {
        const seed = f * 97 + side * 13 + k * 7, ph = hash(seed);
        // Sortie: capital -> front, loop over front, then back.
        if (cap >= 0) {
          const cx = (cap % w) + 0.5, cy = Math.floor(cap / w) + 0.5, dist = Math.hypot(fx - cx, fy - cy);
          if (dist > 4) {
            const cycle = (t * speed * 40 / Math.max(20, dist) + ph) % 1, out = cycle < 0.5, q = out ? cycle * 2 : 2 - cycle * 2;
            const nx = -(fy - cy) / dist, ny = (fx - cx) / dist, bow = Math.sin(q * Math.PI) * dist * 0.12 * (out ? 1 : -1);
            const x = cx + (fx - cx) * q + nx * bow, y = cy + (fy - cy) * q + ny * bow;
            const ang = Math.atan2(fy - cy, fx - cx) + (out ? 0 : Math.PI);
            ctx.globalAlpha = 0.25; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(x + 2 * u, y + 3 * u, size * 0.5, size * 0.3, 0, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
            if (era >= 1) { ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(ang) * 14 * u, y - Math.sin(ang) * 14 * u); ctx.stroke(); }
            plane(ctx, x, y, ang, size, era, col);
          }
        }
        // Dogfight: pursuit circles over the front with tracer bursts.
        const dir = side === fr.a ? 1 : -1, a0 = t * speed * 3 * dir + ph * 6.283;
        const r = R * (0.6 + 0.4 * hash(seed + 1)), x = fx + Math.cos(a0) * r, y = fy + Math.sin(a0 * 1.3) * r * 0.7;
        const ang = Math.atan2(dir * Math.cos(a0 * 1.3) * 1.3 * 0.7, dir * -Math.sin(a0));
        // A cycle-local shoot-down: losing side's planes sometimes spiral down with smoke.
        const fall = (t * 0.15 + ph) % 1, loser = airPower(s, side) < airPower(s, side === fr.a ? fr.b : fr.a);
        if (loser && k === 0 && fall > 0.75) {
          const p = (fall - 0.75) / 0.25, sx = x + Math.cos(t * 6) * p * 3 * u, sy = y + p * 18 * u;
          ctx.fillStyle = "rgba(40,40,40,0.5)";
          for (let i = 1; i <= 5; i++) { ctx.beginPath(); ctx.arc(sx - Math.cos(t * 6) * i * u, sy - i * 3 * u, (1 + i * 0.6) * u * (1 + p), 0, 6.283); ctx.fill(); }
          if (p > 0.9) { ctx.fillStyle = "rgba(255,150,40,0.85)"; ctx.beginPath(); ctx.arc(sx, sy, 4 * u, 0, 6.283); ctx.fill(); }
          else plane(ctx, sx, sy, t * 8, size * (1 - p * 0.4), era, col);
          continue;
        }
        if (Math.sin(t * 9 + seed) > 0.6) {
          ctx.strokeStyle = "rgba(255,220,90,0.9)"; ctx.lineWidth = 0.8 * u; ctx.setLineDash([2 * u, 3 * u]);
          ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * size, y + Math.sin(ang) * size); ctx.lineTo(x + Math.cos(ang) * 16 * u, y + Math.sin(ang) * 16 * u); ctx.stroke(); ctx.setLineDash([]);
        }
        plane(ctx, x, y, ang, size, era, col);
      }
    }
  }
  ctx.restore();
}
