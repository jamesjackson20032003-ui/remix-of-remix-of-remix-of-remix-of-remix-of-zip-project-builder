import type { GameState } from "./state";
import { AIR, airEra, airPower, airportsOf } from "./air";
import { yearOf } from "./leaderNames";
import { F35_SPRITE } from "./f35Sprite";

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


let f35: HTMLImageElement | null = null;
function sprite(): HTMLImageElement | null {
  if (!f35 && typeof Image !== "undefined") { f35 = new Image(); f35.src = F35_SPRITE; }
  return f35 && f35.complete && f35.naturalWidth ? f35 : null;
}

const OUT = 0, FIGHT = 1, HOME = 2, DOWN = 3, GROUND = 4, RUNWAY = -0.35;
interface Jet { key: number; side: number; foe: number; home: number; x: number; y: number; h: number; v: number; bank: number; mode: number; t: number; fx: number; fy: number; tx: number; ty: number; bombs: number; cool: number; burst: number; gap: number; bomber: boolean; retire: boolean }
interface Shot { x: number; y: number; vx: number; vy: number; life: number }
interface Bomb { x: number; y: number; vx: number; vy: number; life: number }
interface Blast { x: number; y: number; age: number }
interface Show { last: number; sync: number; jets: Jet[]; shots: Shot[]; bombs: Bomb[]; blasts: Blast[] }
const shows = new WeakMap<GameState, Show>();

/** Keeps the roster at the full fleet per operational runway, shared between the country's active fronts. */
function syncRoster(s: GameState, show: Show) {
  const fronts = airFronts(s), w = s.t.w, per = new Map<number, number>();
  for (const fr of fronts) { per.set(fr.a, (per.get(fr.a) ?? 0) + 1); per.set(fr.b, (per.get(fr.b) ?? 0) + 1); }
  const want = new Map<number, { side: number; foe: number; n: number; fx: number; fy: number; ap: number[] }>();
  for (const fr of fronts) for (const [side, foe] of [[fr.a, fr.b], [fr.b, fr.a]] as const) {
    if (airPower(s, side) <= 0) continue;
    const ap = airportsOf(s, side); if (!ap.length) continue;
    const n = Math.max(1, Math.floor(ap.length * AIR.planesPerRunway / (per.get(side) ?? 1)));
    const pat = s.empires[side]?.airPatrol ?? -1, cell = pat >= 0 && s.owner[pat] === foe ? pat : fr.cell;
    want.set(side * 4096 + foe, { side, foe, n, fx: (cell % w) + 0.5, fy: Math.floor(cell / w) + 0.5, ap });
  }
  const have = new Map<number, number>();
  for (const j of show.jets) {
    const q = want.get(j.key), k = have.get(j.key) ?? 0;
    if (!q || k >= q.n) { j.retire = true; if (!q?.ap.length && !airportsOf(s, j.side).length) j.t = -1e9; continue; }
    have.set(j.key, k + 1); j.retire = false; j.fx = q.fx; j.fy = q.fy;
    if (s.owner[j.home] !== j.side) j.home = q.ap[0] ?? j.home;
  }
  for (const [key, q] of want) for (let k = have.get(key) ?? 0; k < q.n; k++) {
    const home = q.ap[Math.floor(k / AIR.planesPerRunway) % q.ap.length] ?? q.ap[0]!;
    show.jets.push({ key, side: q.side, foe: q.foe, home, x: (home % w) + 0.5, y: Math.floor(home / w) + 0.5, h: RUNWAY, v: 0, bank: 0, mode: GROUND, t: 0.4 + k * 0.9, fx: q.fx, fy: q.fy, tx: q.fx, ty: q.fy, bombs: 2, cool: 0, burst: 0, gap: 0, bomber: k % 3 === 2, retire: false });
  }
  show.jets = show.jets.filter((j) => !(j.retire && (j.mode === GROUND || j.t < -1e8)));
}

function drawJet(ctx: CanvasRenderingContext2D, j: Jet, size: number, era: number, col: string) {
  const k = j.mode === DOWN ? Math.max(0.4, 1 - j.t * 0.35) : j.mode === GROUND ? 0.75 : 1, im = era >= 1 ? sprite() : null;
  if (!im) { plane(ctx, j.x, j.y, j.h, size * 0.6 * k, era, col); return; }
  ctx.save(); ctx.translate(j.x, j.y); ctx.rotate(j.h);
  ctx.scale(size * k, size * k * (1 - 0.5 * Math.min(1, Math.abs(j.bank)))); // banking narrows the planform
  ctx.imageSmoothingEnabled = true;
  const ar = im.naturalHeight / im.naturalWidth;
  ctx.drawImage(im, -1, -ar, 2, 2 * ar);
  ctx.fillStyle = col; ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.arc(-0.2, 0, 0.17, 0, 6.283); ctx.fill(); ctx.stroke(); // national roundel
  ctx.restore();
}

