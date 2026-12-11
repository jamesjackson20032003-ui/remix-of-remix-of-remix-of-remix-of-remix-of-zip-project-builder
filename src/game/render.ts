import { drawAirWar } from "./airShow";
import { airportsOf } from "./air";
// Renderers: map (water gradient, land, rivers, territories) and labels.
import { calibrateBiomes, drawBiomes, drawPopulation } from "./populationOverlay";
import { formatTroops } from "./demographics";
import { LAKE, LAND, type Terrain } from "./terrain";
import { CONFIG } from "./config";
import { biomeColor, elevation, packPixel } from "./topography";
import { effectVisible, type CellRect } from "./viewport";
import { factionColor, factionLeaderMap } from "./factions";
import { canTransit, type GameState, type LabelTarget } from "./state";
import { FULL_DISPLAY, type DisplaySettings, type MapLayers } from "./displaySettings";
import { flightProgress, missileReach } from "./missiles";
import { flagBounds, FULL } from "./flagTrim";
import { drawTokenConvoys, drawTokenDepots, drawTokenFronts, drawTokenSupply } from "./tokenOverlay";
import { drawLeaders, leaderHits } from "./leaderOverlay";
import type { LeaderRef } from "./leaders";
import { combatReadiness, UnitMotion } from "./unitMotion";
import { drawTacticalCounter } from "./tacticalCounter";
import { directWikimediaUrl } from "./wikimedia";

export type Theme = "dark" | "light";
export type MapStyle = "national" | "political1939";
type RGB = [number, number, number];

export interface Palette {
  bands: RGB[]; // coast -> deep
  lake: RGB;
  river: RGB;
  bridge: string;
  bridgeEdge: string;
  landA: RGB;
  landB: RGB;
  label: string;
  halo: string;
  capital: string;
  occupied: string;
}

export const PALETTES: Record<Theme, Palette> = {
  light: {
    bands: [
      [112, 196, 246],
      [86, 170, 236],
      [70, 146, 226],
      [60, 128, 214],
      [52, 112, 198],
      [44, 96, 180],
    ],
    lake: [112, 196, 246],
    river: [120, 200, 248],
    bridge: "rgb(238,210,156)",
    bridgeEdge: "rgba(73,53,31,0.9)",
    landA: [102, 171, 91],
    landB: [69, 139, 76],
    label: "rgba(20,24,36,0.82)",
    halo: "rgba(255,255,255,0.55)",
    capital: "#f5cc4d",
    occupied: "#db665c",
  },
  dark: {
    bands: [
      [52, 120, 170],
      [36, 92, 146],
      [28, 72, 124],
      [22, 56, 102],
      [17, 42, 82],
      [12, 30, 62],
    ],
    lake: [52, 120, 170],
    river: [76, 150, 200],
    bridge: "rgb(222,188,126)",
    bridgeEdge: "rgba(18,20,24,0.92)",
    landA: [62, 126, 75],
    landB: [39, 98, 64],
    label: "rgba(248,244,236,0.9)",
    halo: "rgba(0,0,0,0.55)",
    capital: "#f5cc4d",
    occupied: "#db665c",
  },
};

const EUROPE_WATER: RGB[] = [[137, 224, 231], [80, 174, 207], [45, 125, 176], [25, 76, 127], [12, 30, 62]];
const EUROPE_BAND_EDGES = [1, 3, 7, 14];

/** Deterministic hash noise in [0,1) — stable across renders, no Math.random. */
function h2(x: number, y: number, s: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Bilinear value noise: smooth blotches of a given cell size. */
function vnoise(x: number, y: number, cell: number, s: number): number {
  const gx = x / cell, gy = y / cell;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = smooth(gx - x0), fy = smooth(gy - y0);
  const a = h2(x0, y0, s), b = h2(x0 + 1, y0, s), c = h2(x0, y0 + 1, s), d2 = h2(x0 + 1, y0 + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d2) * fx * fy;
}

const shadeCache = new WeakMap<Terrain, Float32Array>();
// Population mode reuses the same river raster instead of rebuilding it every animation frame.
const populationRiverCache = new WeakMap<Terrain, Uint8Array>();
/** Per-cell hillshade multiplier (1 = flat) from mountain heights, lit from the north-west. Cached per terrain. */
export function hillshade(t: Terrain): Float32Array {
  const hit = shadeCache.get(t);
  if (hit) return hit;
  const { w, h } = t, n = w * h, out = new Float32Array(n).fill(1);
  const m = elevation(t);
  if (m) {
    // Smooth the jagged raster once so slopes read as ridges, not noise.
    const hgt = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        sum += m[yy * w + xx] * 255; cnt++;
      }
      hgt[y * w + x] = sum / cnt;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (t.terrain[i] !== LAND || (!hgt[i] && !m[i])) continue;
      const gx = hgt[i - 1] - hgt[i + 1], gy = hgt[i - w] - hgt[i + w];
      const light = (gx + gy) / 255; // positive on slopes facing the north-west sun
      out[i] = Math.max(0.8, Math.min(1.22, 1 + light * 0.9 + (hgt[i] / 255) * 0.05));
    }
  }
  shadeCache.set(t, out);
  return out;
}

export function buildBase(t: Terrain, theme: Theme): Uint8ClampedArray {
  const heights = elevation(t), shades = hillshade(t);
  const out = new Uint8ClampedArray(t.w * t.h * 4);
  const pixels = new Uint32Array(out.buffer);
  for (let i = 0; i < t.w * t.h; i++) {
    let c: RGB;
    const ter = t.terrain[i];
    if (ter === LAKE) c = EUROPE_WATER[1];
    else if (ter === LAND && !t.bridge?.[i]) {
      // Biome ground colour (latitude + moisture), lifted to rock and snow on high ground.
      const dim = theme === "dark" ? 0.78 : 1;
      c = biomeColor(t, i, heights[i]).map((v) => v * shades[i] * dim) as RGB;
      if (t.shore[i]) c = c.map((v, j) => v * 0.3 + [227, 215, 169][j] * 0.7) as RGB;
    } else {
      // Organic sea: instead of flat solid bands, depth blends toward the next
      // band inside noisy patches (two octaves) with fine per-pixel jitter —
      // reads like real shaded relief water, still deterministic per pixel.
      const d = t.waterDist[i];
      const edges = EUROPE_BAND_EDGES;
      const cols = EUROPE_WATER;
      let b = 0;
      while (b < edges.length && d > edges[b]) b++;
      if (b >= cols.length) b = cols.length - 1;
      const nxt = Math.min(b + 1, cols.length - 1);
      const x = i % t.w, y = (i / t.w) | 0;
      const mottle = vnoise(x, y, 9, 7) * 0.65 + vnoise(x, y, 3, 13) * 0.35;
      const lo = b === 0 ? 0 : edges[b - 1];
      const hi = edges[b] ?? lo + 18;
      const mix = smooth(Math.min(1, Math.max(0, (d - lo + (mottle - 0.5) * 0.5) / (hi - lo))));
      const jit = (h2(x, y, 29) - 0.5) * 3;
      const base = cols[b], deep = cols[nxt];
      c = [
        base[0] + (deep[0] - base[0]) * mix + jit,
        base[1] + (deep[1] - base[1]) * mix + jit,
        base[2] + (deep[2] - base[2]) * mix + jit,
      ];
    }
    pixels[i] = packPixel(c[0], c[1], c[2]);
  }
  return out;
}

/** Impassable river cells; fords remain visible as crossing points. Real-map rivers are painted the same way (visual only). */
export function riverPaint(t: Terrain): Uint8Array {
  const m = new Uint8Array(t.w * t.h);
  for (let i = 0; i < t.w * t.h; i++) {
    if (!t.river[i] || t.ford[i]) continue;
    m[i] = 1;
  }
  const put = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= t.w || y >= t.h) return;
    const i = y * t.w + x;
    if (t.terrain[i] === LAND && !t.bridge?.[i]) m[i] = 1;
  };
  for (const r of t.mapLines?.rivers ?? []) {
    // Gentle seeded meander between waypoints so rivers wind like the Atlantic's.
    const pts: [number, number][] = [];
    for (let k = 0; k < r.pts.length - 1; k++) {
      const [ax, ay] = r.pts[k], [bx, by] = r.pts[k + 1];
      const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.round(len / 3));
      const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
      for (let s = 0; s < steps; s++) {
        const f = s / steps, off = Math.sin(f * Math.PI) * (h2(k, s, 41) - 0.5) * Math.min(4, len * 0.12);
        pts.push([ax + (bx - ax) * f + nx * off, ay + (by - ay) * f + ny * off]);
      }
    }
    pts.push(r.pts[r.pts.length - 1]);
    for (let k = 0; k < pts.length - 1; k++)
      stepCells(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], (x, y) => { put(x, y); if (r.major) { put(x + 1, y); put(x, y + 1); } });
  }
  return m;
}

