import { biomeAt, buildTroopField, devastationAt } from "./demographics";
import { populatedLand, populationDisplayField, stippleNoise, populationHeat } from "./populationField";
import { biomeGrid, BIOME_NAMES, BIOME_RGB } from "./biomes";
import type { GameState } from "./state";
import { LAND } from "./terrain";
import type { CellRect } from "./viewport";

interface PopulationDetail {
  rivers: Uint8Array | null;
  shade: Float32Array | null;
  politicalUnderlay?: boolean;
  viewport?: CellRect;
}

interface PopCache {
  canvas: HTMLCanvasElement;
  field: Float32Array;
  tmp: Float32Array;
  troops: Float32Array;
  reference: number;
  revision: number;
  refreshed: number;
  rivers: Uint8Array | null;
  shade: Float32Array | null;
  palette: number[][] | null;
  inkColor: string;
  noise: Float32Array;
  impactRevision: number;
}

interface BiomeCache {
  canvas: HTMLCanvasElement;
  texVersion: number;
}

// Cached rasters shared by CPU/GPU map display: no full scan per frame.
const popCaches = new WeakMap<object, PopCache>();
const biomeCaches = new WeakMap<object, BiomeCache>();

/** Transparent wilderness and a blue–cyan–green–yellow–red density ramp. */
export function drawPopulation(ctx: CanvasRenderingContext2D, s: GameState, _now: number, detail: PopulationDetail = { rivers: null, shade: null }) {
  calibrateBiomes(s);
  const now = performance.now(); // still refreshes when paused or reduced motion is enabled
  const d = s.demography;
  if (!d) return;
  let cached = popCaches.get(d);
  if (!cached) {
    const scale = Math.max(1, Math.min(1.5, 900 / s.t.w));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(s.t.w * scale); canvas.height = Math.round(s.t.h * scale);
    const samples: number[] = [], stride = Math.max(1, Math.floor(s.owner.length / 8192));
    for (let c = 0; c < s.owner.length; c += stride) {
      const v = d.baseline[c] ?? 0;
      if (populatedLand(s, c) && v > 0) samples.push(v);
    }
    samples.sort((a, b) => a - b);
    cached = {
      canvas, field: new Float32Array(s.owner.length), tmp: new Float32Array(s.owner.length), troops: new Float32Array(s.owner.length),
      reference: samples[Math.floor(samples.length * 0.98)] ?? 1,
      revision: -1, refreshed: -Infinity, rivers: null, shade: null, palette: null, inkColor: "",
      noise: Float32Array.from({ length: canvas.width * canvas.height }, (_, i) => stippleNoise(i % canvas.width, Math.floor(i / canvas.width))), impactRevision: -1,
    };
    popCaches.set(d, cached);
  }
  // Periodic refresh also catches ownership-only changes, country switches, and moving armies.
  const refreshMs = Math.min(1200, Math.max(450, s.owner.length / 5000));
  if (cached.revision < 0 || cached.impactRevision !== (d.impactRevision ?? 0) || cached.rivers !== detail.rivers || cached.shade !== detail.shade || (cached.revision !== d.revision && now - cached.refreshed >= refreshMs) ) {
    const painter = cached.canvas.getContext("2d");
    if (!painter) return;
    populationDisplayField(s, buildTroopField(s, cached.troops), cached.field, cached.tmp);
    if (!cached.palette) {
      const css = getComputedStyle(document.documentElement);
      cached.inkColor = css.getPropertyValue("--density-ink").trim();
      cached.palette = ["--density-0", "--density-1", "--density-2", "--density-3", "--density-4", "--density-ink"].map((name) => {
        painter.clearRect(0, 0, 1, 1);
        painter.fillStyle = css.getPropertyValue(name).trim();
        painter.fillRect(0, 0, 1, 1);
        return Array.from(painter.getImageData(0, 0, 1, 1).data);
      });
    }
    const palette = cached.palette, ink = palette[5] ?? [0, 0, 0];
    const { width: rw, height: rh } = cached.canvas;
    const image = painter.createImageData(rw, rh);
    const sx = s.t.w / rw, sy = s.t.h / rh, W = s.t.w, field = cached.field, ref = Math.max(1e-9, cached.reference);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const fx = (x + 0.5) * sx - 0.5, fy = (y + 0.5) * sy - 0.5;
      const gx = Math.min(W - 1, Math.max(0, Math.round(fx))), gy = Math.min(s.t.h - 1, Math.max(0, Math.round(fy)));
      const c = gy * W + gx;
      // Empty land stays transparent so terrain and political borders remain visible.
      if (!populatedLand(s, c)) continue;
      const idx = (y * rw + x) * 4;
      const scar = devastationAt(s,c), n = cached.noise[y*rw+x] ?? 1;
      // Continuous geography-only density with cached stipples: raster texture is not thousands of animated objects.
      const v = (field[c] ?? 0)*(1-scar)**2;
      if (v <= 0) continue;
      const f = populationHeat(v, ref);
      const dot = n < (0.015+f*0.65)*(1-scar);
      const k = f*4, lo = Math.floor(k), mix = k-lo, a = palette[lo], b = palette[lo+1];
      const shade = Math.max(0.72, Math.min(1.08, detail.shade?.[c] ?? 1));
      for (let j = 0; j < 3; j++) {
        const color = (a?.[j] ?? ink[j] ?? 0)*(1-mix)+(b?.[j] ?? ink[j] ?? 0)*mix;
        image.data[idx+j] = color*shade;
      }
      image.data[idx+3] = detail.rivers?.[c] ? 65 : Math.min(245, Math.round(65+f*180+(dot ? 10 : 0)));
    }
    painter.putImageData(image, 0, 0);
    cached.revision = d.revision; cached.refreshed = now;
    cached.impactRevision = d.impactRevision ?? 0;
    cached.rivers = detail.rivers; cached.shade = detail.shade;
  }
  ctx.save();
  // Nearest sampling keeps the engraving crisp and prevents colour bleeding across the land mask.
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = detail.politicalUnderlay ? 0.62 : 1;
  ctx.drawImage(cached.canvas, 0, 0, s.t.w, s.t.h);
  ctx.globalAlpha = 1;
  // Animated civilian stipples follow short curved local hops, never long straight arrows.
  ctx.fillStyle = cached.inkColor;
  // Four age buckets batch all visible dots into at most four canvas fills.
  const dots: number[][] = [[], [], [], []];
  const movements = d.movements ?? [];
  let drawn = 0;
  for (let i = movements.length - 1; i >= 0 && drawn < 120; i--) {
    const m = movements[i];
    if (!m) continue;
    if (s.tick - m.tick > 20 || m.amount < cached.reference * 0.0002) continue;
    const ax=m.from%s.t.w+0.5, ay=Math.floor(m.from/s.t.w)+0.5, bx=m.to%s.t.w+0.5, by=Math.floor(m.to/s.t.w)+0.5;
    const rect = detail.viewport;
    if (rect && (Math.max(ax,bx) < rect.x0 - 1 || Math.min(ax,bx) > rect.x1 + 1 || Math.max(ay,by) < rect.y0 - 1 || Math.min(ay,by) > rect.y1 + 1)) continue;
    const phase = s.phase === "play" ? (_now/650 + stippleNoise(m.from,m.to))%1 : 0.5;
    const bend=(stippleNoise(m.to,m.from)-0.5)*0.35;
    const x=ax+(bx-ax)*phase-(by-ay)*Math.sin(Math.PI*phase)*bend;
    const y=ay+(by-ay)*phase+(bx-ax)*Math.sin(Math.PI*phase)*bend;
    const bucket = Math.min(3, Math.max(0, Math.floor((s.tick - m.tick) / 6)));
    dots[bucket]?.push(x,y);
    drawn++;
  }
  for (let bucket = 0; bucket < dots.length; bucket++) {
    const points = dots[bucket];
    if (!points?.length) continue;
    ctx.globalAlpha = (1 - bucket / 4) * 0.8;
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i], y = points[i + 1];
      if (x === undefined || y === undefined) continue;
      ctx.moveTo(x + 0.22, y);
      ctx.arc(x,y,0.22,0,Math.PI*2);
    }
    ctx.fill();
  }
  ctx.restore();
}

