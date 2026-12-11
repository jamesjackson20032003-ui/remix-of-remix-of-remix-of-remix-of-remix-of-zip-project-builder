// Full-grid scans that only read the ownership grid: city supply regions and
// country label geometry. No imports and no GameState, so the same code runs on
// the main thread (fallback, tests) and in the background worker (simWorker.ts).

export interface LabelTarget {
  id: number;
  name: string;
  x: number;
  y: number;
  angle: number;
  size: number;
}

export interface SupplyResult {
  /** 1 where an owned cell is connected to its owner's main region or a held town. */
  supplied: Uint8Array;
  /** Per empire slot: 1 when its capital sits outside the occupier's main region. */
  cityEncircled: Uint8Array;
}

// Scratch buffers reused between calls: fresh full-grid arrays every pass meant tens
// of megabytes of garbage and visible GC pauses on 4x maps.
let scratchQ = new Int32Array(0);
let scratchMark = new Int32Array(0);
let markN = 0;
let scratchRegions = new Int32Array(0);
function scratch(n: number) {
  if (scratchQ.length !== n) { scratchQ = new Int32Array(n); scratchMark = new Int32Array(n); markN = 0; }
  if (markN > 2_000_000_000) { scratchMark.fill(0); markN = 0; }
  return { q: scratchQ, mark: scratchMark };
}

/** Largest 4-connected same-owner region per country (rivers without fords split
 * regions), capitals cut off from their occupier's base, and supplied cells. */
export function supplyFromGrid(
  owner: Int16Array, w: number, h: number, river: Uint8Array, ford: Uint8Array,
  townCells: ArrayLike<number>, townOwners: ArrayLike<number>, capitals: ArrayLike<number>,
  supplied: Uint8Array = new Uint8Array(w * h),
): SupplyResult {
  const n = w * h;
  const { q: queue } = scratch(n);
  if (scratchRegions.length !== n) scratchRegions = new Int32Array(n);
  const regions = scratchRegions.fill(-1);
  const largestRegion = new Map<number, number>();
  const largestSize = new Map<number, number>();
  let region = 0;
  for (let c = 0; c < n; c++) {
    const id = owner[c];
    if (id < 0 || regions[c] >= 0) continue;
    let head = 0, tail = 1;
    queue[0] = c; regions[c] = region;
    while (head < tail) {
      const cell = queue[head++], x = cell % w;
      for (let k = 0; k < 4; k++) {
        const next = k === 0 ? (x > 0 ? cell - 1 : -1) : k === 1 ? (x < w - 1 ? cell + 1 : -1) : k === 2 ? cell - w : (cell + w < n ? cell + w : -1);
        if (next < 0 || owner[next] !== id || regions[next] >= 0 || (river[next] && !ford[next])) continue;
        regions[next] = region; queue[tail++] = next;
      }
    }
    const size = largestSize.get(id);
    if (size === undefined || tail > size) { largestSize.set(id, tail); largestRegion.set(id, region); }
    region++;
  }
  // Founded towns keep their own region supplied.
  const townRegions = new Set<number>();
  for (let i = 0; i < townCells.length; i++) if (owner[townCells[i]] === townOwners[i]) townRegions.add(regions[townCells[i]]);
  const cityEncircled = new Uint8Array(capitals.length);
  for (let id = 0; id < capitals.length; id++) {
    const c = capitals[id];
    if (c < 0) continue;
    const base = largestRegion.get(owner[c]);
    if (base !== undefined && regions[c] !== base) cityEncircled[id] = 1;
  }
  for (let c = 0; c < n; c++) {
    const id = owner[c];
    if (id < 0) { supplied[c] = 0; continue; }
    const r = regions[c];
    supplied[c] = largestRegion.get(id) === r || townRegions.has(r) ? 1 : 0;
  }
  return { supplied, cityEncircled };
}