export function compose(
  s: GameState,
  base: Uint8ClampedArray,
  rivers: Uint8Array,
  img: ImageData,
  theme: Theme,
  mapStyle: MapStyle = "national",
  dirty?: Set<number>,
  layers: MapLayers = FULL_DISPLAY, // which map-texture layers to paint (borders, ground tint, relief, coast, unrest)
  region?: CellRect, // repaint only this rectangle of cells (off-screen culling); ignored when `dirty` is given
) {
  const { t, owner, empires } = s;
  const d = img.data;
  const p = PALETTES[theme];
  const w = t.w;
  const pixels = new Uint32Array(d.buffer, d.byteOffset, d.length / 4);
  const basePixels = new Uint32Array(base.buffer, base.byteOffset, base.length / 4);
  const shades = hillshade(t), heights = elevation(t);
  const cs = s.cultures;
  const csOn = s.culturesOn;
  // Partial passes (dirty cells or a culled region) reset each land cell from the base layer;
  // a full pass copies the whole base once up front.
  const reset = Boolean(dirty || region);
  if (!reset) d.set(base);
  const archival = mapStyle === "political1939" && Boolean(t.initialOwner);
  // "Alliances as one state": members share the leader's colour and internal frontiers dissolve.
  const uLead = layers.unifiedAlliances ? factionLeaderMap(s) : null, uOne = layers.allianceOneColour !== false;
  const uCols = new Map<number, RGB>();
  const uCol = (o: number): RGB => { let c = uCols.get(o); if (!c) { c = factionColor(s, o) ?? empires[o]?.color ?? ([128, 128, 128] as RGB); uCols.set(o, c); } return c; };
  const paint = (i: number) => {
    if (t.terrain[i] !== LAND) return;
    const o = owner[i];
    const j = i * 4;
    if (reset) pixels[i] = basePixels[i];
    if (t.bridge?.[i]) {
      // Bridges: a strip of territory drawn translucently over the water.
      const full = s.showBridges === "full";
      let col: RGB | null = null, a = 0;
      if (o >= 0) {
        const x = i % w;
        const edge = (x > 0 && owner[i - 1] !== o && t.bridge[i - 1]) || (x < w - 1 && owner[i + 1] !== o && t.bridge[i + 1]) ||
          (i >= w && owner[i - w] !== o && t.bridge[i - w]) || (i + w < owner.length && owner[i + w] !== o && t.bridge[i + w]);
        const c = empires[o].color;
        col = edge ? [c[0] * 0.55, c[1] * 0.55, c[2] * 0.55] : c;
        a = full ? 0.7 : 0.4;
      } else if (s.showBridges !== "off") {
        col = [238, 228, 205];
        a = full ? 0.35 : 0.15;
      }
      if (col) { d[j] = d[j] * (1 - a) + col[0] * a; d[j + 1] = d[j + 1] * (1 - a) + col[1] * a; d[j + 2] = d[j + 2] * (1 - a) + col[2] * a; }
      return;
    }
    if (o >= 0) {
      const col = uLead && uOne ? uCol(o) : empires[o].color;
      const x = i % w;
      let border = layers.borders && (
        (x > 0 && owner[i - 1] !== o) ||
        (x < w - 1 && owner[i + 1] !== o) ||
        (i >= w && owner[i - w] !== o) ||
        (i + w < owner.length && owner[i + w] !== o));
      // Overlord/puppet frontiers draw as a grey line; frontiers between allies draw white.
      let merged = false;
      if (border && (s.overlord?.size || s.allies.size || uLead)) {
        const bloc = (q: number) => q < 0 ? -2 - q : uLead ? (uLead[q] ?? q) : s.overlord?.get(q) ?? q, mine = bloc(o);
        const ns = [x > 0 ? owner[i - 1] : o, x < w - 1 ? owner[i + 1] : o, i >= w ? owner[i - w] : o, i + w < owner.length ? owner[i + w] : o];
        if (ns.every((q) => q === o || bloc(q) === mine)) { if (uLead) merged = true; else { d[j] = 125; d[j + 1] = 125; d[j + 2] = 125; return; } }
        // Frontiers between allies draw as ordinary borders (white ally line removed).
      }
      if (merged) border = false;
      // Borders are a slightly darker shade of the owning country's own color,
      // so every frontier reads as the same hue deepened rather than a fixed
      // dark line — light countries get light borders, dark get darker.
      const k = border ? (t.initialOwner ? 0.8 : 0.7) : 1;
      if (archival) {
        const paper: RGB = [213, 199, 163];
        if (border) {
          // Border pixels keep the country hue, just darkened.
          d[j] = col[0] * 0.66;
          d[j + 1] = col[1] * 0.66;
          d[j + 2] = col[2] * 0.66;
        } else {
          const ink = 0.34;
          d[j] = (paper[0] * (1 - ink) + col[0] * ink) * k;
          d[j + 1] = (paper[1] * (1 - ink) + col[1] * ink) * k;
          d[j + 2] = (paper[2] * (1 - ink) + col[2] * ink) * k;
        }
      } else {
        // National colour washed over the biome ground so deserts, forests and tundra read through.
        const tint = !layers.terrainTint || border ? 0 : 0.42;
        pixels[i] = packPixel((col[0] * (1 - tint) + base[j] * tint) * k, (col[1] * (1 - tint) + base[j + 1] * tint) * k, (col[2] * (1 - tint) + base[j + 2] * tint) * k);
      }
      // Restless minorities glow red as unrest builds toward revolt.
      if (cs && csOn && layers.unrest) {
        const u = cs.unrest[i];
        if (u > 4) {
          const a = Math.min(0.55, (u / CONFIG.cultureRevoltAt) * 0.55);
          d[j] = d[j] * (1 - a) + 226 * a;
          d[j + 1] = d[j + 1] * (1 - a) + 70 * a;
          d[j + 2] = d[j + 2] * (1 - a) + 56 * a;
        }
      }
    }
    // Mountains: embossed relief that keeps the country colour readable.
    if (o >= 0 && layers.relief && heights[i] > 0) {
      const sh = shades[i];
      if (sh !== 1) {
        d[j] = Math.min(255, d[j] * sh);
        d[j + 1] = Math.min(255, d[j + 1] * sh);
        d[j + 2] = Math.min(255, d[j + 2] * sh);
      }
    }
    if (s.debug && o >= 0 && s.supplied[i] && ((i % w) + ((i / w) | 0)) % 2 === 0) {
      d[j + 1] = Math.min(255, d[j + 1] + 40);
    }
    if (rivers[i] || t.ford[i]) {
      const mix = rivers[i] ? 0.75 : 0.35;
      d[j] = d[j] * (1 - mix) + p.river[0] * mix;
      d[j + 1] = d[j + 1] * (1 - mix) + p.river[1] * mix;
      d[j + 2] = d[j + 2] * (1 - mix) + p.river[2] * mix;
    } else if (layers.shores && t.shore[i] && !t.bridge?.[i]) {
      d[j] = d[j] * 0.5 + 227 * 0.5;
      d[j + 1] = d[j + 1] * 0.5 + 215 * 0.5;
      d[j + 2] = d[j + 2] * 0.5 + 169 * 0.5;
    }
  };
  // Plain indexed loops: a generator here cost millions of calls per full pass on 4x maps.
  if (dirty) for (const i of dirty) paint(i);
  else if (region) {
    for (let y = region.y0; y < region.y1; y++) {
      const row = y * w;
      for (let x = region.x0; x < region.x1; x++) paint(row + x);
    }
  } else for (let i = 0, n = t.w * t.h; i < n; i++) paint(i);
}

export interface View {
  scale: number;
  ox: number;
  oy: number;
}

export interface LiveLabel extends LabelTarget {
  alpha: number;
  tx: number;
  ty: number;
  tAngle: number;
  tSize: number;
}

export function stepLabels(live: Map<number, LiveLabel>, targets: LabelTarget[] | null) {
  if (targets) {
    const seen = new Set<number>();
    for (const tg of targets) {
      seen.add(tg.id);
      const l = live.get(tg.id);
      if (!l)
        live.set(tg.id, { ...tg, alpha: 0, tx: tg.x, ty: tg.y, tAngle: tg.angle, tSize: tg.size });
      else {
        l.tx = tg.x;
        l.ty = tg.y;
        l.tAngle = tg.angle;
        l.tSize = tg.size;
        l.name = tg.name;
      }
    }
    for (const [id, l] of live) if (!seen.has(id)) l.tSize = 0;
  }
  for (const [id, l] of live) {
    const k = 0.25;
    l.x += (l.tx - l.x) * k;
    l.y += (l.ty - l.y) * k;
    l.size += (l.tSize - l.size) * k;
    let da = l.tAngle - l.angle;
    while (da > Math.PI / 2) da -= Math.PI;
    while (da < -Math.PI / 2) da += Math.PI;
    l.angle += da * k;
    l.alpha += ((l.tSize > 0 ? 1 : 0) - l.alpha) * 0.2;
    if (l.tSize === 0 && l.size < 0.05) live.delete(id);
  }
}

const glyphCache = new Map<string, { chars: string[]; widths: number[] }>();
/** Upper-cased glyphs and their widths, reused while a label's name and font size stay the same. */
function glyphs(ctx: CanvasRenderingContext2D, name: string, font: string) {
  const key = font + "|" + name + "|" + (typeof document !== "undefined" && document.fonts?.check(font));
  let g = glyphCache.get(key);
  if (!g) {
    if (glyphCache.size > 2000) glyphCache.clear();
    const chars = [...name.toUpperCase()];
    g = { chars, widths: chars.map((char) => ctx.measureText(char).width) };
    glyphCache.set(key, g);
  }
  return g;
}

const flagImages = new Map<string, HTMLImageElement>();
const failedFlags = new Set<string>();
/** WebGL cannot upload a canvas tainted by a non-CORS image. Keep plain flat-map flags separate,
 * and replace Commons' redirecting URLs with their direct CORS-enabled upload addresses. */