/** Compatibility helper: nearest categorical reference colour, never latitude guessing. */
export function classifyBiomeRgb(r: number, g: number, b: number, _lat: number): number {
  let best = 0, distance = Infinity;
  BIOME_RGB.forEach((color, id) => {
    const d = (r-color[0])**2 + (g-color[1])**2 + (b-color[2])**2;
    if (d < distance) { best = id; distance = d; }
  });
  return best;
}
/** Geography is initialized before population weights; rendering never recalibrates it. */
export function calibrateBiomes(s: GameState) {
  const d = s.demography;
  if (d && d.biome !== biomeGrid(s.t)) { d.biome = biomeGrid(s.t); d.revision++; }
}

export function drawBiomes(ctx: CanvasRenderingContext2D, s: GameState, shade: Float32Array | null = null, politicalUnderlay = false) {
  const key = s.demography ?? s.t;
  calibrateBiomes(s);
  const targetVersion = shade ? 4 : 3;
  let entry = biomeCaches.get(key);
  if (!entry || entry.texVersion !== targetVersion) {
    const { w: rw, h: rh } = s.t;
    const canvas = document.createElement("canvas"); canvas.width = rw; canvas.height = rh;
    const painter = canvas.getContext("2d");
    if (!painter) return;
    const image = painter.createImageData(rw, rh);
    {
      const css = getComputedStyle(document.documentElement);
      const readRgb = (prop: string, fallback: string) => {
        painter.fillStyle = css.getPropertyValue(prop).trim() || fallback;
        painter.fillRect(0, 0, 1, 1);
        return Array.from(painter.getImageData(0, 0, 1, 1).data);
      };
      const palette = Array.from({ length: BIOME_NAMES.length }, (_, i) => readRgb(`--biome-${i}`, "#88cf48"));
      const biomes = s.demography?.biome;
      const len = biomes ? biomes.length : s.t.terrain.length;
      for (let c = 0; c < len; c++) {
        if (s.t.terrain[c] !== LAND || s.t.bridge?.[c]) continue;
        const b = biomes ? (biomes[c] ?? 0) : biomeAt(s.t, c);
        const col = palette[b] ?? palette[0];
        // Flat categorical colour per cell keeps biome edges crisp (no neighbour blending).
        for (let j = 0; j < 3; j++) image.data[c*4+j] = (col?.[j] ?? 0) * (shade?.[c] ?? 1);
        image.data[c * 4 + 3] = 245;
      }
    }
    painter.putImageData(image, 0, 0);
    entry = { canvas, texVersion: targetVersion };
    biomeCaches.set(key, entry);
  }
  ctx.save();
  // Nearest sampling: biome pixels stay crisp when the map is zoomed.
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = politicalUnderlay ? 0.7 : 1;
  ctx.drawImage(entry.canvas, 0, 0, s.t.w, s.t.h);
  ctx.restore();
}