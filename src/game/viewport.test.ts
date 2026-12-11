import { describe, expect, it } from "vitest";
import { FrameStats, clampView, effectVisible, labelCanvasDpr, maxZoom, rectContains, visibleCells } from "./viewport";
import { compose } from "./render";
import { createGame } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { COLOURS_ONLY } from "./displaySettings";

describe("free-roam camera", () => {
  it("lets a big map be dragged past its edges", () => {
    // 1000x1000 map at scale 1 on a 400x300 screen.
    expect(clampView({ scale: 1, ox: 50, oy: 80 }, 400, 300, 1000, 1000)).toEqual({ scale: 1, ox: 50, oy: 80 });
    expect(clampView({ scale: 1, ox: -700, oy: -800 }, 400, 300, 1000, 1000)).toEqual({ scale: 1, ox: -700, oy: -800 });
  });
  it("does not force a small map to the centre", () => {
    expect(clampView({ scale: 1, ox: -50, oy: 90 }, 400, 300, 200, 100)).toEqual({ scale: 1, ox: -50, oy: 90 });
  });
  it("always keeps a 64px sliver of the map on screen", () => {
    expect(clampView({ scale: 1, ox: 5000, oy: -5000 }, 400, 300, 1000, 1000)).toEqual({ scale: 1, ox: 336, oy: -936 });
  });
});

describe("off-screen culling", () => {
  it("keeps off-screen effects whose radius still overlaps the viewport", () => {
    const rect = { x0: 100, y0: 100, x1: 200, y1: 200 };
    expect(effectVisible(rect, 75, 150, 30)).toBe(true);
    expect(effectVisible(rect, 75, 150, 20)).toBe(false);
    expect(effectVisible(rect, 150, 230, 30)).toBe(true);
    expect(effectVisible(rect, 150, 231, 30)).toBe(false);
  });
  it("returns only the cells under the screen, clamped to the map", () => {
    // 2 px per cell, map panned 100 px left: screen 400x300 shows cells 50..250 x 0..150.
    expect(visibleCells({ scale: 2, ox: -100, oy: 0 }, 400, 300, 1000, 1000)).toEqual({ x0: 50, y0: 0, x1: 250, y1: 150 });
    // Zoomed out so the whole map fits: clamp to the map size.
    expect(visibleCells({ scale: 0.5, ox: 10, oy: 10 }, 400, 300, 200, 100)).toEqual({ x0: 0, y0: 0, x1: 200, y1: 100 });
  });
  it("adds the margin and returns null when the map is entirely off-screen", () => {
    expect(visibleCells({ scale: 1, ox: -10, oy: -10 }, 20, 20, 100, 100, 2)).toEqual({ x0: 8, y0: 8, x1: 32, y1: 32 });
    expect(visibleCells({ scale: 1, ox: 500, oy: 0 }, 400, 300, 100, 100)).toBeNull();
  });
  it("detects when a newly revealed area falls outside the last repainted rectangle", () => {
    const fresh = { x0: 0, y0: 0, x1: 100, y1: 100 };
    expect(rectContains(fresh, { x0: 10, y0: 10, x1: 90, y1: 90 })).toBe(true);
    expect(rectContains(fresh, { x0: 10, y0: 10, x1: 120, y1: 90 })).toBe(false);
    expect(rectContains(null, { x0: 0, y0: 0, x1: 1, y1: 1 })).toBe(false);
  });

  it("region painting matches a full paint inside the rectangle and leaves the rest untouched", () => {
    const w = 12, h = 8, n = w * h;
    const t: Terrain = {
      w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
      river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
      continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
    };
    const sc: Scenario = {
      id: "cull-test", name: "Cull test", map: { src: "", width: w, height: h },
      player: { name: "You", color: "#f5c542" }, empires: [], alliances: [],
      winShare: 0.7, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
    };
    const s = createGame(t, sc);
    for (let i = 0; i < n; i++) s.owner[i] = i % w < 6 ? 0 : -1;
    const base = new Uint8ClampedArray(n * 4).fill(90);
    const rivers = new Uint8Array(n);
    const full = { data: new Uint8ClampedArray(n * 4) } as ImageData;
    compose(s, base, rivers, full, "dark", "national", undefined, COLOURS_ONLY);
    const part = { data: new Uint8ClampedArray(n * 4).fill(7) } as ImageData;
    const region = { x0: 3, y0: 2, x1: 9, y1: 5 };
    compose(s, base, rivers, part, "dark", "national", undefined, COLOURS_ONLY, region);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4;
      const inside = x >= 3 && x < 9 && y >= 2 && y < 5;
      expect([...part.data.slice(j, j + 4)]).toEqual(inside ? [...full.data.slice(j, j + 4)] : [7, 7, 7, 7]);
    }
  });
});

describe("frame-rate measurement", () => {
  it("reports fps, worst frame and jank share over the rolling window", () => {
    const st = new FrameStats(4);
    for (const ms of [16, 16, 16, 50]) st.frame(ms, { paint: 2 });
    const r = st.report();
    expect(r.avgMs).toBe(24.5);
    expect(r.fps).toBeCloseTo(1000 / 24.5);
    expect(r.worstMs).toBe(50);
    expect(r.jank).toBe(0.25);
    expect(r.phases["paint"]).toBe(2);
    st.frame(16); // oldest frame drops out of the 4-frame window
    expect(st.report().avgMs).toBe(24.5);
    st.frame(16);
    expect(st.report().avgMs).toBe(24.5);
    st.frame(16);
    expect(st.report().worstMs).toBe(50);
    st.frame(16);
    expect(st.report().worstMs).toBe(16);
  });
});

describe("labelCanvasDpr", () => {
  it("matches a 3x phone screen", () => { expect(labelCanvasDpr(3, 430, 672)).toBe(3); });
  it("never goes above 3x", () => { expect(labelCanvasDpr(4, 430, 672)).toBe(3); });
  it("never drops below 1x", () => { expect(labelCanvasDpr(0.5, 1280, 800)).toBe(1); });
  it("caps very large screens near 8 million pixels", () => {
    const d = labelCanvasDpr(2, 2560, 1440);
    expect(d).toBeLessThan(2);
    expect(Math.round(2560 * 1440 * d * d)).toBeLessThanOrEqual(8_000_000);
  });
});

describe("closest zoom", () => {
  it("zooms in to 60x fit on standard and smaller maps", () => {
    expect(maxZoom(0.5, 1_280_000)).toBeCloseTo(30);
    expect(maxZoom(0.5, 640_000)).toBeCloseTo(30);
  });
  it("allows proportionally closer zoom on a 20x map (10x the standard cells)", () => {
    expect(maxZoom(0.5, 12_800_000)).toBeCloseTo(30 * Math.sqrt(10));
  });
});
