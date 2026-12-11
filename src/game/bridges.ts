// Land-bridge generation: thin, slightly curved chords across short stretches of water.
// Pure and deterministic per seed; no DOM.
import { CONFIG } from "./config";
import type { BridgeChord } from "./terrain";
import { projectionParameters, type MapBounds } from "./projection";

const LAND = 1;

function rand(a: number, b: number) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export interface BridgeOptions {
  maxGap?: number;
  perPair?: number;
  perLandmass?: number;
  seed?: number;
  allowCrossing?: (a: number, b: number) => boolean;
}

/** Bound crossings in real distance, not zoom-dependent raster pixels. */
export function geographicBridgeOptions(w: number, h: number, bounds: MapBounds): BridgeOptions {
  const { scale, center, ty } = projectionParameters(w, h, bounds);
  const earthKm = 6371;
  const latitude = Math.max(Math.abs(bounds.north), Math.abs(bounds.south)) * Math.PI / 180;
  const maxGap = Math.min(w + h, Math.ceil(CONFIG.bridgeMaxKm / earthKm * scale / Math.cos(latitude) * Math.SQRT2) + 4);
  const location = (cell: number) => [((cell % w) + 0.5 - w / 2) / scale + center * Math.PI / 180,
    2 * Math.atan(Math.exp((ty - (Math.floor(cell / w) + 0.5)) / scale)) - Math.PI / 2];
  return { maxGap, allowCrossing: (a, b) => {
    const [lonA, latA] = location(a), [lonB, latB] = location(b);
    const hav = Math.sin((latB - latA) / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin((lonB - lonA) / 2) ** 2;
    return 2 * earthKm * Math.asin(Math.sqrt(Math.min(1, hav))) <= CONFIG.bridgeMaxKm;
  } };
}

/** Rasterize a 4-connected quadratic Bezier between two cells (endpoints included). */
export function chordCells(w: number, a: number, b: number, bow: number, h = Infinity): number[] {
  const ax = a % w, ay = (a / w) | 0, bx = b % w, by = (b / w) | 0;
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
  const cx = (ax + bx) / 2 - (dy / len) * bow * len, cy = (ay + by) / 2 + (dx / len) * bow * len;
  const out: number[] = [a];
  let px = ax, py = ay;
  const steps = Math.max(2, Math.ceil(len * 4));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const x = Math.max(0, Math.min(w - 1, Math.round(u * u * ax + 2 * u * t * cx + t * t * bx)));
    const y = Math.max(0, Math.min(h - 1, Math.round(u * u * ay + 2 * u * t * cy + t * t * by)));
    if (x === px && y === py) continue;
    if (x !== px && y !== py) out.push(py * w + x); // keep it 4-connected
    out.push(y * w + x);
    px = x; py = y;
  }
  if (out[out.length - 1] !== b) out.push(b);
  return out;
}

export interface BridgeCarveOptions extends BridgeOptions { width?: number; extra?: number }

/** 8-neighbour A* over water only, from land cell a to land cell b. */
function waterPath(w: number, h: number, terrain: Uint8Array, a: number, b: number, limit: number): number[] | null {
  const bx = b % w, by = (b / w) | 0;
  const g = new Map<number, number>(), prev = new Map<number, number>();
  const heap: [number, number][] = [];
  const push = (f: number, c: number) => {
    heap.push([f, c]);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) { heap[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top;
  };
  const hcost = (c: number) => { const dx = Math.abs(c % w - bx), dy = Math.abs(((c / w) | 0) - by); return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy); };
  g.set(a, 0); push(hcost(a), a);
  let expanded = 0;
  while (heap.length && expanded++ < 400000) {
    const [, c] = pop();
    if (c === b) {
      const out = [b]; let k = b;
      while (k !== a) { k = prev.get(k)!; out.push(k); }
      return out.reverse();
    }
    const gc = g.get(c)!;
    if (gc > limit * 1.6) continue;
    const x = c % w, y = (c / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const m = ny * w + nx;
      if (m !== b && terrain[m] === LAND) continue;
      if (dx && dy && terrain[y * w + nx] === LAND && terrain[ny * w + x] === LAND) continue; // no squeezing between land corners
      const ng = gc + (dx && dy ? Math.SQRT2 : 1);
      if (ng < (g.get(m) ?? Infinity)) { g.set(m, ng); prev.set(m, c); push(ng + hcost(m), m); }
    }
  }
  return null;
}

/** Chaikin corner cutting for a gentle curve. */
function chaikin(pts: [number, number][], rounds = 2): [number, number][] {
  for (let r = 0; r < rounds && pts.length > 2; r++) {
    const out: [number, number][] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

/** Rasterize a polyline into a 4-connected cell chain. */
function rasterize(w: number, h: number, pts: [number, number][]): number[] {
  const out: number[] = [];
  let px = -1, py = -1;
  const add = (x: number, y: number) => {
    x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y));
    if (x === px && y === py) return;
    if (px >= 0 && x !== px && y !== py) out.push(py * w + x);
    out.push(y * w + x); px = x; py = y;
  };
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3));
    for (let k = 0; k <= steps; k++) add(Math.round(x0 + (x1 - x0) * k / steps), Math.round(y0 + (y1 - y0) * k / steps));
  }
  return out;
}

