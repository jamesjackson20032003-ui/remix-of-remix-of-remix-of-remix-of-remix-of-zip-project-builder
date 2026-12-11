import { isAtWar, type GameState } from "./state";
import type { Palette, UnitFlag, View } from "./render";
import { flowNeighbors, flowPassable } from "./flow";
import { drawTacticalCounter } from "./tacticalCounter";
import type { UnitMotion } from "./unitMotion";

/** Draw exact shared war edges once, including salients and closed pockets. */
export type Vis = (cell: number) => boolean;
/** Visible cell rectangle (inclusive), used to stroke only the frontline tiles on screen. */
export type FrontBox = { x0: number; y0: number; x1: number; y1: number };
const FRONT_TILE = 32;
interface FrontCache {
  tick: number; revision: number; wars: number; voids: number; count: number;
  cols: number; rows: number; tiles: (Path2D | undefined)[]; all: Path2D;
  viewKey: number; view: Path2D | null;
}
const frontCache = new WeakMap<GameState, FrontCache>();

/** Rebuilds front geometry only when a day passes, land changes hands or the list of wars changes. */
function frontGeometry(s: GameState): FrontCache {
  const wars = s.wars.size, voids = s.missiles?.voidCells?.size ?? 0;
  const old = frontCache.get(s);
  if (old && old.tick === s.tick && old.revision === s.flow.revision && old.wars === wars && old.voids === voids && old.count === s.flow.count) return old;
  const w = s.t.w, n = s.owner.length, cols = Math.ceil(w / FRONT_TILE), rows = Math.ceil(s.t.h / FRONT_TILE);
  const tiles: (Path2D | undefined)[] = new Array(cols * rows), all = new Path2D();
  for (let k = 0; k < s.flow.count; k++) {
    const cell = s.flow.border[k];
    const x = cell % w, y = (cell / w) | 0, owner = s.owner[cell];
    const right = x < w - 1 && s.owner[cell + 1] !== owner && flowPassable(s, cell + 1) && isAtWar(s, owner, s.owner[cell + 1]);
    const down = cell + w < n && s.owner[cell + w] !== owner && flowPassable(s, cell + w) && isAtWar(s, owner, s.owner[cell + w]);
    if (!right && !down) continue;
    const i = ((y / FRONT_TILE) | 0) * cols + ((x / FRONT_TILE) | 0);
    const tile = (tiles[i] ??= new Path2D());
    if (right) { tile.moveTo(x + 1, y); tile.lineTo(x + 1, y + 1); all.moveTo(x + 1, y); all.lineTo(x + 1, y + 1); }
    if (down) { tile.moveTo(x, y + 1); tile.lineTo(x + 1, y + 1); all.moveTo(x, y + 1); all.lineTo(x + 1, y + 1); }
  }
  const next: FrontCache = { tick: s.tick, revision: s.flow.revision, wars, voids, count: s.flow.count, cols, rows, tiles, all, viewKey: -1, view: null };
  frontCache.set(s, next);
  return next;
}

/** The cached front lines inside `box`, joined into one path so overlapping strokes blend once. */
function frontPath(c: FrontCache, box?: FrontBox): Path2D {
  if (!box) return c.all;
  // One cell of slack: an edge on a tile's rim belongs to the neighbouring cell's tile.
  const tx0 = Math.max(0, Math.floor((box.x0 - 1) / FRONT_TILE)), ty0 = Math.max(0, Math.floor((box.y0 - 1) / FRONT_TILE));
  const tx1 = Math.min(c.cols - 1, Math.floor((box.x1 + 1) / FRONT_TILE)), ty1 = Math.min(c.rows - 1, Math.floor((box.y1 + 1) / FRONT_TILE));
  if (tx1 < tx0 || ty1 < ty0) return c.all;
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) * 2 >= c.cols * c.rows) return c.all; // most of the map is on screen
  const key = ((tx0 * c.cols + tx1) * c.rows + ty0) * c.rows + ty1;
  if (c.view && c.viewKey === key) return c.view;
  const view = new Path2D();
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const tile = c.tiles[ty * c.cols + tx]; if (tile) view.addPath(tile); }
  c.viewKey = key; c.view = view;
  return view;
}

