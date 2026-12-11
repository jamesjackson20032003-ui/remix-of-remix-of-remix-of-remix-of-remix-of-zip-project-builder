// Draws rulers and field marshals as military unit counters with their legions: a flag counter
// with a gilded frame and crown for the ruler's Royal Guard, rank stars for a marshal's corps,
// and a strength bar for the troops that stay with the leader. Screen space, sim state only.
import { formatTroops } from "./demographics";
import { isAtWar, type GameState } from "./state";
import type { Palette, UnitFlag, View } from "./render";
import { legionRatio, type Ferry, type Legion, type LeaderRef, type Marshal } from "./leaders";
import { STIRNER_PORTRAIT } from "./portraits";

const GOLD = "#f5c542", GOLD_EDGE = "#5a4300";
const pos = new Map<string, { x: number; y: number }>();

/** Screen positions of the player's leader counters from the last frame, for tap selection. */
export interface LeaderHit { ref: LeaderRef; x: number; y: number }
export const leaderHits: LeaderHit[] = [];

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, palette: Palette, bold = false) {
  ctx.font = `${bold ? 700 : 600} 10px system-ui`;
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.lineWidth = 3; ctx.strokeStyle = palette.halo; ctx.strokeText(text, x, y);
  ctx.fillStyle = palette.label; ctx.fillText(text, x, y);
}

function crownBadge(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.5); ctx.lineTo(x - s, y - s * 0.5); ctx.lineTo(x - s * 0.5, y);
  ctx.lineTo(x, y - s * 0.8); ctx.lineTo(x + s * 0.5, y); ctx.lineTo(x + s, y - s * 0.5); ctx.lineTo(x + s, y + s * 0.5);
  ctx.closePath();
  ctx.fillStyle = GOLD; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = GOLD_EDGE; ctx.stroke();
}

let portraitImg: HTMLImageElement | null = null;
/** Max Stirner's portrait, loaded once on first use; null until it has arrived. */
function portrait(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  if (!portraitImg) { portraitImg = new Image(); portraitImg.decoding = "async"; portraitImg.src = STIRNER_PORTRAIT; }
  return portraitImg.complete && portraitImg.naturalWidth > 0 ? portraitImg : null;
}