/** Name placement for each country's largest region, curved along its upright principal axis. */
export function labelsFromGrid(owner: Int16Array, w: number, h: number, names: readonly string[]): LabelTarget[] {
  const n = w * h;
  const { q, mark: stamp } = scratch(n);
  const st = ++markN;
  const best = new Map<number, { start: number; count: number }>();
  for (let c = 0; c < n; c++) {
    const o = owner[c];
    if (o < 0 || stamp[c] === st) continue;
    let head = 0, tail = 0;
    q[tail++] = c;
    stamp[c] = st;
    while (head < tail) {
      const x = q[head++], cx = x % w;
      if (cx > 0 && owner[x - 1] === o && stamp[x - 1] !== st) { stamp[x - 1] = st; q[tail++] = x - 1; }
      if (cx < w - 1 && owner[x + 1] === o && stamp[x + 1] !== st) { stamp[x + 1] = st; q[tail++] = x + 1; }
      if (x >= w && owner[x - w] === o && stamp[x - w] !== st) { stamp[x - w] = st; q[tail++] = x - w; }
      if (x + w < n && owner[x + w] === o && stamp[x + w] !== st) { stamp[x + w] = st; q[tail++] = x + w; }
    }
    const b = best.get(o);
    if (!b || tail > b.count) best.set(o, { start: c, count: tail });
  }
  const out: LabelTarget[] = [];
  for (const [o, b] of best) {
    const st2 = ++markN;
    let head = 0, tail = 0;
    q[tail++] = b.start;
    stamp[b.start] = st2;
    let sx = 0, sy = 0;
    while (head < tail) {
      const x = q[head++], cx = x % w;
      sx += cx + 0.5;
      sy += ((x / w) | 0) + 0.5;
      if (cx > 0 && owner[x - 1] === o && stamp[x - 1] !== st2) { stamp[x - 1] = st2; q[tail++] = x - 1; }
      if (cx < w - 1 && owner[x + 1] === o && stamp[x + 1] !== st2) { stamp[x + 1] = st2; q[tail++] = x + 1; }
      if (x >= w && owner[x - w] === o && stamp[x - w] !== st2) { stamp[x - w] = st2; q[tail++] = x - w; }
      if (x + w < n && owner[x + w] === o && stamp[x + w] !== st2) { stamp[x + w] = st2; q[tail++] = x + w; }
    }
    const mx = sx / tail, my = sy / tail;
    let sxx = 0, syy = 0, sxy = 0;
    for (let k = 0; k < tail; k++) {
      const dx = (q[k] % w) + 0.5 - mx, dy = ((q[k] / w) | 0) + 0.5 - my;
      sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
    }
    let ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    let pmin = Infinity, pmax = -Infinity, qmin = Infinity, qmax = -Infinity;
    for (let k = 0; k < tail; k++) {
      const dx = (q[k] % w) + 0.5 - mx, dy = ((q[k] / w) | 0) + 0.5 - my;
      const p = dx * ux + dy * uy, r = -dx * uy + dy * ux;
      if (p < pmin) pmin = p;
      if (p > pmax) pmax = p;
      if (r < qmin) qmin = r;
      if (r > qmax) qmax = r;
    }
    const major = pmax - pmin + 1, minor = qmax - qmin + 1;
    const name = (names[o] ?? "").toUpperCase();
    const pc = (pmin + pmax) / 2, qc = (qmin + qmax) / 2;
    const fill = Math.min(1, tail / (major * minor));
    const size = Math.min((major * 0.8) / (name.length * 0.68), minor * 0.5 * Math.sqrt(fill) + 1);
    out.push({
      id: o, name,
      x: mx + ux * pc * 0.5 - uy * qc * 0.5,
      y: my + uy * pc * 0.5 + ux * qc * 0.5,
      // Follow the surviving country's longest axis; the angle stays in the upright
      // range so names curve with the territory but never flip upside down.
      angle: ang,
      size,
    });
  }
  return out;
}