export function drawTokenFronts(ctx: CanvasRenderingContext2D, s: GameState, u: number, palette: Palette, vis?: Vis, box?: FrontBox) {
  ctx.save();
  if (typeof Path2D !== "undefined") {
    const path = frontPath(frontGeometry(s), box);
    ctx.strokeStyle = palette.occupied; ctx.globalAlpha = 0.24; ctx.lineWidth = 5 * u; ctx.stroke(path);
    ctx.globalAlpha = 0.95; ctx.strokeStyle = palette.label; ctx.lineWidth = 1.2 * u; ctx.stroke(path); ctx.restore();
    return;
  }
  ctx.beginPath();
  const w = s.t.w, n = s.owner.length;
  for (let k = 0; k < s.flow.count; k++) {
    const cell = s.flow.border[k];
    if (vis && !vis(cell)) continue; // only edges on screen
    const x = cell % w, y = (cell / w) | 0, owner = s.owner[cell];
    if (x < w - 1 && s.owner[cell + 1] !== owner && flowPassable(s, cell + 1) && isAtWar(s, owner, s.owner[cell + 1])) { ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, y + 1); }
    if (cell + w < n && s.owner[cell + w] !== owner && flowPassable(s, cell + w) && isAtWar(s, owner, s.owner[cell + w])) { ctx.moveTo(x, y + 1); ctx.lineTo(x + 1, y + 1); }
  }
  ctx.strokeStyle = palette.occupied; ctx.globalAlpha = 0.24; ctx.lineWidth = 5 * u; ctx.stroke();
  ctx.globalAlpha = 0.95; ctx.strokeStyle = palette.label; ctx.lineWidth = 1.2 * u; ctx.stroke(); ctx.restore();
}

export function drawTokenDepots(ctx: CanvasRenderingContext2D, s: GameState, view: View, u: number, palette: Palette, showText = true, vis?: Vis) {
  if (view.scale < 1.2) return;
  ctx.save(); ctx.font = `600 ${8 * u}px "Chakra Petch", sans-serif`; ctx.textAlign = "center";
  for (const depot of s.tokens?.supply?.depots ?? []) {
    if (s.owner[depot.cell] !== depot.empire || (vis && !vis(depot.cell))) continue;
    const x = depot.cell % s.t.w + 0.5, y = Math.floor(depot.cell / s.t.w) + 0.5;
    const e = s.empires[depot.empire];
    if (depot.kind === "base" || depot.kind === "beachhead") {
      // Tactical outpost: flag on a staff over a small square, in national colour.
      const r = 3.5 * u;
      ctx.fillStyle = e ? `rgb(${e.color.join(",")})` : palette.capital; ctx.strokeStyle = palette.label; ctx.lineWidth = u;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.strokeRect(x - r, y - r, 2 * r, 2 * r);
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x - r, y - r - 6 * u); ctx.lineTo(x - r + 5 * u, y - r - 4.5 * u); ctx.lineTo(x - r, y - r - 3 * u); ctx.stroke();
      if (depot.kind === "beachhead") {
        ctx.beginPath(); ctx.moveTo(x - r - u, y + r); ctx.quadraticCurveTo(x, y + r + 5 * u, x + r + u, y + r); ctx.stroke();
      }
      if (view.scale >= 2.5) {
        const text = depot.kind === "beachhead" ? "Beachhead" : "Base";
        ctx.strokeStyle = palette.halo; ctx.lineWidth = 3 * u; ctx.strokeText(text, x, y + r + 9 * u);
        ctx.fillStyle = palette.label; ctx.fillText(text, x, y + r + 9 * u);
      }
      continue;
    }
    if (view.scale < 1.5 || !showText) continue;
    const text = `${Math.round(depot.reserve).toLocaleString()} reserve`;
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 3 * u; ctx.strokeText(text, x, y + 15 * u);
    ctx.fillStyle = palette.label; ctx.fillText(text, x, y + 15 * u);
    ctx.strokeStyle = palette.capital; ctx.lineWidth = u; ctx.strokeRect(x - 4 * u, y + 5 * u, 8 * u, 4 * u);
  }
  ctx.restore();
}