/**
 * Connect every landmass with the fewest bridges: shortest crossing per landmass pair
 * (multi-source water BFS), then Kruskal's minimum spanning tree over crossings within maxGap.
 */
export function carveBridges(w: number, h: number, terrain: Uint8Array, landId: Int32Array, opts: BridgeCarveOptions = {}) {
  const n = w * h;
  const maxGap = opts.maxGap ?? CONFIG.bridgeMaxGap;
  const width = opts.width ?? CONFIG.bridgeWidth;
  const extra = opts.extra ?? CONFIG.extraBridges;
  const bridge = new Uint8Array(n);
  const chords: BridgeChord[] = [];
  if (maxGap <= 0) return { bridge, chords };
  const dist = new Int32Array(n).fill(-1), lab = new Int32Array(n).fill(-1), src = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (terrain[i] === LAND) { dist[i] = 0; lab[i] = landId[i]; src[i] = i; q[tail++] = i; }
  const reach = Math.ceil(maxGap / 2) + 1;
  while (head < tail) {
    const c = q[head++];
    if (dist[c] >= reach) continue;
    const x = c % w;
    for (const m of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < n ? c + w : -1]) {
      if (m < 0 || dist[m] >= 0 || terrain[m] === LAND) continue;
      dist[m] = dist[c] + 1; lab[m] = lab[c]; src[m] = src[c]; q[tail++] = m;
    }
  }
  // Shortest candidate crossing per landmass pair.
  const best = new Map<string, { len: number; a: number; b: number; la: number; lb: number }>();
  for (let c = 0; c < n; c++) {
    if (lab[c] < 0) continue;
    const x = c % w;
    for (const m of [x < w - 1 ? c + 1 : -1, c + w < n ? c + w : -1]) {
      if (m < 0 || lab[m] < 0 || lab[m] === lab[c]) continue;
      const len = Math.max(0, dist[c] + dist[m] - 1); // water cells crossed
      if (len > maxGap || len < 1) continue;
      const [la, lb, a, b] = lab[c] < lab[m] ? [lab[c], lab[m], src[c], src[m]] : [lab[m], lab[c], src[m], src[c]];
      const key = `${la},${lb}`, prev = best.get(key);
      if (prev && (prev.len < len || (prev.len === len && prev.a <= a))) continue;
      if (opts.allowCrossing && !opts.allowCrossing(a, b)) continue;
      best.set(key, { len, a, b, la, lb });
    }
  }
  const edges = [...best.values()].sort((p, r) => p.len - r.len || p.la - r.la || p.lb - r.lb);
  const parent = new Map<number, number>();
  const find = (x: number): number => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  const tree: typeof edges = [], rest: typeof edges = [];
  for (const e of edges) {
    const ra = find(e.la), rb = find(e.lb);
    if (ra === rb) { rest.push(e); continue; }
    parent.set(ra, rb); tree.push(e);
  }
  for (const e of [...tree, ...rest.slice(0, extra)]) {
    const path = waterPath(w, h, terrain, e.a, e.b, maxGap + 2);
    if (!path) continue;
    const pts = path.map((c) => [c % w, (c / w) | 0] as [number, number]);
    let line = rasterize(w, h, chaikin(pts));
    const inner = (cells: number[]) => cells.filter((c) => terrain[c] !== LAND);
    // Smoothing must never cut across land; fall back to the raw water path.
    const touchesForeignLand = (cells: number[]) => cells.some((c) => terrain[c] === LAND && landId[c] !== e.la && landId[c] !== e.lb);
    if (touchesForeignLand(line)) line = rasterize(w, h, pts);
    if (touchesForeignLand(line)) continue;
    const core = inner(line);
    if (!core.length) continue;
    const cells = new Set(core);
    // Thicken perpendicular to the local direction of travel.
    if (width > 1) for (let i = 0; i < core.length; i++) {
      const c = core[i], next = core[Math.min(core.length - 1, i + 1)], prev = core[Math.max(0, i - 1)];
      const horizontal = Math.abs(next - prev) < w;
      const x = c % w;
      const sides = horizontal ? [c + w < n ? c + w : -1, c >= w ? c - w : -1] : [x < w - 1 ? c + 1 : -1, x > 0 ? c - 1 : -1];
      const side = sides.find((m) => m >= 0 && terrain[m] !== LAND);
      if (side !== undefined) cells.add(side);
    }
    const list = [...cells].filter((c) => !bridge[c]);
    for (const c of list) bridge[c] = 1;
    chords.push({ id: chords.length, cells: list, landA: e.la, landB: e.lb, length: core.length });
  }
  return { bridge, chords };
}