function flagImage(srcs: string | string[], onLoad?: () => void, forTexture = false): HTMLImageElement | null {
  const candidates = (Array.isArray(srcs) ? srcs : [srcs]).map((s) => forTexture ? directWikimediaUrl(s) : s);
  const src = candidates.find((s) => !failedFlags.has(`${forTexture}|${s}`));
  if (!src) return null;
  const key = `${forTexture}|${src}`;
  let img = flagImages.get(key);
  if (!img) {
    if (typeof Image === "undefined") return null;
    if (flagImages.size > 600) flagImages.clear();
    img = new Image();
    if (forTexture) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => onLoad?.();
    img.onerror = () => { failedFlags.add(key); onLoad?.(); };
    img.src = src;
    flagImages.set(key, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const flagBitmaps = new Map<string, HTMLCanvasElement>();
/** The flag rasterised once at exactly the badge's on-screen pixel size, so the rotated
 *  draw is a near 1:1 copy instead of a blurry squeeze of a large source image. */
function flagBitmap(img: HTMLImageElement, w: number, h: number): CanvasImageSource {
  if (typeof document === "undefined" || w < 1 || h < 1) return img;
  const key = `${img.crossOrigin}|${img.src}|${w}x${h}`;
  let c = flagBitmaps.get(key);
  if (!c) {
    if (flagBitmaps.size > 400) flagBitmaps.clear();
    c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d");
    if (!x) return img;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    // Large raster sources shrink in halving steps, which keeps stripes and emblems clean.
    let src: CanvasImageSource = img, sw = img.naturalWidth, sh = img.naturalHeight;
    const isSvg = /\.svg($|\?)|^data:image\/svg/i.test(img.src);
    while (!isSvg && sw > w * 2 && sh > h * 2) {
      const step = document.createElement("canvas");
      step.width = Math.ceil(sw / 2);
      step.height = Math.ceil(sh / 2);
      const sx = step.getContext("2d");
      if (!sx) break;
      sx.imageSmoothingQuality = "high";
      sx.drawImage(src, 0, 0, step.width, step.height);
      src = step; sw = step.width; sh = step.height;
    }
    // Crop transparent padding (square-inset library flags) so the flag fills the badge.
    // SVGs without width/height have no reliable source-rectangle space, so they are first
    // drawn whole (scale-to-fit) onto a canvas and cropped from there.
    const b = flagBounds(img);
    if (b === FULL) x.drawImage(src, 0, 0, w, h);
    else {
      if (isSvg) {
        const full = document.createElement("canvas");
        full.width = Math.max(1, Math.round(w / b.w));
        full.height = Math.max(1, Math.round(h / b.h));
        const fx2 = full.getContext("2d");
        if (fx2) { fx2.imageSmoothingQuality = "high"; fx2.drawImage(img, 0, 0, full.width, full.height); src = full; sw = full.width; sh = full.height; }
      }
      x.drawImage(src, b.x * sw, b.y * sh, b.w * sw, b.h * sh, 0, 0, w, h);
    }
    flagBitmaps.set(key, c);
  }
  return c;
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  live: Map<number, LiveLabel>,
  view: View,
  dpr: number,
  theme: Theme,
  flagSrc?: (id: number) => string | string[] | null,
  onFlagLoad?: () => void,
  flagsOnly = false, // draw just each country's flag, upright and centred, with no written name
  nameFor?: (id: number, name: string) => string, // presentation override (unified alliances)
  namesOnly = false, // written name with no flag badge
  zoomLabels = false, // hide tiny labels, flag only at medium size, full name when large
  forTexture = false, // WebGL overlay: use a separate CORS-safe image/bitmap cache
) {
  const p = PALETTES[theme];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const l of live.values()) {
    // Stable screen-space sizing keeps long neighboring names legible. Draw each
    // glyph along a gentle arc aligned with the country's longest axis.
    // Territory geometry decides the type size: small states receive genuinely
    // smaller names while large countries remain prominent at the same zoom.
    const px = Math.max(6, Math.min(24, l.size * view.scale * 1.12));
    { const sx = view.ox + l.x * view.scale, sy = view.oy + l.y * view.scale, m = px * Math.max(4, l.name?.length ?? 8);
      if (sx < -m || sy < -m || sx > ctx.canvas.width / dpr + m || sy > ctx.canvas.height / dpr + m) continue; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(view.ox + l.x * view.scale, view.oy + l.y * view.scale);
    const onScreen = l.size * view.scale * 1.12;
    if (zoomLabels && onScreen < 9) continue;
    if (flagsOnly || (zoomLabels && onScreen < 18 && !namesOnly)) {
      const src = flagSrc?.(l.id), img = src ? flagImage(src, onFlagLoad, forTexture) : null;
      if (!img) continue;
      const fb = flagBounds(img);
      const aspect = (img.naturalWidth * fb.w) / (img.naturalHeight * fb.h) || 1.5;
      // Flag grows with the country's size on screen, a bit larger than the name it replaces.
      const fh = Math.max(7, Math.min(40, l.size * view.scale * 1.1)) / Math.max(1, Math.min(aspect, 2.6) / 1.6);
      const fw = fh * aspect;
      ctx.globalAlpha = l.alpha;
      ctx.fillStyle = theme === "dark" ? "rgba(3,8,15,0.7)" : "rgba(25,31,38,0.55)";
      ctx.fillRect(-fw / 2 - 1, -fh / 2 - 1, fw + 2, fh + 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(flagBitmap(img, Math.round(fw * dpr), Math.round(fh * dpr)), -fw / 2, -fh / 2, fw, fh);
      continue;
    }
    // Keep text upright: fold any angle into (-90°, 90°].
    let upright = l.angle % Math.PI;
    if (upright > Math.PI / 2) upright -= Math.PI;
    if (upright <= -Math.PI / 2) upright += Math.PI;
    ctx.rotate(upright);
    ctx.globalAlpha = l.alpha;
    const font = `700 ${px.toFixed(1)}px "Chakra Petch", system-ui, sans-serif`;
    ctx.font = font;
    ctx.lineWidth = Math.max(2.5, px * 0.2);
    ctx.strokeStyle = theme === "dark" ? "rgba(3,8,15,0.78)" : "rgba(245,242,228,0.72)";
    ctx.lineJoin = "round";
    ctx.fillStyle = theme === "dark" ? "rgba(235,238,236,0.78)" : "rgba(25,31,38,0.72)";
    const { chars, widths } = glyphs(ctx, nameFor ? nameFor(l.id, l.name) : l.name, font);
    const spacing = Math.max(0.5, px * 0.04);
    const total = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, chars.length - 1);
    const radius = Math.max(90, total * 2.7);
    // Flag badge sits just before the first letter, following the same arc.
    const src = px >= 7 && !namesOnly ? flagSrc?.(l.id) : null;
    const img = src ? flagImage(src, onFlagLoad, forTexture) : null;
    // Keep each flag's true proportions: very wide flags shrink in height instead of being squeezed.
    const fb = img ? flagBounds(img) : null;
    const aspect = img && fb ? (img.naturalWidth * fb.w) / (img.naturalHeight * fb.h) || 1.5 : 1.5;
    const fw = img ? px * 0.85 * Math.min(aspect, 2.6) : 0, fh = img ? fw / aspect : 0;
    const gap = img ? px * 0.35 : 0;
    if (img) {
      const theta = (-(total + gap + fw) / 2 + fw / 2) / radius;
      ctx.save();
      ctx.translate(radius * Math.sin(theta), radius * (1 - Math.cos(theta)));
      ctx.rotate(theta);
      ctx.fillStyle = theme === "dark" ? "rgba(3,8,15,0.7)" : "rgba(25,31,38,0.55)";
      ctx.fillRect(-fw / 2 - 1, -fh / 2 - 1, fw + 2, fh + 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(flagBitmap(img, Math.round(fw * dpr), Math.round(fh * dpr)), -fw / 2, -fh / 2, fw, fh);
      ctx.restore();
      ctx.fillStyle = theme === "dark" ? "rgba(235,238,236,0.78)" : "rgba(25,31,38,0.72)";
    }
    let cursor = -total / 2 + (fw + gap) / 2;
    for (let i = 0; i < chars.length; i++) {
      const center = cursor + widths[i] / 2;
      const theta = center / radius;
      ctx.save();
      ctx.translate(radius * Math.sin(theta), radius * (1 - Math.cos(theta)));
      ctx.rotate(theta);
      ctx.strokeText(chars[i], 0, 0);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      cursor += widths[i] + spacing;
    }
  }
  ctx.globalAlpha = 1;
}

export interface OverlayUI {
  me?: number; // local country for leader visibility and selection; -1 for observers
  online?: boolean; // confirmed waypoint playback, independent of packet/tick arrival
  route: { path: Int32Array; risky: boolean } | null;
  port: number;
  selected: number | null; // selected offensive id
  guards?: boolean;
  layers?: DisplaySettings; // which overlay layers to draw
  leader?: LeaderRef | null; // selected ruler or marshal unit awaiting a march order
  /** Orders sent to the host but not yet confirmed: drawn at once as markers, never applied to the world. */
  pending?: PendingOrder[];
  /** Hovered missile target; nuclear aiming shows both the core and 10x shockwave. */
  aim?: { cell: number; kind: "single" | "nuke" | "void" } | null;
  /** Drawn onto the globe surface: missiles in flight are shown by the globe, above the ground. */
  globe?: boolean;
}

export interface PendingOrder { cell: number; target: number; sea: boolean; at: number; fronts: number; label?: string }
export const PENDING_ORDER_MS = 2000;
/** Drops markers the host has answered (a new front against that country) or that timed out. */
export function prunePendingOrders(list: PendingOrder[], s: GameState, me: number, now: number): PendingOrder[] {
  return list.filter((p) => now - p.at < PENDING_ORDER_MS && frontsAgainst(s, me, p.target) <= p.fronts);
}
export const frontsAgainst = (s: GameState, me: number, target: number) => {
  let n = 0; for (const o of s.offensives) if (o.from === me && o.target === target) n++; return n;
};

/** Point and tangent on a missile's S-shaped cubic flight path (launch climbs, swerves, then dives). */
function missilePath(fx: number, fy: number, tx: number, ty: number, id: number) {
  const dx = tx - fx, dy = ty - fy, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const side = id % 2 ? 1 : -1, lift = d * 0.35;
  const c1x = fx + dx * 0.25 + nx * lift * side, c1y = fy + dy * 0.25 + ny * lift * side - lift * 0.6;
  const c2x = fx + dx * 0.75 - nx * lift * 0.5 * side, c2y = fy + dy * 0.75 - ny * lift * 0.5 * side - lift * 0.4;
  const at = (p: number) => {
    const q = 1 - p;
    return {
      x: q * q * q * fx + 3 * q * q * p * c1x + 3 * q * p * p * c2x + p * p * p * tx,
      y: q * q * q * fy + 3 * q * q * p * c1y + 3 * q * p * p * c2y + p * p * p * ty,
      a: Math.atan2(
        3 * q * q * (c1y - fy) + 6 * q * p * (c2y - c1y) + 3 * p * p * (ty - c2y),
        3 * q * q * (c1x - fx) + 6 * q * p * (c2x - c1x) + 3 * p * p * (tx - c2x)),
    };
  };
  return { at, c1x, c1y, c2x, c2y };
}

/** Missile sprite modelled on an air-to-air missile: white body, grey cruciform fins, black nose, bands. */
function paintMissileBody(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, L: number, flicker: number, burning = true) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  const r = L * 0.05, tail = -L / 2, nose = L / 2;
  // Exhaust flame + glow
  const fl = L * (0.35 + 0.15 * flicker);
  if (burning) {
  const glow = ctx.createRadialGradient(tail, 0, 0, tail, 0, fl * 1.2);
  glow.addColorStop(0, "rgba(255,240,200,0.95)"); glow.addColorStop(0.3, "rgba(255,160,40,0.7)"); glow.addColorStop(1, "rgba(255,80,0,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tail, 0, fl * 1.2, 0, Math.PI * 2); ctx.fill();
  // Mach diamonds pulsing behind the nozzle
  for (let k = 1; k <= 3; k++) {
    const dx = tail - fl * (0.25 * k) - flicker * r, rr = r * (0.9 - k * 0.2);
    ctx.fillStyle = `rgba(255,255,220,${0.75 - k * 0.18})`;
    ctx.beginPath(); ctx.moveTo(dx - rr * 1.6, 0); ctx.lineTo(dx, -rr); ctx.lineTo(dx + rr * 1.6, 0); ctx.lineTo(dx, rr); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,220,120,0.95)";
  ctx.beginPath(); ctx.moveTo(tail, -r * 0.8); ctx.quadraticCurveTo(tail - fl * 0.5, 0, tail - fl, 0); ctx.quadraticCurveTo(tail - fl * 0.5, 0, tail, r * 0.8); ctx.fill();
  }
  // Drop shadow
  ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(tail, r * 1.6, L * 0.92, r * 1.4);
  // Fins (rear and mid), far side lighter, near side darker
  const fin = (x0: number, len: number, span: number) => {
    ctx.fillStyle = "#b8b8b8";
    ctx.beginPath(); ctx.moveTo(x0, -r); ctx.lineTo(x0, -r - span); ctx.lineTo(x0 + len * 0.3, -r - span); ctx.lineTo(x0 + len, -r); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x0, r); ctx.lineTo(x0, r + span); ctx.lineTo(x0 + len * 0.3, r + span); ctx.lineTo(x0 + len, r); ctx.fill();
    ctx.fillStyle = "#7a7a7a";
    ctx.beginPath(); ctx.moveTo(x0 - len * 0.03, -r * 0.6); ctx.lineTo(x0 + len * 0.3, -r * 0.6); ctx.lineTo(x0 + len * 1.05, r * 0.1); ctx.lineTo(x0 - len * 0.03, r * 0.1); ctx.fill();
  };
  fin(tail + L * 0.01, L * 0.11, r * 2.6);
  // Body with cylindrical shading
  const body = ctx.createLinearGradient(0, -r, 0, r);
  body.addColorStop(0, "#ffffff"); body.addColorStop(0.45, "#f4f4f4"); body.addColorStop(1, "#c9c9c9");
  ctx.fillStyle = body; ctx.fillRect(tail, -r, L * 0.75, r * 2);
  fin(tail + L * 0.45, L * 0.11, r * 2.6);
  // Bands
  ctx.fillStyle = "#111"; ctx.fillRect(tail + L * 0.37, -r, L * 0.017, r * 2);
  ctx.fillStyle = "#f28c1e"; ctx.fillRect(tail + L * 0.66, -r, L * 0.02, r * 2);
  // Ogive nose cone
  const ng = ctx.createLinearGradient(0, -r, 0, r);
  ng.addColorStop(0, "#3a3a3a"); ng.addColorStop(1, "#050505");
  ctx.fillStyle = ng; ctx.beginPath(); ctx.moveTo(tail + L * 0.75, -r);
  ctx.quadraticCurveTo(nose - L * 0.06, -r, nose, 0); ctx.quadraticCurveTo(nose - L * 0.06, r, tail + L * 0.75, r); ctx.closePath(); ctx.fill();
  // Specular highlight
  ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillRect(tail + L * 0.02, -r * 0.65, L * 0.7, r * 0.25);
  ctx.restore();
}

let missileArt: HTMLCanvasElement | null = null;
/** Shared high-resolution transparent missile artwork, baked once instead of shading every flight. */
export function missileSprite(): HTMLCanvasElement {
  if (missileArt) return missileArt;
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  if (g) paintMissileBody(g, 128, 64, 0, 224, 0, false);
  missileArt = c; return c;
}
let exhaustArt: HTMLCanvasElement | null = null;
export function exhaustSprite(): HTMLCanvasElement {
  if (exhaustArt) return exhaustArt;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) { const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32); glow.addColorStop(0, "rgba(255,245,220,0.95)"); glow.addColorStop(0.3, "rgba(255,170,60,0.7)"); glow.addColorStop(1, "rgba(255,100,20,0)"); g.fillStyle = glow; g.fillRect(0, 0, 64, 64); }
  exhaustArt = c; return c;
}
function drawMissileBody(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, L: number, flicker: number, burning = true) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  if (burning) { const r = L * (0.24 + flicker * 0.07); ctx.drawImage(exhaustSprite(), -L / 2 - r * 1.7, -r, r * 2, r * 2); }
  ctx.drawImage(missileSprite(), -L * 256 / 448, -L * 128 / 448, L * 256 / 224, L * 128 / 224);
  ctx.restore();
}