const convoyPos = new Map<number, { x: number; y: number }>();
/** Reinforcement columns use the same confirmed, browser-time route playback as front-line divisions. */
export function drawTokenConvoys(ctx: CanvasRenderingContext2D, s: GameState, view: View, u: number, palette: Palette, unitFlag?: UnitFlag, vis?: Vis, motion?: UnitMotion, now = 0, motionSeen?: Set<string>) {
  const seen = new Set<number>();
  // Reinforcement columns are divisions too: same counter size as front-line divisions.
  const r = (view.scale >= 2 ? 9 : 4) * u;
  ctx.save();
  for (const c of s.tokens?.convoys ?? []) {
    const e = s.empires[c.empire]; if (!e?.alive) continue;
    const tx = c.cell % s.t.w + 0.5, ty = Math.floor(c.cell / s.t.w) + 0.5;
    let p: { x: number; y: number };
    if (motion) {
      const key = `c${c.id}`; motionSeen?.add(key);
      p = motion.sampleGrid(key, s.tick, now, c.cell, s.t.w, c.route, c.cursor);
    } else {
      p = convoyPos.get(c.id) ?? { x: c.base % s.t.w + 0.5, y: Math.floor(c.base / s.t.w) + 0.5 };
      p.x += (tx - p.x) * 0.12; p.y += (ty - p.y) * 0.12; convoyPos.set(c.id, p);
    }
    seen.add(c.id);
    if (vis && !vis(c.cell)) continue; // off screen
    if (view.scale >= 1.5) { ctx.globalAlpha = 0.35; ctx.strokeStyle = palette.label; ctx.lineWidth = 0.6 * u; ctx.setLineDash([1.5 * u, 2.5 * u]); ctx.beginPath(); ctx.moveTo(p.x, p.y);
    for (let i = c.cursor + 1; i < c.route.length; i += 2) { const q = c.route[i]; if (q === undefined) continue; ctx.lineTo(q % s.t.w + 0.5, Math.floor(q / s.t.w) + 0.5); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
    const flag = unitFlag?.(c.empire, r * 2, r * 1.3) ?? null;
    drawTacticalCounter(ctx, { x: p.x, y: p.y, r, u, color: `rgb(${e.color.join(",")})`, flag, kind: "infantry", colors: palette });
  }
  for (const id of convoyPos.keys()) if (!seen.has(id)) convoyPos.delete(id);
  ctx.restore();
}

/** Selected supply route follows actual friendly cells, never a straight shortcut. */
export function drawTokenSupply(ctx: CanvasRenderingContext2D, s: GameState, cell: number, u: number, palette: Palette) {
  const supply = s.tokens?.supply;
  if (!supply || supply.depot[cell] < 0) return;
  ctx.save(); ctx.strokeStyle = palette.capital; ctx.globalAlpha = 0.5; ctx.lineWidth = u; ctx.setLineDash([3 * u, 4 * u]); ctx.beginPath();
  const owner = s.owner[cell]; let current = cell;
  ctx.moveTo(current % s.t.w + 0.5, Math.floor(current / s.t.w) + 0.5);
  for (let k = 0; k < s.owner.length; k++) {
    const next = supply.toward[current];
    if (next < 0 || next === current || s.owner[next] !== owner || !flowNeighbors(s, current).includes(next)) break;
    ctx.lineTo(next % s.t.w + 0.5, Math.floor(next / s.t.w) + 0.5); current = next;
  }
  ctx.stroke(); ctx.restore();
}