/** Draws the air war: jets take off from runways, turn at a real turn radius, dogfight with cannon and bomb enemy land.
 * Everything here is wall-clock presentation kept per world in a WeakMap — it never touches sim state. */
export function drawAirWar(ctx: CanvasRenderingContext2D, s: GameState, u: number, now: number, colorOf: (id: number) => string) {
  if (!now) return;
  const era = airEra(yearOf(s.sc.startDate) + Math.floor(s.tick / 365));
  if (era === 0) return;
  let show = shows.get(s);
  if (!show) { show = { last: now, sync: 0, jets: [], shots: [], bombs: [], blasts: [] }; shows.set(s, show); }
  const gapMs = now - show.last, dt = gapMs > 0 && gapMs < 1000 ? Math.min(0.05, gapMs / 1000) : 0; show.last = now;
  if (now - show.sync > 1000 || now < show.sync) { show.sync = now; syncRoster(s, show); }
  if (!show.jets.length && !show.blasts.length) return;
  const { w, h } = s.t, ds = Math.max(1, w / 500), cruise = (era >= 1 ? 16 : era >= 0.8 ? 10 : 7) * ds;
  const r = Math.max(2.5 * ds, 14 * u), size = 9 * u, jets = show.jets;
  const steer = (j: Jet, tx: number, ty: number) => {
    let d = Math.atan2(ty - j.y, tx - j.x) - j.h; d = Math.atan2(Math.sin(d), Math.cos(d));
    const lim = (Math.max(j.v, cruise * 0.4) / r) * dt, turn = Math.max(-lim, Math.min(lim, d));
    j.h += turn; j.bank += ((lim ? turn / lim : 0) - j.bank) * Math.min(1, dt * 5);
    return d;
  };
  const pickTarget = (j: Jet) => {
    const raid = s.empires[j.side]?.airRaid ?? -1; // bombers follow the sim's front-line raids
    if (raid >= 0 && s.owner[raid] === j.foe) { j.tx = (raid % w) + 0.5 + (Math.random() - 0.5) * 2; j.ty = Math.floor(raid / w) + 0.5 + (Math.random() - 0.5) * 2; return; }
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * 6.283, q = r * Math.random() * 1.5, x = j.fx + Math.cos(a) * q, y = j.fy + Math.sin(a) * q;
      if (x >= 0 && y >= 0 && x < w && y < h && s.owner[Math.floor(y) * w + Math.floor(x)] === j.foe) { j.tx = x; j.ty = y; return; }
    }
    j.tx = j.fx; j.ty = j.fy;
  };
  if (dt > 0) for (const j of jets) {
    const hx = (j.home % w) + 0.5, hy = Math.floor(j.home / w) + 0.5;
    j.cool -= dt;
    if (j.mode === GROUND) {
      j.t -= dt; j.x = hx; j.y = hy; j.v = 0; j.bank = 0;
      if (j.t <= 0 && !j.retire) { j.mode = OUT; j.bombs = 2; j.h = Math.cos(Math.atan2(j.fy - hy, j.fx - hx) - RUNWAY) >= 0 ? RUNWAY : RUNWAY + Math.PI; pickTarget(j); }
      continue;
    }
    if (j.mode === DOWN) {
      j.t += dt; j.h += 5 * dt; j.v *= 1 - dt; j.x += Math.cos(j.h) * j.v * dt * 0.4; j.y += Math.sin(j.h) * j.v * dt * 0.4 + 3 * u * dt;
      if (j.t > 1.7) { show.blasts.push({ x: j.x, y: j.y, age: 0 }); j.mode = GROUND; j.t = 6 + Math.random() * 4; } // replacement after a turnaround
      continue;
    }
    j.v += (cruise - j.v) * Math.min(1, dt * (j.v < cruise * 0.5 ? 0.9 : 2));
    const dHome = Math.hypot(hx - j.x, hy - j.y);
    if (j.mode === OUT) {
      if (j.v > cruise * 0.45) steer(j, j.fx, j.fy); // straight take-off roll first
      if (Math.hypot(j.fx - j.x, j.fy - j.y) < r * 5) { j.mode = FIGHT; j.t = 14 + Math.random() * 10; }
    } else if (j.mode === FIGHT) {
      j.t -= dt;
      let foe: Jet | null = null, best = (r * 12) ** 2;
      if (!j.bomber || j.bombs <= 0) for (const o of jets) {
        if (o.side !== j.foe || o.mode > HOME) continue;
        const d = (o.x - j.x) ** 2 + (o.y - j.y) ** 2; if (d < best) { best = d; foe = o; }
      }
      if (foe) {
        const off = steer(j, foe.x + Math.cos(foe.h) * foe.v * 0.3, foe.y + Math.sin(foe.h) * foe.v * 0.3);
        if (best < (r * 6) ** 2 && Math.abs(off) < 0.22 && j.cool <= 0) {
          j.cool = 1.4 + Math.random(); j.burst = 4; j.gap = 0;
          if (Math.random() < 0.14) { foe.mode = DOWN; foe.t = 0; }
        }
      } else if (j.bombs > 0) {
        steer(j, j.tx, j.ty);
        if (Math.hypot(j.tx - j.x, j.ty - j.y) < r * 1.2 && j.cool <= 0) {
          if (s.owner[Math.floor(j.y) * w + Math.floor(j.x)] === j.foe) { show.bombs.push({ x: j.x, y: j.y, vx: Math.cos(j.h) * j.v * 0.6, vy: Math.sin(j.h) * j.v * 0.6, life: 0.9 }); j.bombs--; j.cool = 0.5; }
          pickTarget(j);
        }
      } else j.t = 0;
      if (j.t <= 0 || j.retire) j.mode = HOME;
    } else {
      steer(j, hx, hy);
      if (dHome < r * 4) j.v += (cruise * 0.45 - j.v) * Math.min(1, dt * 2); // approach speed
      if (dHome < Math.max(1.2 * r, 1.5)) { j.mode = GROUND; j.t = 2.5 + Math.random() * 2; j.h = RUNWAY; }
    }
    if (j.burst > 0 && (j.gap -= dt) <= 0) {
      j.burst--; j.gap = 0.07; const a = j.h + (Math.random() - 0.5) * 0.05, sv = cruise * 4;
      show.shots.push({ x: j.x + Math.cos(j.h) * size, y: j.y + Math.sin(j.h) * size, vx: Math.cos(a) * sv, vy: Math.sin(a) * sv, life: 0.32 });
    }
    j.x += Math.cos(j.h) * j.v * dt; j.y += Math.sin(j.h) * j.v * dt;
  }
  if (dt > 0) {
    for (const b of show.shots) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    for (const b of show.bombs) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - dt; b.vy *= 1 - dt; b.life -= dt; if (b.life <= 0) show.blasts.push({ x: b.x, y: b.y, age: 0 }); }
    for (const b of show.blasts) b.age += dt;
    show.shots = show.shots.filter((b) => b.life > 0); show.bombs = show.bombs.filter((b) => b.life > 0);
    show.blasts = show.blasts.filter((b) => b.age < 0.9); if (show.blasts.length > 120) show.blasts.splice(0, show.blasts.length - 120);
  }
  ctx.save();
  for (const b of show.blasts) {
    const p = b.age / 0.9, q = (4 + 10 * Math.sqrt(p)) * u;
    ctx.fillStyle = `rgba(45,40,36,${0.45 * (1 - p)})`; ctx.beginPath(); ctx.arc(b.x, b.y - p * 4 * u, q * 1.25, 0, 6.283); ctx.fill();
    if (p < 0.5) { ctx.fillStyle = `rgba(255,${Math.round(230 - 260 * p)},60,${1 - p * 1.6})`; ctx.beginPath(); ctx.arc(b.x, b.y, q * 0.8, 0, 6.283); ctx.fill(); }
    ctx.strokeStyle = `rgba(255,240,200,${0.7 * (1 - p)})`; ctx.lineWidth = u; ctx.beginPath(); ctx.arc(b.x, b.y, q * 1.6, 0, 6.283); ctx.stroke();
  }
  ctx.fillStyle = "#1c1c1c";
  for (const b of show.bombs) { ctx.beginPath(); ctx.arc(b.x, b.y, (0.8 + b.life * 1.6) * u, 0, 6.283); ctx.fill(); }
  ctx.strokeStyle = "rgba(255,225,110,0.95)"; ctx.lineWidth = 1.1 * u; ctx.beginPath();
  for (const b of show.shots) { ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035); }
  ctx.stroke();
  for (const j of jets) {
    const col = colorOf(j.side), cx = Math.cos(j.h), cy = Math.sin(j.h);
    if (j.mode !== GROUND) {
      ctx.globalAlpha = 0.22; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.ellipse(j.x + 3 * u, j.y + 5 * u, size * 0.7, size * 0.4, j.h, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
    }
    if (j.mode === DOWN) {
      ctx.fillStyle = "rgba(40,40,40,0.5)";
      for (let i = 1; i <= 5; i++) { ctx.beginPath(); ctx.arc(j.x - cx * i * 2 * u, j.y - cy * i * 2 * u - i * 2 * u, (1.5 + i * 0.8) * u, 0, 6.283); ctx.fill(); }
    } else if (j.mode !== GROUND && era >= 1 && j.v > cruise * 0.6) {
      ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = u; ctx.beginPath(); ctx.moveTo(j.x - cx * size, j.y - cy * size); ctx.lineTo(j.x - cx * size * 3.2, j.y - cy * size * 3.2); ctx.stroke();
      ctx.fillStyle = "rgba(255,170,70,0.85)"; ctx.beginPath(); ctx.arc(j.x - cx * size * 1.02, j.y - cy * size * 1.02, 1.3 * u, 0, 6.283); ctx.fill();
    }
    drawJet(ctx, j, size, era, col);
  }
  ctx.restore();
}