/** Static, irregular impact bowl with scorched soil and directional rim lighting. */
function drawCrater(ctx: CanvasRenderingContext2D, c: { x: number; y: number; radius: number; cell: number }, a: number, u: number) {
  if (a <= 0) return;
  const R = c.radius, p1 = c.cell * 0.7, p2 = c.cell * 1.3, p3 = c.cell * 2.1;
  const rim = (th: number) => R * (1 + 0.16 * Math.sin(3 * th + p1) + 0.1 * Math.cos(5 * th + p2) + 0.06 * Math.sin(9 * th + p3));
  // Scorched ground
  const sc = ctx.createRadialGradient(c.x, c.y, R * 0.6, c.x, c.y, R * 1.7);
  sc.addColorStop(0, `rgba(30,20,14,${0.4 * a})`); sc.addColorStop(1, "rgba(30,20,14,0)");
  ctx.fillStyle = sc; ctx.beginPath(); ctx.arc(c.x, c.y, R * 1.7, 0, Math.PI * 2); ctx.fill();
  // Bowl: jagged outline, shaded toward the NW (up-sun) wall
  ctx.beginPath();
  for (let k = 0; k <= 24; k++) { const th = (k / 24) * Math.PI * 2, r = rim(th); const x = c.x + Math.cos(th) * r, y = c.y + Math.sin(th) * r; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.closePath();
  const bowl = ctx.createRadialGradient(c.x + R * 0.3, c.y + R * 0.3, R * 0.1, c.x - R * 0.2, c.y - R * 0.2, R * 1.2);
  bowl.addColorStop(0, `rgba(70,52,38,${0.75 * a})`); bowl.addColorStop(1, `rgba(12,8,6,${0.85 * a})`);
  ctx.fillStyle = bowl; ctx.fill();
  // Sunlit SE rim
  ctx.strokeStyle = `rgba(190,160,120,${0.5 * a})`; ctx.lineWidth = 0.8 * u;
  ctx.beginPath();
  for (let k = 0; k <= 10; k++) { const th = -0.3 + (k / 10) * 2.2, r = rim(th); const x = c.x + Math.cos(th) * r, y = c.y + Math.sin(th) * r; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke();

}

/** Missiles fly an S-curve from the launching capital with a smoke trail; impacts flash, then leave fading craters. */
function drawMissiles(ctx: CanvasRenderingContext2D, s: GameState, u: number, now: number, rect: CellRect, lifted = false) {
  const ms = s.missiles; if (!ms) return;
  const w = s.t.w, m = CONFIG.missiles;
  ctx.save();
  for (const c of ms.craters) {
    // Thermal rings and mushroom clouds extend beyond the crater itself.
    const reach = missileReach(s), nuclear = c.kind === "nuke";
    const B = nuclear ? reach.nukeBlastRadius : reach.blastRadius;
    if (!effectVisible(rect, c.x, c.y, Math.max(c.radius * 1.8, B * 2))) continue;
    if (c.kind === "void") {
      const tokens = getComputedStyle(ctx.canvas);
      ctx.fillStyle = tokens.getPropertyValue("--void-core").trim();
      ctx.beginPath(); ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tokens.getPropertyValue("--void-ring").trim();
      ctx.lineWidth = Math.max(u, c.radius * 0.025);
      ctx.beginPath(); ctx.arc(c.x, c.y, c.radius * 1.02, 0, Math.PI * 2); ctx.stroke();
      if (s.tick - c.tick < 55) {
        const progress = Math.min(1, (s.tick - c.tick) / 55);
        ctx.globalAlpha = 1 - progress;
        ctx.beginPath(); ctx.arc(c.x, c.y, c.radius * (1.8 - progress * 0.8), 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      continue;
    }
    // Keep the bowl visible until the final second of its lifetime.
    const age = s.tick - c.tick;
    const life = nuclear ? m.nukeCraterTicks : m.craterTicks;
    const a = Math.min(1, Math.max(0, (life - age) / CONFIG.ticksPerSec));
    if (s.t.terrain[c.cell] === LAND) drawCrater(ctx, c, a, u);
    const flashTicks = nuclear ? m.nukeFlashTicks : m.flashTicks;
    if (age < flashTicks) { // Nuclear flashes are larger and fade over 25 game seconds.
      const fa = 1 - age / flashTicks, F = B * (nuclear ? 1.05 : 1.8);
      const flash = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, F);
      flash.addColorStop(0, `rgba(255,255,255,${fa})`);
      flash.addColorStop(0.25, `rgba(255,255,240,${0.95 * fa})`);
      flash.addColorStop(0.6, `rgba(255,235,190,${0.45 * fa})`);
      flash.addColorStop(1, "rgba(255,235,190,0)");
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = flash; ctx.beginPath(); ctx.arc(c.x, c.y, F, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (age > 0 && age < 10) { // Brief ground-hugging dust, not animated flames.
      const t = age / 10, R = B * (0.5 + t);
      ctx.strokeStyle = `rgba(150,135,115,${0.25 * (1 - t)})`;
      ctx.lineWidth = Math.max(u, B * 0.2 * (1 - t));
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.stroke();
    }
    if (nuclear && age > 0 && age < 55) { // Expanding 10x thermal shockwave.
      const t = age / 55, R = B * Math.min(1, t * 1.35);
      ctx.strokeStyle = `rgba(255,180,70,${0.75 * (1 - t)})`; ctx.lineWidth = Math.max(2 * u, B * 0.035 * (1 - t));
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.stroke();
    }
    if (nuclear && age > 2 && age < 150) { // Rising, billowing mushroom cloud above ground zero.
      const t = age / 150, rise = Math.min(1, age / 45), H = B * 0.65 * rise, R = B * (0.12 + 0.2 * rise);
      const cy = c.y - H;
      ctx.fillStyle = `rgba(45,35,28,${0.68 * (1 - t)})`;
      ctx.beginPath(); ctx.ellipse(c.x, c.y - H * 0.45, R * 0.28, H * 0.55 + R * 0.2, 0, 0, Math.PI * 2); ctx.fill();
      const cloud = ctx.createRadialGradient(c.x - R * 0.25, cy - R * 0.25, R * 0.1, c.x, cy, R * 1.3);
      cloud.addColorStop(0, `rgba(105,85,65,${0.9 * (1 - t)})`); cloud.addColorStop(0.55, `rgba(45,35,30,${0.82 * (1 - t)})`); cloud.addColorStop(1, "rgba(25,20,18,0)");
      ctx.fillStyle = cloud; ctx.beginPath(); ctx.arc(c.x, cy, R * 1.3, 0, Math.PI * 2); ctx.fill();
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4 + c.cell; ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * R * 0.65, cy + Math.sin(a) * R * 0.35, R * 0.55, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  for (const mi of ms.inFlight) {
    const fx = (mi.from % w) + 0.5, fy = ((mi.from / w) | 0) + 0.5, tx = (mi.target % w) + 0.5, ty = ((mi.target / w) | 0) + 0.5;
    const path = missilePath(fx, fy, tx, ty, mi.id), p = flightProgress(s, mi), here = path.at(p);
    // A Bezier stays inside the convex hull of its endpoints and control points.
    const margin = Math.max(missileReach(s).nukeBlastRadius * 1.2, 40 * u);
    if (Math.max(fx, tx, path.c1x, path.c2x) + margin < rect.x0 || Math.min(fx, tx, path.c1x, path.c2x) - margin > rect.x1 || Math.max(fy, ty, path.c1y, path.c2y) + margin < rect.y0 || Math.min(fy, ty, path.c1y, path.c2y) - margin > rect.y1) continue;
    // Faint planned path and blast-radius target ring
    ctx.setLineDash([3 * u, 4 * u]); ctx.strokeStyle = "rgba(255,90,60,0.25)"; ctx.lineWidth = 1 * u;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.bezierCurveTo(path.c1x, path.c1y, path.c2x, path.c2y, tx, ty); ctx.stroke();
    ctx.setLineDash([]);
    { // Thin target ring with crosshair ticks, tightening as the missile nears (no filled disc)
      const reach = missileReach(s), nuclear = mi.kind === "nuke", B = nuclear ? reach.nukeBlastRadius : reach.blastRadius, pulse = 0.5 + 0.5 * Math.sin(now / 150), rot = now / 900;
      ctx.strokeStyle = `rgba(255,80,50,${0.35 + 0.25 * pulse})`; ctx.lineWidth = 1 * u;
      ctx.beginPath(); ctx.arc(tx, ty, B, 0, Math.PI * 2); ctx.stroke();
      if (nuclear) { ctx.strokeStyle = "rgba(255,225,120,0.8)"; ctx.beginPath(); ctx.arc(tx, ty, reach.blastRadius, 0, Math.PI * 2); ctx.stroke(); }
      ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.arc(tx, ty, B * (1 - 0.6 * p) * (0.9 + 0.1 * pulse), 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const ang = rot + (i * Math.PI) / 2;
        ctx.beginPath(); ctx.moveTo(tx + Math.cos(ang) * B * 0.75, ty + Math.sin(ang) * B * 0.75);
        ctx.lineTo(tx + Math.cos(ang) * B * 1.15, ty + Math.sin(ang) * B * 1.15); ctx.stroke();
      }
    }
    const h = 4 * p * (1 - p);
    // Ground shadow tracks the straight ground line, fading and stretching at apogee
    { const gx = fx + (tx - fx) * p, gy = fy + (ty - fy) * p + 2 * u, sa = 0.35 * (1 - 0.7 * h), sl = 6 * u * (1 + h);
      ctx.save(); ctx.translate(gx, gy); ctx.rotate(Math.atan2(ty - fy, tx - fx));
      ctx.fillStyle = `rgba(0,0,0,${sa})`; ctx.beginPath(); ctx.ellipse(0, 0, sl, 1.2 * u * (1 + h), 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    if (lifted) continue; // the globe flies the missile itself, above the surface
    // Trail: hot white near the nozzle, billowing drifting grey smoke low, thin vapour contrail high up
    for (let i = 12; i >= 1; i--) {
      const tp = p - i * 0.024; if (tp <= 0) continue;
      const pt = path.at(tp), k = i / 12, th = 4 * tp * (1 - tp), drift = Math.sin(i * 1.7 + mi.id) * k * 2.5 * u;
      if (th > 0.7) { ctx.fillStyle = `rgba(245,248,255,${0.5 * (1 - k)})`; ctx.beginPath(); ctx.arc(pt.x, pt.y, 0.9 * u, 0, Math.PI * 2); ctx.fill(); continue; }
      const g = (200 + (1 - k) * 55) | 0;
      ctx.fillStyle = i < 3 ? "rgba(255,240,200,0.7)" : `rgba(${g},${g},${g - 5},${0.45 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(pt.x + drift, pt.y - k * 1.5 * u, (1 + 3.2 * k) * u, 0, Math.PI * 2); ctx.fill();
    }
    // Launch glow lighting the ground early in flight
    if (p < 0.12) { const la = 1 - p / 0.12, LG = 10 * u;
      ctx.save(); ctx.globalAlpha *= la * 0.6; ctx.drawImage(exhaustSprite(), fx - LG, fy - LG, LG * 2, LG * 2); ctx.restore(); }
    if (mi.kind === "nuke") { ctx.save(); ctx.globalAlpha *= 0.5; ctx.drawImage(exhaustSprite(), here.x - 15 * u, here.y - 15 * u, 30 * u, 30 * u); ctx.restore(); }
    drawMissileBody(ctx, here.x, here.y, here.a, 13 * u * (mi.kind === "nuke" ? 1.65 : 1) * (1 + 0.45 * h), 0.5 + 0.5 * Math.sin(now / 40 + mi.id));
  }
  ctx.restore();
}

/** SAM sites, two tiers: a faint dotted early-warning radar perimeter and a thin engagement ring,
 * a launcher marker carrying its ready interceptors (and a reload arc), and lock brackets on tracked missiles. */
function drawAirDefense(ctx: CanvasRenderingContext2D, s: GameState, u: number, now: number, rect: CellRect, rings = true, launchers = true) {
  const sams = s.missiles?.sams; if (!sams?.length || (!rings && !launchers)) return;
  const w = s.t.w, m = CONFIG.missiles, R = missileReach(s).samRange, W = missileReach(s).samWarnRange;
  ctx.save();
  for (const sam of sams) {
    const sx = sam.cell % w + 0.5, sy = Math.floor(sam.cell / w) + 0.5;
    if (!effectVisible(rect, sx, sy, rings ? Math.max(W, 20 * u) : 20 * u)) continue;
    const col = s.empires[sam.owner]?.color, rgb = col ? col.join(",") : "136,136,136";
    const x = (sam.cell % w) + 0.5, y = ((sam.cell / w) | 0) + 0.5;
    const ammo = sam.ammo ?? m.samMagazine, ready = ammo > 0;
    if (rings) {
    // Early-warning perimeter: a faint dotted ring only (no sweep, no fill)
    ctx.setLineDash([1 * u, 6 * u]); ctx.strokeStyle = `rgba(${rgb},0.18)`; ctx.lineWidth = 0.8 * u;
    ctx.beginPath(); ctx.arc(x, y, W, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    // Engagement zone: a thin dashed ring, dimmer while reloading
    ctx.setLineDash([4 * u, 4 * u]); ctx.strokeStyle = `rgba(${rgb},${ready ? 0.4 : 0.15})`; ctx.lineWidth = 1 * u;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    if (!launchers) continue;
    // Launcher: base plate with the ready interceptors standing on it, pointing up
    const r = Math.max(6 * u, 1.4);
    ctx.fillStyle = `rgb(${rgb})`; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.2 * u;
    ctx.beginPath(); ctx.rect(x - r, y - r * 0.2, r * 2, r * 0.9); ctx.fill(); ctx.stroke();
    for (let k = 0; k < m.samMagazine; k++) {
      const mx = x + (k - (m.samMagazine - 1) / 2) * r * 0.8;
      if (k < ammo) drawMissileBody(ctx, mx, y - r * 0.75, -Math.PI / 2, r * 1.4, 0, false);
      else { ctx.strokeStyle = "rgba(20,20,20,0.6)"; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.moveTo(mx, y - r * 0.2); ctx.lineTo(mx, y - r * 1.3); ctx.stroke(); }
    }
    if (!ready) { // reload progress arc
      const k = 1 - Math.max(0, sam.next - s.tick) / m.samCooldownTicks;
      ctx.strokeStyle = "rgba(255,210,80,0.95)"; ctx.lineWidth = 1.6 * u;
      ctx.beginPath(); ctx.arc(x, y + r * 0.25, r * 1.5, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    }
  }
  // Lock brackets on missiles the radar is tracking
  const tracked = s.missiles?.tracked;
  if (rings && tracked?.size) for (const mi of s.missiles!.inFlight) {
    if (!tracked.has(mi.id)) continue;
    const fx = (mi.from % w) + 0.5, fy = ((mi.from / w) | 0) + 0.5, tx = (mi.target % w) + 0.5, ty = ((mi.target / w) | 0) + 0.5;
    const pt = missilePath(fx, fy, tx, ty, mi.id).at(flightProgress(s, mi)), b = 7 * u, l = 3 * u;
    const blink = 0.55 + 0.45 * Math.sin(now / 90);
    ctx.strokeStyle = `rgba(255,70,70,${blink})`; ctx.lineWidth = 1.3 * u;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      ctx.beginPath(); ctx.moveTo(pt.x + sx * b, pt.y + sy * (b - l)); ctx.lineTo(pt.x + sx * b, pt.y + sy * b); ctx.lineTo(pt.x + sx * (b - l), pt.y + sy * b); ctx.stroke();
    }
  }
  ctx.restore();
}

/** Interceptor flight path: from the SAM, climbing in a gentle arc to the rendered meeting point. */
function interceptorPath(s: GameState, it: { sam: number; missile: import("./missiles").Missile; hitP: number }) {
  const w = s.t.w, mi = it.missile;
  const fx = (mi.from % w) + 0.5, fy = ((mi.from / w) | 0) + 0.5, tx = (mi.target % w) + 0.5, ty = ((mi.target / w) | 0) + 0.5;
  const end = missilePath(fx, fy, tx, ty, mi.id).at(it.hitP);
  const sx = (it.sam % w) + 0.5, sy = ((it.sam / w) | 0) + 0.5, d = Math.hypot(end.x - sx, end.y - sy);
  const cx = (sx + end.x) / 2, cy = Math.min(sy, end.y) - d * 0.35;
  const at = (p: number) => {
    const q = 1 - p;
    return { x: q * q * sx + 2 * q * p * cx + p * p * end.x, y: q * q * sy + 2 * q * p * cy + p * p * end.y,
      a: Math.atan2(2 * q * (cy - sy) + 2 * p * (end.y - cy), 2 * q * (cx - sx) + 2 * p * (end.x - cx)) };
  };
  return { at, end };
}

/** Interceptors fly as missile sprites with smoke trails; hits burst into mid-air flak with debris, misses
 * leave a grey proximity-fuse puff and the leftover smoke trail. */
function drawIntercepts(ctx: CanvasRenderingContext2D, s: GameState, u: number, now: number, rect: CellRect) {
  const ms = s.missiles; if (!ms) return;
  const life = CONFIG.missiles.interceptTicks;
  ctx.save();
  for (const it of ms.interceptors ?? []) {
    const launchX = it.sam % s.t.w + 0.5, launchY = Math.floor(it.sam / s.t.w) + 0.5;
    // Conservative arc extent includes the climb and all lingering smoke.
    const impact = interceptorPath(s, it).end;
    const radius = Math.hypot(impact.x - launchX, impact.y - launchY) + 30 * u;
    if (!effectVisible(rect, launchX, launchY, radius)) continue;
    const path = interceptorPath(s, it), p = Math.min(1, Math.max(0, (s.tick - it.launchTick) / Math.max(1, it.hitTick - it.launchTick)));
    for (let i = 16; i >= 1; i--) {
      const tp = p - i * 0.03; if (tp <= 0) continue;
      const pt = path.at(tp), k = i / 16;
      ctx.fillStyle = `rgba(240,240,245,${0.5 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, (0.8 + 1.8 * k) * u, 0, Math.PI * 2); ctx.fill();
    }
    const here = path.at(p);
    drawMissileBody(ctx, here.x, here.y, here.a, 9 * u, 0.5 + 0.5 * Math.sin(now / 30 + it.id));
  }
  for (const it of ms.intercepts ?? []) {
    const age = s.tick - it.tick, t = age / life, fade = Math.max(0, 1 - t);
    const path = interceptorPath(s, { sam: it.sam, missile: it.missile, hitP: it.p }), pt = path.end;
    const launchX = it.sam % s.t.w + 0.5, launchY = Math.floor(it.sam / s.t.w) + 0.5;
    if (!effectVisible(rect, launchX, launchY, Math.hypot(pt.x - launchX, pt.y - launchY) + 30 * u)) continue;
    // Lingering smoke trail of the interceptor's climb
    for (let i = 0; i <= 12; i++) {
      const q = path.at(i / 12);
      ctx.fillStyle = `rgba(200,200,205,${0.25 * fade * (i / 12)})`;
      ctx.beginPath(); ctx.arc(q.x, q.y + t * 2, (1.5 + 1.5 * t) * u, 0, Math.PI * 2); ctx.fill();
    }
    if (!it.hit) {
      const R = (2 + 3 * t) * u * 2;
      ctx.fillStyle = `rgba(170,170,170,${0.55 * fade})`;
      ctx.beginPath(); ctx.arc(pt.x + 2 * u, pt.y - 2 * u, R, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    const B = 3.2;
    // Flak: dark smoke puffs blooming around a hot core
    for (let i = 0; i < 7; i++) {
      const ang = i * 0.9 + it.missile.id, d = B * (0.3 + 0.5 * t) * (0.6 + (i % 3) * 0.2);
      ctx.fillStyle = `rgba(35,32,30,${0.6 * fade})`;
      ctx.beginPath(); ctx.arc(pt.x + Math.cos(ang) * d, pt.y + Math.sin(ang) * d + t * 1.5, B * (0.25 + 0.35 * t), 0, Math.PI * 2); ctx.fill();
    }
    if (age < 10) {
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      const k = age / 10, R = B * (0.4 + 0.9 * k), fa = 1 - k;
      const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, R);
      g.addColorStop(0, `rgba(255,255,230,${fa})`); g.addColorStop(0.35, `rgba(255,190,70,${0.9 * fa})`); g.addColorStop(1, "rgba(255,70,10,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pt.x, pt.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(255,235,190,${fa})`; ctx.lineWidth = 1.2 * u;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, B * (0.5 + 1.4 * k), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Burning debris falling away
    for (let i = 0; i < 8; i++) {
      const ang = i * 0.785 + it.missile.id * 0.3, sp = B * (0.6 + (i % 4) * 0.2);
      const dx = Math.cos(ang) * sp * Math.min(1, t * 2), dy = Math.sin(ang) * sp * Math.min(1, t * 2) + t * t * 6;
      ctx.fillStyle = `rgba(255,${120 + (i % 3) * 40},40,${fade})`;
      ctx.beginPath(); ctx.arc(pt.x + dx, pt.y + dy, 0.9 * u * (1 + (i % 2)), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** Peacetime border guards: filled shield tokens in the owner's colour, fixed on-screen size. */
// Sprite caches for token icons: shields and troop labels are rasterized once per
// (look, zoom) and blitted with drawImage instead of re-clipping / stroking text every frame.
const spriteCache = new Map<string, { src: unknown; c: HTMLCanvasElement }>();
function sprite(key: string, src: unknown, w: number, h: number, k: number, paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const hit = spriteCache.get(key);
  if (hit && hit.src === src) return hit.c;
  if (spriteCache.size > 600) spriteCache.clear();
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
  const g = c.getContext("2d")!; g.scale(k, k); paint(g);
  spriteCache.set(key, { src, c });
  return c;
}

function drawGuards(ctx: CanvasRenderingContext2D, s: GameState, view: View, u: number, palette: (typeof PALETTES)[Theme], unitFlag: UnitFlag, globe: boolean, farRects: Map<number, number[]>) {
  const guards = s.tokens?.guards;
  if (!guards?.length) return;
  const w = s.t.w, detailed = view.scale >= 1.6 || (globe && view.scale >= 0.35), showNums = view.scale >= 2 || (globe && view.scale >= 0.75), r = (showNums ? 6 : detailed ? 4.5 : 3.5) * u;
  ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `bold ${6 * u}px system-ui`;
  const vx0 = -view.ox / view.scale - 2 * r, vy0 = -view.oy / view.scale - 2 * r;
  const vx1 = (ctx.canvas.width / (ctx.getTransform().a || 1)) - view.ox / view.scale + 2 * r;
  const vy1 = (ctx.canvas.height / (ctx.getTransform().d || 1)) - view.oy / view.scale + 2 * r;
  const far = !detailed;
  if (farRects.size > 512) farRects.clear();
  for (const list of farRects.values()) list.length = 0;
  for (const g of guards) {
    const x = (g.cell % w) + 0.5, y = ((g.cell / w) | 0) + 0.5;
    if (x < vx0 || x > vx1 || y < vy0 || y > vy1) continue;
    const e = s.empires[g.empire]; if (!e?.alive) continue;
    if (far) { let list = farRects.get(g.empire); if (!list) farRects.set(g.empire, (list = [])); list.push(x, y); continue; }
    const flag = unitFlag(g.empire, r * 3.45, r * 2.3);
    const k = Math.min(8, Math.max(1, Math.round((ctx.getTransform().a || 1) * 2) / 2));
    const pad = 1.5 * u, sw = 2 * r + 2 * pad, sh = 2.3 * r + 2 * pad;
    const icon = sprite(`g|${g.empire}|${e.color.join(",")}|${r}|${k}|${palette.halo}`, flag, sw, sh, k, (c) => {
      const cx = r + pad, cy = r + pad;
      c.beginPath();
      c.moveTo(cx - r, cy - r); c.lineTo(cx + r, cy - r); c.lineTo(cx + r, cy + r * 0.2);
      c.quadraticCurveTo(cx + r, cy + r, cx, cy + r * 1.3); c.quadraticCurveTo(cx - r, cy + r, cx - r, cy + r * 0.2); c.closePath();
      c.fillStyle = `rgb(${e.color.join(",")})`; c.strokeStyle = palette.halo; c.lineWidth = 1.5 * u;
      if (flag) { c.save(); c.clip(); c.drawImage(flag, cx - r * 1.725, cy - r, r * 3.45, r * 2.3); c.restore(); }
      else c.fill();
      c.stroke();
    });
    ctx.drawImage(icon, x - r - pad, y - r - pad, sw, sh);
    if (showNums) { ctx.fillStyle = palette.halo; ctx.fillText(formatTroops(g.strength), x, y); }
  }
  // Zoomed out: one fill per country instead of one per guard.
  for (const [id, xy] of farRects) {
    if (!xy.length) continue;
    ctx.fillStyle = `rgb(${s.empires[id].color.join(",")})`; ctx.beginPath();
    for (let i = 0; i < xy.length; i += 2) ctx.rect(xy[i] - r, xy[i + 1] - r, 2 * r, 2 * r);
    ctx.fill();
  }
  ctx.restore();
}

/** A country's flag rasterised for a unit counter of `w`×`h` map cells, or null while loading. */
export type UnitFlag = (empire: number, w: number, h: number) => CanvasImageSource | null;

/** Front lines, bridges, transports, routes and debug info. Drawn in screen space. */
const tokenPos = new Map<number, { x: number; y: number }>();
/** Render-only clock: estimates a fractional sim tick between (possibly 50–100 ms apart) world updates. */
const glide = { tick: -1, at: 0, rate: 100, frame: 0 };
export function visualTick(tick: number, now: number): number {
  if (!now) return tick;
  if (tick !== glide.tick) {
    if (glide.tick >= 0 && tick > glide.tick && tick - glide.tick < 50) glide.rate += ((now - glide.at) / (tick - glide.tick) - glide.rate) * 0.3;
    glide.tick = tick; glide.at = now;
  }
  return tick + Math.min(1, (now - glide.at) / Math.max(16, glide.rate));
}
/** Frame-rate independent easing factor (≈0.15 per 60 Hz frame). */
export function glideAlpha(now: number): number {
  if (!now) return 1;
  const dt = glide.frame ? Math.min(250, now - glide.frame) : 16; glide.frame = now;
  return 1 - Math.exp(-dt / 100);
}
// Scratch belongs to the canvas, never to saved simulation state.
const overlayScratch = new WeakMap<CanvasRenderingContext2D, {
  flags: Map<string, CanvasImageSource | null>;
  seen: Set<number>;
  armies: Map<number, GameState['offensives'][number]>;
  rgb: Map<number, string>;
  rings: Map<string, number[]>;
  far: Map<string, number[]>;
  motion: UnitMotion;
  motionSeen: Set<string>;
  guardRects: Map<number, number[]>;
}>();
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  view: View,
  dpr: number,
  ui: OverlayUI,
  now: number,
  theme: Theme,
  flagSrc?: (empire: number) => string | string[] | null,
) {
  calibrateBiomes(s);
  const { t } = s;
  const palette = PALETTES[theme];
  const px = (c: number) => (c % t.w) + 0.5,
    py = (c: number) => ((c / t.w) | 0) + 0.5;
  ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.ox, dpr * view.oy);
  const u = 1 / view.scale; // one screen px in map cells
  const x0 = Math.max(0, Math.floor(-view.ox / view.scale - 3 * u)),
    y0 = Math.max(0, Math.floor(-view.oy / view.scale - 3 * u)),
    x1 = Math.min(t.w - 1, Math.ceil((ctx.canvas.width / dpr - view.ox) / view.scale + 3 * u)),
    y1 = Math.min(t.h - 1, Math.ceil((ctx.canvas.height / dpr - view.oy) / view.scale + 3 * u));
  const visible = (cell: number) => { const x = cell % t.w, y = Math.floor(cell / t.w); return x >= x0 - 12 * u && x <= x1 + 12 * u && y >= y0 - 12 * u && y <= y1 + 12 * u; };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Unit counters carry their country's flag; bitmaps are cached per on-screen size.
  let scratch = overlayScratch.get(ctx);
  if (!scratch) {
    scratch = { flags: new Map(), seen: new Set(), armies: new Map(), rgb: new Map(), rings: new Map(), far: new Map(), motion: new UnitMotion(), motionSeen: new Set(), guardRects: new Map() };
    overlayScratch.set(ctx, scratch);
  }
  scratch.motion.begin(t, s.tick, now, !!ui.online);
  scratch.motionSeen.clear();
  const frameFlags = scratch.flags;
  frameFlags.clear();
  const unitFlag: UnitFlag = (empire, w, h) => {
    if (!flagSrc || (ui.layers ?? FULL_DISPLAY).unitFlags === false) return null; // plain colour counters
    const pw = Math.max(1, Math.round(w * view.scale * dpr)), ph = Math.max(1, Math.round(h * view.scale * dpr)), key = `${empire}|${pw}x${ph}`;
    let hit = frameFlags.get(key);
    if (hit === undefined) {
      const src = flagSrc(empire), img = src ? flagImage(src, undefined, !!ui.globe) : null;
      hit = img ? flagBitmap(img, pw, ph) : null;
      frameFlags.set(key, hit);
    }
    return hit;
  };

  const L = ui.layers ?? FULL_DISPLAY;
  const effectRect = { x0, y0, x1: x1 + 1, y1: y1 + 1 };
  // City and capital dots hide when zoomed out.
  const cityDots = L.cityMarkers && view.scale >= 1.2;
  if (L.populationDensity) {
    let rivers = populationRiverCache.get(t);
    if (!rivers) { rivers = riverPaint(t); populationRiverCache.set(t, rivers); }
    drawPopulation(ctx, s, now, { rivers: L.shores ? rivers : null, shade: L.relief ? hillshade(t) : null, politicalUnderlay: L.politicalUnderlay, viewport: { x0, y0, x1: x1 + 1, y1: y1 + 1 } });
  }
  else if (L.biomeMap) drawBiomes(ctx, s, L.relief ? hillshade(t) : null, L.politicalUnderlay);
  if (t.mapLines && L.shores) drawMapLines(ctx, t.mapLines, u);
  if (ui.guards !== false && L.guards) drawGuards(ctx, s, view, u, palette, unitFlag, !!ui.globe, scratch.guardRects);
  drawAirDefense(ctx, s, u, now, effectRect, L.airDefense, L.sams);
  drawAirWar(ctx, s, u, now, (id) => { const e = s.empires[id]; return e ? `rgb(${e.color.join(",")})` : "#888"; });
  if (L.cityMarkers) for (const e of s.empires) {
    const cell = s.capital[e.id];
    if (!e.banks || !e.alive || cell < 0 || !visible(cell) || s.owner[cell] !== e.id) continue;
    const x = cell % s.t.w + 0.5 + 10 * u, y = Math.floor(cell / s.t.w) + 0.5, r = 5 * u;
    ctx.save(); ctx.fillStyle = "#e8c66b"; ctx.strokeStyle = "#302b22"; ctx.lineWidth = u;
    ctx.beginPath(); ctx.moveTo(x - r, y - r * 0.3); ctx.lineTo(x, y - r); ctx.lineTo(x + r, y - r * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillRect(x - r, y + r * 0.7, r * 2, u);
    for (const dx of [-0.65, 0, 0.65]) ctx.fillRect(x + dx * r - u / 2, y - r * 0.2, u, r * 0.8);
    ctx.restore();
  }
  if (L.missiles) drawMissiles(ctx, s, u, now, effectRect, !!ui.globe);
  // Airfields: a runway strip with threshold bars and centreline, framed in the owner's colour.
  if (L.silos) for (const e of s.empires) {
    if (!e.alive || !e.airports?.length) continue;
    for (const cell of airportsOf(s, e.id)) {
      if (!visible(cell)) continue;
      const x = (cell % s.t.w) + 0.5, y = Math.floor(cell / s.t.w) + 0.5, hw = Math.max(8 * u, 1.6), hh = Math.max(2.6 * u, 0.55);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35);
      ctx.fillStyle = "#3a3d42"; ctx.strokeStyle = `rgb(${e.color.join(",")})`; ctx.lineWidth = 1.4 * u;
      ctx.beginPath(); ctx.rect(-hw, -hh, hw * 2, hh * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f2f2f2";
      for (const sx of [-1, 1]) for (const k of [-0.55, 0, 0.55]) ctx.fillRect(sx * hw * 0.86 - hw * 0.05, k * hh - hh * 0.12, hw * 0.1, hh * 0.24);
      for (const k of [-0.45, -0.15, 0.15, 0.45]) ctx.fillRect(k * hw - hw * 0.08, -hh * 0.08, hw * 0.16, hh * 0.16);
      ctx.restore();
    }
  }
  if (L.silos) for (const silo of s.missiles?.silos ?? []) {
    if (!visible(silo.cell)) continue;
    const x = (silo.cell % s.t.w) + 0.5, y = Math.floor(silo.cell / s.t.w) + 0.5, r = Math.max(5 * u, 1.2);
    ctx.save();
    const col = s.empires[silo.owner]?.color; ctx.fillStyle = col ? `rgb(${col.join(",")})` : "#888"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.2 * u;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f5f5f5"; ctx.beginPath(); ctx.moveTo(x, y - r * 0.75); ctx.lineTo(x + r * 0.35, y + r * 0.5); ctx.lineTo(x - r * 0.35, y + r * 0.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (L.missiles) drawIntercepts(ctx, s, u, now, effectRect);
  if (L.fronts && s.combatMode === "tokens") {
    drawTokenFronts(ctx, s, u, palette, visible, { x0, y0, x1, y1 });
    drawTokenDepots(ctx, s, view, u, palette, L.citySupplyText, visible);
    drawTokenConvoys(ctx, s, view, u, palette, unitFlag, visible, scratch.motion, now, scratch.motionSeen);
    ctx.save(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // The globe is zoomed out farther than the flat map, so keep counters readable there too.
    const detailed = view.scale >= 2 || (!!ui.globe && view.scale >= 0.35);
    const showNums = view.scale >= 2 || (!!ui.globe && view.scale >= 0.75);
    const r = (showNums ? 9 : detailed ? 7 : 4) * u;
    ctx.font = `bold ${7 * u}px system-ui`;
    const seen = scratch.seen; seen.clear();
    const tokenArmies = scratch.armies; tokenArmies.clear();
    for (const army of s.offensives) tokenArmies.set(army.id, army);
    // Defender pickets: hollow rings in the defender's colour.
    // Batched per colour: one fill + one stroke per country instead of per token.
    const rgb = scratch.rgb; rgb.clear();
    const colorOf = (id: number) => { let c = rgb.get(id); if (!c) { c = `rgb(${s.empires[id].color.join(",")})`; rgb.set(id, c); } return c; };
    const rings = scratch.rings;
    if (rings.size > 512) rings.clear(); // bound retained colours after repeated recolouring
    for (const cells of rings.values()) cells.length = 0;
    for (const g of s.tokens?.garrisons ?? []) {
      if (!visible(g.cell)) continue;
      const e = s.empires[g.empire]; if (!e?.alive) continue;
      const key = colorOf(g.empire); let list = rings.get(key); if (!list) rings.set(key, (list = []));
      list.push(g.cell);
    }
    ctx.fillStyle = palette.halo; ctx.lineWidth = 2 * u;
    for (const [col, cells] of rings) {
      if (!cells.length) continue;
      ctx.beginPath();
      for (const c of cells) { const gx = px(c), gy = py(c); ctx.moveTo(gx + r * 0.85, gy); ctx.arc(gx, gy, r * 0.85, 0, Math.PI * 2); }
      ctx.strokeStyle = col; ctx.fill(); ctx.stroke();
    }
    const far = scratch.far;
    if (far.size > 512) far.clear();
    for (const cells of far.values()) cells.length = 0;
    // Bound expensive flag/NATO sprites in crowded battles; the selected army stays detailed.
    const maxDetailedCounters = 30;
    let detailedCounters = 0;
    const vt = visualTick(s.tick, now), ease = glideAlpha(now);
    const cullPad = 6 + 60 * u, cullX0 = x0 - cullPad, cullX1 = x1 + cullPad, cullY0 = y0 - cullPad, cullY1 = y1 + cullPad;
    for (const d of s.tokens?.divisions ?? []) {
      const army = tokenArmies.get(d.army);
      const empire = s.empires[d.empire];
      if (!army || !empire?.alive) continue;
      // Far off screen: skip glide sampling and counter drawing entirely (ferries cross long distances, so they stay).
      if (!d.ferry && ui.selected !== army.id) {
        const cx = d.cell % t.w, cy = (d.cell / t.w) | 0;
        if (cx < cullX0 || cx > cullX1 || cy < cullY0 || cy > cullY1) continue;
      }
      // Ease toward the sim cell so columns glide instead of hopping.
      const f = d.ferry ? Math.min(1, Math.max(0, ((ui.online ? s.tick : vt) - d.ferry.start) / Math.max(1, d.ferry.eta - d.ferry.start))) : 0;
      const tx = d.ferry ? px(d.ferry.from) + (px(d.ferry.to) - px(d.ferry.from)) * f : px(d.cell);
      const ty = d.ferry ? py(d.ferry.from) + (py(d.ferry.to) - py(d.ferry.from)) * f : py(d.cell);
      let prev: { x: number; y: number };
      {
        const key = `d${d.id}`; scratch.motionSeen.add(key);
        prev = d.ferry ? scratch.motion.sample(key, s.tick, now, { x: tx, y: ty }) : scratch.motion.sampleGrid(key, s.tick, now, d.cell, t.w, d.route?.cells, d.route?.cursor);
      }
      tokenPos.set(d.id, prev); seen.add(d.id);
      const ready = combatReadiness(prev, d.id, now, d.fighting && !d.ferry && d.cell === d.goal && army.order !== "hold");
      const x = ready.x, y = ready.y;
      if (x * view.scale + view.ox < -15 || y * view.scale + view.oy < -15 || x * view.scale + view.ox > ctx.canvas.width / dpr + 15 || y * view.scale + view.oy > ctx.canvas.height / dpr + 15) continue;
      if (d.ferry) {
        // Temporary fleet hull under the counter.
        ctx.fillStyle = palette.label; ctx.beginPath();
        ctx.moveTo(x - r * 1.4, y + r * 0.6); ctx.lineTo(x + r * 1.4, y + r * 0.6); ctx.lineTo(x + r, y + r * 1.2); ctx.lineTo(x - r, y + r * 1.2); ctx.closePath(); ctx.fill();
      }
      const selected = ui.selected === army.id;
      if (!selected && (!detailed || detailedCounters >= maxDetailedCounters)) {
        const key = colorOf(d.empire); let list = far.get(key); if (!list) far.set(key, (list = []));
        list.push(x, y); continue;
      }
      if (!selected) detailedCounters++;
      ctx.fillStyle = colorOf(d.empire);
      if (selected) {
        drawTokenSupply(ctx, s, d.cell, u, palette);
        const gx = px(d.goal), gy = py(d.goal), length = Math.hypot(gx - x, gy - y);
        if (length > 2) {
          const dx = (gx - x) / length, dy = (gy - y) / length;
          const reach = Math.min(length, 35 * u), ex = x + dx * reach, ey = y + dy * reach;
          ctx.save(); ctx.strokeStyle = palette.label; ctx.globalAlpha = 0.65; ctx.lineWidth = u;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.moveTo(ex - dx * 4 * u - dy * 3 * u, ey - dy * 4 * u + dx * 3 * u); ctx.lineTo(ex, ey); ctx.lineTo(ex - dx * 4 * u + dy * 3 * u, ey - dy * 4 * u - dx * 3 * u); ctx.stroke(); ctx.restore();
        }
      }
      // Far away, plain national-colour counters are batched. Close in, every flag counter
      // carries a readable NATO infantry saltire or armour oval and its real division strength.
      const flag = unitFlag(d.empire, r * 2, r * 1.3);
      const k = Math.min(8, Math.max(1, Math.round((ctx.getTransform().a || 1) * 2) / 2));
      const pad = 2 * u, sw = r * 2 + pad * 2, sh = r * 1.3 + pad * 2;
      const face = sprite(`counter|${colorOf(d.empire)}|${d.kind}|${selected}|${r}|${u}|${k}|${palette.label}|${palette.halo}|${palette.capital}`, flag, sw, sh, k, c => {
        drawTacticalCounter(c, { x: r + pad, y: r * 0.65 + pad, r, u, color: colorOf(d.empire), flag, kind: d.kind, selected, colors: palette });
      });
      ctx.drawImage(face, x - r - pad, y - r * 0.65 - pad, sw, sh);
      ctx.fillStyle = d.supplied ? palette.capital : palette.occupied;
      ctx.fillRect(x - r, y + r * 0.65 + u, 2 * r * d.readiness, 2 * u);
      // Capital defenders: a small star above the token.
      if (d.role === "capital" && L.capitals !== false) {
        ctx.fillStyle = palette.capital; ctx.beginPath();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = (k % 2 ? 1.2 : 3) * u; ctx.lineTo(x + Math.cos(a) * rr, y - r - 3 * u + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
      }
      if (d.entrenchment > 0.2) { ctx.strokeStyle = palette.label; ctx.lineWidth = u; ctx.beginPath(); ctx.moveTo(x - r - 2 * u, y - r); ctx.lineTo(x - r - 2 * u, y + r); ctx.lineTo(x + r + 2 * u, y + r); ctx.lineTo(x + r + 2 * u, y - r); ctx.stroke(); }
      if (showNums) {
        const strength = d.strength || army.troops;
        const amount = formatTroops(strength);
        const text = `${d.weight < 1 ? "½ " : ""}${amount}${!d.supplied ? " · cut off" : d.recovering ? " · recovering" : ""}`;
        const k = Math.min(8, Math.max(1, Math.round((ctx.getTransform().a || 1) * 2) / 2));
        const font = ctx.font, tw = ctx.measureText(text).width + 4 * u, th = 12 * u;
        const label = sprite(`t|${text}|${font}|${u}|${k}|${palette.halo}|${palette.label}`, null, tw, th, k, (c) => {
          c.font = font; c.textAlign = "center"; c.textBaseline = "middle";
          c.strokeStyle = palette.halo; c.lineWidth = 2 * u; c.strokeText(text, tw / 2, th / 2);
          c.fillStyle = palette.label; c.fillText(text, tw / 2, th / 2);
        });
        ctx.drawImage(label, x - tw / 2, y - r - 5 * u - th / 2, tw, th);
      }
      if (army.order === "hold") { ctx.strokeStyle = palette.label; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.moveTo(x - r, y + r + 2 * u); ctx.lineTo(x + r, y + r + 2 * u); ctx.stroke(); }
      if (d.fighting) { ctx.strokeStyle = palette.occupied; ctx.lineWidth = 1 * u; ctx.beginPath(); ctx.arc(x, y, r + (1.5 + Math.sin(now / 130)) * u, 0, Math.PI * 2); ctx.stroke();
        const phase = (now / 500 + d.id * 0.37) % 1;
        ctx.globalAlpha = 1 - phase; ctx.fillStyle = palette.occupied; ctx.beginPath(); ctx.arc(x + (r + phase * 6 * u) * Math.cos(d.id), y + (r + phase * 6 * u) * Math.sin(d.id), (1 + phase * 2) * u, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    scratch.motion.retain(scratch.motionSeen);
    // Far-zoom counters: one fill per country, one shared outline pass.
    if (far.size) {
      const hw = r, hh = r * 0.65;
      for (const [col, xy] of far) {
        if (!xy.length) continue;
        ctx.fillStyle = col; ctx.beginPath();
        for (let i = 0; i < xy.length; i += 2) ctx.rect(xy[i] - hw, xy[i + 1] - hh, hw * 2, hh * 2);
        ctx.fill();
      }
      ctx.strokeStyle = palette.halo; ctx.lineWidth = u; ctx.beginPath();
      for (const xy of far.values()) for (let i = 0; i < xy.length; i += 2) ctx.rect(xy[i] - hw, xy[i + 1] - hh, hw * 2, hh * 2);
      ctx.stroke();
    }
    for (const id of tokenPos.keys()) if (!seen.has(id)) tokenPos.delete(id);
    ctx.restore();
  }
  // Forts: small dark ticks on fortified border cells.
  if (L.fronts && s.fort && view.scale > 1.5) {
    ctx.save(); ctx.strokeStyle = "rgba(20,20,20,0.75)"; ctx.lineWidth = 0.22; ctx.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const lv = s.fort[y * t.w + x]; if (!lv) continue; const d = lv > 1 ? 0.7 / (lv - 1) : 0; for (let k = 0; k < lv; k++) { const o = lv > 1 ? -0.35 + k * d : 0; ctx.moveTo(x + 0.15 + o, y + 0.85 + o); ctx.lineTo(x + 0.85 + o, y + 0.15 + o); } }
    ctx.stroke(); ctx.restore();
  }
  // Founded cities: small diamond markers, no name label.
  if (cityDots) for (const town of s.towns ?? []) {
    if (!effectVisible(effectRect, town.x, town.y, 4 * u)) continue;
    const r = 2.5 * u;
    ctx.save(); ctx.fillStyle = palette.label; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.lineWidth = 1.5 * u;
    ctx.beginPath(); ctx.moveTo(town.x, town.y - r); ctx.lineTo(town.x + r, town.y); ctx.lineTo(town.x, town.y + r); ctx.lineTo(town.x - r, town.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  if (L.fronts && s.combatMode === "flow" && s.flow.target !== null) {
    ctx.save(); ctx.globalAlpha = 0.55 + 0.35 * Math.sin(now / 220);
    ctx.strokeStyle = palette.label; ctx.lineWidth = 2 * u; ctx.beginPath();
    for (let k = 0; k < s.flow.count; k++) {
      const c = s.flow.border[k]; if (s.owner[c] !== 0) continue;
      const x = c % t.w, y = Math.floor(c / t.w), target = s.flow.target;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (x > 0 && s.owner[c - 1] === target) { ctx.moveTo(x, y); ctx.lineTo(x, y + 1); }
      if (x < t.w - 1 && s.owner[c + 1] === target) { ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, y + 1); }
      if (y > 0 && s.owner[c - t.w] === target) { ctx.moveTo(x, y); ctx.lineTo(x + 1, y); }
      if (y < t.h - 1 && s.owner[c + t.w] === target) { ctx.moveTo(x, y + 1); ctx.lineTo(x + 1, y + 1); }
    }
    ctx.stroke(); ctx.restore();
  }
  if (s.debug && t.bridges) {
    ctx.save(); ctx.strokeStyle = palette.bridgeEdge; ctx.lineWidth = 1.2 * u;
    ctx.fillStyle = palette.bridge; ctx.font = `${10 * u}px system-ui`;
    for (const b of t.bridges) {
      ctx.beginPath();
      b.cells.forEach((c, k) => (k ? ctx.lineTo(px(c), py(c)) : ctx.moveTo(px(c), py(c))));
      ctx.stroke();
      const mid = b.cells[b.cells.length >> 1];
      if (mid !== undefined) ctx.fillText(String(b.length), px(mid) + 2 * u, py(mid) - 2 * u);
    }
    ctx.restore();
  }
  if (L.fronts) for (const o of s.offensives) {
    if (o.beachhead && o.port !== undefined && o.port >= 0 && o.origin >= 0 && s.owner[o.origin] === o.from) {
      ctx.save(); ctx.strokeStyle = palette.label; ctx.globalAlpha = 0.45; ctx.lineWidth = u;
      ctx.setLineDash([2 * u, 4 * u]); ctx.beginPath(); ctx.moveTo(px(o.port), py(o.port)); ctx.lineTo(px(o.origin), py(o.origin)); ctx.stroke(); ctx.restore();
    }
    if (s.combatMode === "tokens") continue;
    const mine = o.from === 0;
    if (!mine && !s.debug && o.target !== 0) continue;
    const col = s.empires[o.from].color;
    const c = `rgb(${col[0]},${col[1]},${col[2]})`;
    const pulse = o.breakthrough > 0 ? 0.5 + 0.5 * Math.sin(now / 90) : 0;
    for (const f of o.fronts) {
      if (o.target < 0 && !s.debug) continue; // open-land expansion needs no front line
      // smooth front line: edges between attacker and front cells
      ctx.strokeStyle = o.breakthrough > 0 ? `rgba(255,236,150,${0.6 + 0.4 * pulse})` : "rgba(255,255,255,0.75)";
      ctx.lineWidth = (o.breakthrough > 0 ? 2.5 + 2 * pulse : 1.6) * u;
      ctx.beginPath();
      for (const cell of f.cells) {
        if (!visible(cell)) continue;
        const x = cell % t.w, y = (cell / t.w) | 0;
        if (x > 0 && s.owner[cell - 1] === o.from) { ctx.moveTo(x, y); ctx.lineTo(x, y + 1); }
        if (x < t.w - 1 && s.owner[cell + 1] === o.from) { ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, y + 1); }
        if (y > 0 && s.owner[cell - t.w] === o.from) { ctx.moveTo(x, y); ctx.lineTo(x + 1, y); }
        if (y < t.h - 1 && s.owner[cell + t.w] === o.from) { ctx.moveTo(x, y + 1); ctx.lineTo(x + 1, y + 1); }
      }
      ctx.stroke();
      if (o.target < 0 || f.width < 2) continue;
      if (s.debug) {
        ctx.fillStyle = "#fff";
        ctx.font = `${11 * u}px system-ui`;
        ctx.fillText(`${f.ratio.toFixed(1)}:1 w${f.width}`, f.cx + 2 * u, f.cy - 4 * u);
      }
    }
  }

  // Compact tactical dots. Routes/amounts appear only for the player's columns or debug.
  if (L.fronts) for (const f of s.fleets) {
    if (!f.path.length || f.troops < 0) continue;
    const head = Math.min(f.path.length - 1, f.pos), cell = f.path[head];
    if (!visible(cell)) continue;
    const col = s.empires[f.empire]?.color;
    if (!col) continue;
    const color = `rgb(${col.join(",")})`;
    const motionKey = `f${f.id}`; scratch.motionSeen.add(motionKey);
    const fp = ui.online ? scratch.motion.sampleGrid(motionKey, s.tick, now, cell, t.w, f.path, head) : { x: px(cell), y: py(cell) };
    const own = f.empire === 0 && !s.spectator;
    ctx.save();
    if (own || s.debug) {
      ctx.strokeStyle = color; ctx.globalAlpha = 0.22; ctx.lineWidth = u; ctx.setLineDash([3 * u, 5 * u]);
      ctx.beginPath();
      for (let k = head; k < f.path.length; k++) { const c = f.path[k]; if (k === head) ctx.moveTo(px(c), py(c)); else ctx.lineTo(px(c), py(c)); }
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    const sea = f.mode !== "land";
    if (sea) for (let k = 1; k <= 6 && head - k >= 0; k++) {
      const c = f.path[head - k];
      ctx.globalAlpha = (1 - k / 7) * 0.4; ctx.fillStyle = palette.halo;
      ctx.beginPath(); ctx.arc(px(c), py(c), (1.8 - k * 0.18) * u, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.2; ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(fp.x, fp.y, 6 * u, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = palette.halo; ctx.lineWidth = 1.2 * u;
    ctx.beginPath(); ctx.arc(fp.x, fp.y, (sea ? 3 : 4) * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (own || s.debug) curvedNumber(ctx, Math.round(f.troops), fp.x, fp.y - 12 * u, u, col, palette.halo);
    ctx.restore();
  }

  scratch.motion.retain(scratch.motionSeen);
  // War troop counts: soldiers on each side of every front, in the label font.
  // Positions glide smoothly and the arc is fixed so the numbers stay steady.
  const seen = new Set<number>();
  if (L.fronts) for (const o of s.offensives) {
    if (s.combatMode === "tokens") continue;
    if (o.target < 0 || !o.fronts.length) continue;
    const f = o.fronts[0];
    if (f.width < 2) continue;
    const d = s.empires[o.target];
    let anchor = f.cells[0], bd = Infinity;
    for (const cell of f.cells) {
      const dd = (px(cell) - f.cx) ** 2 + (py(cell) - f.cy) ** 2;
      if (dd < bd) { bd = dd; anchor = cell; }
    }
    seen.add(o.id);
    let lp = armyLabels.get(o.id);
    if (!lp) {
      lp = { x: px(anchor), y: py(anchor), dx: f.dirx, dy: f.diry, atk: o.troops, def: 0 };
      armyLabels.set(o.id, lp);
    }
    lp.x += (px(anchor) - lp.x) * 0.04;
    lp.y += (py(anchor) - lp.y) * 0.04;
    lp.dx += (f.dirx - lp.dx) * 0.04;
    lp.dy += (f.diry - lp.dy) * 0.04;
    const dl = Math.hypot(lp.dx, lp.dy) || 1;
    const ux = lp.dx / dl, uy = lp.dy / dl;
    const def =
      (d.troops * (1 - d.reserveShare) * f.width) / Math.max(1, d.cells) + (f.threat ? f.reserve * f.width : 0);
    lp.atk += (o.troops - lp.atk) * 0.15;
    lp.def += (def - lp.def) * 0.15;
    const off = 16 * u;
    const ax = lp.x - ux * off, ay = lp.y - uy * off;
    lp.hx = ax;
    lp.hy = ay;
    const selected = ui.selected === o.id;
    if (selected) {
      ctx.strokeStyle = palette.label;
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.arc(ax, ay, 15 * u, 0, Math.PI * 2); ctx.stroke();
    }
    curvedNumber(ctx, Math.round(lp.atk), ax, ay, u, s.empires[o.from].color, palette.halo);
    if (o.order === "hold") {
      ctx.fillStyle = palette.label;
      ctx.fillRect(ax - 7 * u, ay + 9 * u, 14 * u, 2 * u);
    }
    curvedNumber(ctx, Math.round(lp.def), lp.x + ux * off, lp.y + uy * off, u, d.color, palette.halo);
  }
  for (const id of armyLabels.keys()) if (!seen.has(id)) armyLabels.delete(id);

  // sea invade preview
  if (ui.port >= 0) {
    ctx.strokeStyle = "#ffd36b";
    ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(px(ui.port), py(ui.port), 5 * u, 0, Math.PI * 2); ctx.stroke();
  }
  if (ui.route) {
    ctx.setLineDash([5 * u, 4 * u]);
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = ui.route.risky ? "rgba(255,120,90,0.95)" : "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ui.route.path.forEach((c, k) => (k ? ctx.lineTo(px(c), py(c)) : ctx.moveTo(px(c), py(c))));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Cities remain at their geographic location even under foreign occupation.
  // Flow economy: every city is a bank drawn in its current owner's colour.
  if (cityDots && s.combatMode === "flow") {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const city of [...(L.capitals !== false ? s.capitalCities : []), ...s.importantCities.flat()]) {
      if (!city) continue;
      const cell = Math.floor(city.y) * s.t.w + Math.floor(city.x), o = s.owner[cell];
      if (o < 0 || !s.empires[o]) continue;
      const x = view.ox + city.x * view.scale + 7, y = view.oy + city.y * view.scale - 7;
      if (x < 0 || y < 0 || x > ctx.canvas.width / dpr || y > ctx.canvas.height / dpr) continue;
      const [r, g, b] = s.empires[o].color;
      ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.strokeStyle = palette.halo; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - 4, y - 1); ctx.lineTo(x, y - 4); ctx.lineTo(x + 4, y - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(x - 3.5, y, 7, 1); for (const dx of [-3, -0.5, 2]) ctx.fillRect(x + dx, y + 1, 1.2, 3); ctx.fillRect(x - 4, y + 4, 8, 1.2);
    }
  }
  if (ui.aim && ui.aim.cell >= 0 && ui.aim.cell < s.owner.length) {
    const x = px(ui.aim.cell), y = py(ui.aim.cell), reach = missileReach(s), nuclear = ui.aim.kind !== "single";
    const outer = nuclear ? reach.nukeBlastRadius : reach.blastRadius, pulse = 0.65 + 0.2 * Math.sin(now / 140);
    ctx.save(); ctx.strokeStyle = `rgba(255,80,50,${pulse})`; ctx.lineWidth = 1.5 * u; ctx.setLineDash([5 * u, 4 * u]);
    ctx.beginPath(); ctx.arc(x, y, outer, 0, Math.PI * 2); ctx.stroke();
    if (nuclear) { ctx.strokeStyle = "rgba(255,225,120,0.95)"; ctx.setLineDash([]); ctx.beginPath(); ctx.arc(x, y, reach.blastRadius, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const p of ui.pending ?? []) {
    const x = (p.cell % t.w + 0.5) * view.scale + view.ox, y = (Math.floor(p.cell / t.w) + 0.5) * view.scale + view.oy;
    const k = now ? ((now - p.at) % 700) / 700 : 0.5;
    ctx.save(); ctx.strokeStyle = palette.capital; ctx.lineWidth = 2;
    ctx.globalAlpha = 1 - k * 0.7; ctx.beginPath(); ctx.arc(x, y, 7 + k * 11, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { ctx.moveTo(x + dx * 8, y + dy * 8); ctx.lineTo(x + dx * 13, y + dy * 13); } ctx.stroke();
    ctx.font = "600 11px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    const text = p.label ?? (p.sea ? "Landing ordered" : "Attack ordered");
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 3; ctx.strokeText(text, x, y + 20); ctx.fillStyle = palette.label; ctx.fillText(text, x, y + 20);
    ctx.restore();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const showCityNames = L.cityNames && view.scale >= 1.55;
  ctx.font = '600 8px "Chakra Petch", system-ui, sans-serif';
  const occupiedLabels: { x: number; y: number; w: number; h: number }[] = [];
  if ((cityDots || showCityNames) && L.capitals !== false) for (const e of s.empires) {
    const c = s.capital[e.id], city = s.capitalCities[e.id];
    if (c < 0 || !city) continue;
    const x = view.ox + city.x * view.scale, y = view.oy + city.y * view.scale;
    if (x < 0 || y < 0 || x > ctx.canvas.width / dpr || y > ctx.canvas.height / dpr) continue;
    const occupied = s.owner[c] !== e.id;
    ctx.fillStyle = occupied ? palette.occupied : palette.capital;
    ctx.strokeStyle = palette.halo;
    ctx.lineWidth = 2;
    // Capitals use the prominent HOI-style star marker.
    if (cityDots) {
    ctx.save(); ctx.translate(x, y); ctx.beginPath();
    for (let point = 0; point < 10; point++) {
      const angle = -Math.PI / 2 + point * Math.PI / 5;
      const radius = point % 2 === 0 ? 4.2 : 1.9;
      const sx = Math.cos(angle) * radius, sy = Math.sin(angle) * radius;
      if (point === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    if (!showCityNames) continue;
    const text = city.name + (occupied ? " · occupied" : "");
    const width = ctx.measureText(text).width;
    const positions = [0, -14, 14, -28, 28];
    let labelY: number | undefined;
    for (const offset of positions) {
      const cy = y + offset;
      if (!occupiedLabels.some((r) => x + 7 < r.x + r.w && x + 7 + width > r.x && cy - 6 < r.y + r.h && cy + 6 > r.y)) { labelY = cy; break; }
    }
    if (labelY === undefined) continue;
    labelY ??= y;
    occupiedLabels.push({ x: x + 7, y: labelY - 6, w: width, h: 12 });
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 3;
    ctx.fillStyle = palette.label;
    ctx.strokeText(text, x + 7, labelY); ctx.fillText(text, x + 7, labelY);
  }
  if (cityDots || showCityNames) for (const e of s.empires) for (const city of s.importantCities[e.id] ?? []) {
    const x = view.ox + city.x * view.scale, y = view.oy + city.y * view.scale;
    if (x < 0 || y < 0 || x > ctx.canvas.width / dpr || y > ctx.canvas.height / dpr) continue;
    const occupied = s.owner[city.cell] !== e.id;
    ctx.fillStyle = occupied ? palette.occupied : palette.label;
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 1.5;
    if (cityDots) { ctx.fillRect(x - 2, y - 2, 4, 4); ctx.strokeRect(x - 2, y - 2, 4, 4); }
    if (!showCityNames) continue;
    const text = city.name + (occupied ? " · occupied" : "");
    const width = ctx.measureText(text).width;
    if (occupiedLabels.some((r) => x + 6 < r.x + r.w && x + 6 + width > r.x && y - 5 < r.y + r.h && y + 5 > r.y)) continue;
    occupiedLabels.push({ x: x + 6, y: y - 5, w: width, h: 10 });
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 2.5; ctx.fillStyle = palette.label;
    ctx.strokeText(text, x + 6, y); ctx.fillText(text, x + 6, y);
  }
  // Founded cities: name shown like other cities once zoomed in.
  if (showCityNames) for (const town of s.towns ?? []) {
    const x = view.ox + town.x * view.scale, y = view.oy + town.y * view.scale;
    if (x < 0 || y < 0 || x > ctx.canvas.width / dpr || y > ctx.canvas.height / dpr) continue;
    const width = ctx.measureText(town.name).width;
    if (occupiedLabels.some((r) => x + 6 < r.x + r.w && x + 6 + width > r.x && y - 5 < r.y + r.h && y + 5 > r.y)) continue;
    occupiedLabels.push({ x: x + 6, y: y - 5, w: width, h: 10 });
    ctx.strokeStyle = palette.halo; ctx.lineWidth = 2.5; ctx.fillStyle = palette.label;
    ctx.strokeText(town.name, x + 6, y); ctx.fillText(town.name, x + 6, y);
  }
  if (L.leaders) drawLeaders(ctx, s, view, dpr, palette, flagSrc ? unitFlag : null, ui.leader ?? null, now, ui.me);
  else leaderHits.length = 0;
}

export interface ArmyLabel { x: number; y: number; dx: number; dy: number; atk: number; def: number; hx?: number; hy?: number }
/** Smoothed army number positions (map cells), keyed by offensive id; hx/hy = attacker number. */
export const armyLabels = new Map<number, ArmyLabel>();

const ARC_R = 46; // fixed arc radius in screen px, so the curve never changes shape

function curvedNumber(
  ctx: CanvasRenderingContext2D,
  n: number,
  x: number,
  y: number,
  u: number,
  col: [number, number, number],
  halo: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.font = `600 13px "Chakra Petch", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.strokeStyle = halo;
  ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
  const txt = formatTroops(n);
  const ws = [...txt].map((ch) => ctx.measureText(ch).width);
  const wTot = ws.reduce((a, b) => a + b, 0);
  let cur = -wTot / 2;
  for (let i = 0; i < txt.length; i++) {
    const cx = cur + ws[i] / 2;
    const a = cx / ARC_R;
    ctx.save();
    ctx.translate(ARC_R * Math.sin(a), ARC_R - ARC_R * Math.cos(a));
    ctx.rotate(a);
    ctx.strokeText(txt[i], 0, 0);
    ctx.fillText(txt[i], 0, 0);
    ctx.restore();
    cur += ws[i];
  }
  ctx.restore();
}

function smoothPath(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}

/** Walks integer cells between two points (Bresenham). */
function stepCells(ax: number, ay: number, bx: number, by: number, fn: (x: number, y: number) => void) {
  let x = Math.floor(ax), y = Math.floor(ay);
  const x1 = Math.floor(bx), y1 = Math.floor(by);
  const dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y), sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1;
  let err = dx + dy;
  for (let n = 0; n < 4096; n++) {
    fn(x, y);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/** Crisp grid-snapped rivers and military-atlas hachured mountain chains. */
function drawMapLines(ctx: CanvasRenderingContext2D, lines: import("./rivers").MapLines, u: number) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  // Rivers are painted into the cell fill (riverPaint), matching the Atlantic map.
  void lines;
  // Mountains are drawn as a smooth light-to-dark height gradient in the cell fill.
  ctx.restore();
}