/** Round portrait medallion with a ring; falls back to a dark disc with his initials while loading. */
function portraitBadge(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, ring: string, palette: Palette) {
  const img = portrait();
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = palette.label; ctx.fill();
  if (img) {
    ctx.save(); ctx.clip();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    // Square crop from the top of the picture, where the face is.
    ctx.drawImage(img, (img.naturalWidth - side) / 2, 0, side, side, x - rad, y - rad, rad * 2, rad * 2);
    ctx.restore();
  } else {
    ctx.font = `700 ${Math.round(rad)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = palette.halo; ctx.fillText("MS", x, y + 0.5);
  }
  ctx.lineWidth = 1.5; ctx.strokeStyle = ring; ctx.stroke();
  ctx.restore();
}

const amount = formatTroops;

export function drawLeaders(ctx: CanvasRenderingContext2D, s: GameState, view: View, dpr: number, palette: Palette, unitFlag: UnitFlag | null, selected: LeaderRef | null = null, now = 0, player?: number) {
  leaderHits.length = 0;
  const L = s.leaders;
  if (!L || s.phase !== "play") return;
  const w = s.t.w;
  const W = ctx.canvas.width / dpr, H = ctx.canvas.height / dpr;
  const sx = (cx: number) => view.ox + cx * view.scale, sy = (cy: number) => view.oy + cy * view.scale;
  const onScreen = (x: number, y: number) => x > -40 && y > -40 && x < W + 40 && y < H + 40;
  const me = player ?? (s.spectator || !s.empires[0]?.isPlayer ? -1 : 0);
  const warCache = new Map<number, boolean>();
  const shown = (id: number) => {
    if (id === me || view.scale >= 1.6) return true;
    if (me < 0) return false;
    let v = warCache.get(id);
    if (v === undefined) { v = isAtWar(s, me, id); warCache.set(id, v); }
    return v;
  };
  const names = view.scale >= 2.2;
  const big = view.scale >= 1.4;
  // Same counter shape as an ordinary division (half-width 4px, 7px when zoomed in), 1.5× bigger.
  const r = (view.scale >= 2 ? 7 : 4) * 1.5;
  const CW = r * 2, CH = r * 1.3; // counter size in screen px
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const drawPath = (path: number[], step: number, x: number, y: number, color: string) => {
    if (step >= path.length) return;
    ctx.save(); ctx.setLineDash([3, 5]); ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.moveTo(x, y);
    const stride = Math.max(1, Math.floor((path.length - step) / 80));
    for (let k = step; k < path.length; k += stride) { const c = path[k]!; ctx.lineTo(sx((c % w) + 0.5), sy(Math.floor(c / w) + 0.5)); }
    const last = path[path.length - 1]!; ctx.lineTo(sx((last % w) + 0.5), sy(Math.floor(last / w) + 0.5));
    ctx.stroke();
    // Destination marker.
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(sx((last % w) + 0.5), sy(Math.floor(last / w) + 0.5), 4, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };

  interface Item { key: string; ref: LeaderRef; empire: number; legion: Legion; m: Marshal | null; path: number[]; step: number; title: string; cell: number; x: number; y: number; sea: boolean }
  const items: Item[] = [];
  const add = (key: string, ref: LeaderRef, empire: number, cell: number, legion: Legion, m: Marshal | null, path: number[], step: number, title: string, ferry?: Ferry) => {
    if (!s.empires[empire]?.alive || cell < 0 || !shown(empire)) return;
    // Glide toward the sim cell exactly like division counters do; boats cross the water steadily.
    const f = ferry ? Math.min(1, Math.max(0, (s.tick - ferry.start) / Math.max(1, ferry.eta - ferry.start))) : 0;
    const cx = (c: number) => (c % w) + 0.5, cy = (c: number) => Math.floor(c / w) + 0.5;
    const tx = ferry ? cx(ferry.from) + (cx(ferry.to) - cx(ferry.from)) * f : cx(cell);
    const ty = ferry ? cy(ferry.from) + (cy(ferry.to) - cy(ferry.from)) * f : cy(cell);
    const p = pos.get(key) ?? { x: tx, y: ty };
    if (!ferry && Math.abs(p.x - tx) + Math.abs(p.y - ty) > 40) { p.x = tx; p.y = ty; }
    p.x += (tx - p.x) * 0.15; p.y += (ty - p.y) * 0.15;
    pos.set(key, p);
    const x = sx(p.x), y = sy(p.y);
    if (empire !== me && !onScreen(x, y)) return;
    items.push({ key, ref, empire, legion, m, path, step, title, cell, x, y, sea: !!ferry });
  };
  L.rulers.forEach((r, id) => { if (r) add(`r${id}`, { kind: "ruler", id }, id, r.cell, r.legion, null, r.path, r.step, `${r.title} ${r.name}`, r.ferry); });
  for (const m of L.marshals) add(`m${m.id}`, { kind: "marshal", id: m.id }, m.empire, m.cell, m.legion, m, m.path, m.step, m.name, m.ferry);

  // Leaders sharing one cell stack like a pile of counters so each stays visible.
  const stack = new Map<number, number>();
  for (const it of items) {
    const k = stack.get(it.cell) ?? 0;
    stack.set(it.cell, k + 1);
    if (k) { it.x += k * 3; it.y -= k * 3; }
  }
  const crowded = (it: Item) => items.some((o) => o !== it && Math.abs(o.x - it.x) < 70 && Math.abs(o.y - it.y) < 34);

  for (const it of items) {
    const { ref, empire, legion, m, x, y } = it;
    const e = s.empires[empire]!;
    const ruler = !m;
    const isSel = !!selected && selected.kind === ref.kind && selected.id === ref.id;
    if (empire === me && (isSel || ruler || view.scale >= 1.2)) drawPath(it.path, it.step, x, y, ruler ? GOLD : `rgb(${e.color.join(",")})`);
    if (empire === me) leaderHits.push({ ref, x, y });
    if (!onScreen(x, y)) continue;
    const x0 = x - CW / 2, y0 = y - CH / 2;
    // Selection ring.
    if (isSel) {
      ctx.save(); ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.lineDashOffset = -now / 60;
      ctx.strokeRect(x0 - 4, y0 - 4, CW + 8, CH + 8); ctx.restore();
    }
    // Recently in combat: pulsing red outline.
    if (s.tick - legion.engaged <= 2 && legion.engaged >= 0) {
      ctx.save(); ctx.strokeStyle = palette.occupied; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 130);
      ctx.strokeRect(x0 - 2.5, y0 - 2.5, CW + 5, CH + 5); ctx.restore();
    }
    // At sea: a boat hull under the counter, like a division's temporary fleet.
    if (it.sea) {
      ctx.fillStyle = palette.label; ctx.beginPath();
      ctx.moveTo(x0 - CW * 0.2, y0 + CH * 0.85); ctx.lineTo(x0 + CW * 1.2, y0 + CH * 0.85); ctx.lineTo(x0 + CW, y0 + CH * 1.35); ctx.lineTo(x0, y0 + CH * 1.35); ctx.closePath(); ctx.fill();
    }
    // Counter: the flag face framed in gold (ruler) or dark steel (marshal).
    const flag = unitFlag ? unitFlag(empire, CW / view.scale, CH / view.scale) : null;
    if (flag) ctx.drawImage(flag, x0, y0, CW, CH);
    else {
      ctx.fillStyle = `rgb(${e.color.join(",")})`; ctx.fillRect(x0, y0, CW, CH);
      // NATO-style infantry cross while the flag loads.
      ctx.strokeStyle = palette.label; ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(x0 + CW * 0.15, y0 + CH * 0.15); ctx.lineTo(x0 + CW * 0.85, y0 + CH * 0.85); ctx.moveTo(x0 + CW * 0.85, y0 + CH * 0.15); ctx.lineTo(x0 + CW * 0.15, y0 + CH * 0.85); ctx.stroke();
    }
    ctx.lineWidth = ruler ? 1.8 : 1.4; ctx.strokeStyle = ruler ? GOLD : palette.label; ctx.strokeRect(x0, y0, CW, CH);
    if (ruler) { ctx.lineWidth = 0.7; ctx.strokeStyle = GOLD_EDGE; ctx.strokeRect(x0 - 1, y0 - 1, CW + 2, CH + 2); }
    // Rank insignia above the counter: a crown for the ruler, stars for a marshal.
    const ins = Math.max(3.5, r * 0.55);
    if (ruler) crownBadge(ctx, x, y0 - ins * 0.9, ins);
    else {
      const stars = "★".repeat(Math.max(1, Math.min(3, m.stars)));
      ctx.font = `700 ${Math.round(ins * 2)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.lineWidth = 2; ctx.strokeStyle = GOLD_EDGE; ctx.strokeText(stars, x, y0 - 0.5);
      ctx.fillStyle = GOLD; ctx.fillText(stars, x, y0 - 0.5);
    }
    // Max Stirner wears his portrait beside the counter.
    if (m?.stirner) portraitBadge(ctx, x0 - r * 0.75, y, r * 0.75, GOLD, palette);
    // Legion strength bar under the counter, like a division's readiness bar.
    const ratio = legionRatio(s, empire, m, legion);
    ctx.fillStyle = palette.halo; ctx.fillRect(x0, y0 + CH + 1, CW, 2);
    ctx.fillStyle = ratio < 0.35 ? palette.occupied : ruler ? GOLD : palette.capital; ctx.fillRect(x0, y0 + CH + 1, CW * ratio, 2);
    let ly = y0 + CH + 4;
    if (big || empire === me) {
      label(ctx, amount(legion.strength), x, ly, palette);
      ly += 11;
    }
    // Names only where they cannot collide with a neighbour, or for the selected unit.
    if ((isSel || !crowded(it)) && (names || isSel || (empire === me && view.scale >= 1.2))) label(ctx, it.title, x, ly, palette, ruler);
  }
  // Max Stirner between masters: his portrait wanders the map on its own, open to hire.
  const nomad = L.stirner?.nomad;
  if (nomad && nomad.cell >= 0) {
    const f = nomad.ferry ? Math.min(1, Math.max(0, (s.tick - nomad.ferry.start) / Math.max(1, nomad.ferry.eta - nomad.ferry.start))) : 0;
    const cx = (c: number) => (c % w) + 0.5, cy = (c: number) => Math.floor(c / w) + 0.5;
    const tx = nomad.ferry ? cx(nomad.ferry.from) + (cx(nomad.ferry.to) - cx(nomad.ferry.from)) * f : cx(nomad.cell);
    const ty = nomad.ferry ? cy(nomad.ferry.from) + (cy(nomad.ferry.to) - cy(nomad.ferry.from)) * f : cy(nomad.cell);
    const p = pos.get("nomad") ?? { x: tx, y: ty };
    if (!nomad.ferry && Math.abs(p.x - tx) + Math.abs(p.y - ty) > 40) { p.x = tx; p.y = ty; }
    p.x += (tx - p.x) * 0.15; p.y += (ty - p.y) * 0.15;
    pos.set("nomad", p);
    const x = sx(p.x), y = sy(p.y);
    const onMine = me >= 0 && s.owner[nomad.cell] === me;
    if (onScreen(x, y) && (onMine || view.scale >= 1.2 || L.stirner?.pending)) {
      const rad = r * 1.05;
      ctx.save(); ctx.setLineDash([3, 2]); ctx.lineDashOffset = -now / 80;
      ctx.beginPath(); ctx.arc(x, y, rad + 3, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = palette.label; ctx.stroke();
      ctx.restore();
      portraitBadge(ctx, x, y, rad, GOLD, palette);
      const stars = "★".repeat(Math.max(1, Math.min(3, nomad.stars)));
      const ins = Math.max(3.5, r * 0.55);
      ctx.font = `700 ${Math.round(ins * 2)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.lineWidth = 2; ctx.strokeStyle = GOLD_EDGE; ctx.strokeText(stars, x, y - rad - 3);
      ctx.fillStyle = GOLD; ctx.fillText(stars, x, y - rad - 3);
      if (names || onMine) label(ctx, `${nomad.name} · for hire`, x, y + rad + 4, palette, true);
    }
  }
  const live = new Set<string>(L.marshals.map((m) => `m${m.id}`));
  if (nomad) live.add("nomad");
  L.rulers.forEach((r, id) => { if (r) live.add(`r${id}`); });
  for (const key of pos.keys()) if (!live.has(key)) pos.delete(key);
  ctx.restore();
}
