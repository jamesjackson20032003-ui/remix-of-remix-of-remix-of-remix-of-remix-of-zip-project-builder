import { describe, expect, it } from "vitest";
import { BUILDING_RANGES, BUILDING_CAPS, TREE_RANGES, TREE_CAPS, CELL_M, EYE, LOT, MIN_LAND_Y, WATER_Y, SWIM_Y, WALK_FAR, GROUND_EXTENT, HORIZON_START, HORIZON_END, WalkSampler, viewStep, buildingTier, blockHeight, groundAxis, groundSurface } from "./walkWorld";
import type { Terrain } from "./terrain";
import type { GameState } from "./state";

// 6x4 map: left half sea, right half land owned by "Testland".
function world() {
  const w = 6, h = 4, terrain = new Uint8Array(w * h), owner = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 3; x < w; x++) { terrain[y * w + x] = 1; owner[y * w + x] = 0; }
  const t = { w, h, terrain, biome: new Uint8Array(w * h), landCount: 12 } as unknown as Terrain;
  const s = { owner, empires: [{ name: "Testland" }] } as unknown as GameState;
  return new WalkSampler(t, s);
}

describe("walk mode ground", () => {
  it("uses 20 metres per cell for one quarter of the previous walkable area", () => {
    expect(CELL_M).toBe(20);
    const wk = world();
    expect(wk.w * CELL_M).toBe(120);
    expect(wk.h * CELL_M).toBe(80);
    expect((wk.w * CELL_M * wk.h * CELL_M) / (wk.w * 40 * wk.h * 40)).toBe(0.25);
    expect(wk.spawn(1.5, 2)).toEqual({ x: 30, z: 40 });
    expect(wk.cellAt(90, 40)).toBe(16);
  });
  it("keeps land above water and leaves sea below it", () => {
    const wk = world();
    for (let z = 1.5 * CELL_M; z <= 2.5 * CELL_M; z += 4) for (let x = 3.5 * CELL_M; x <= 5 * CELL_M; x += 4) expect(wk.height(x, z)).toBeGreaterThanOrEqual(MIN_LAND_Y);
    expect(MIN_LAND_Y).toBe(1.8);
    expect(WATER_Y).toBe(-0.2);
    expect(wk.height(1.5 * CELL_M, 2 * CELL_M)).toBeLessThan(WATER_Y);
  });
  it("uses shared monotonic terrain vertices from close detail to the horizon", () => {
    const xs = groundAxis(1000, 4);
    expect(xs).toHaveLength(145);
    expect(xs[0]).toBeCloseTo(-13000);
    expect(xs[144]).toBeCloseTo(15000);
    expect(xs[25] - xs[24]).toBe(4);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
  });
  it("renders sea at one fixed height across camera recenters and detail levels", () => {
    const wk = world();
    for (const step of [4, 8, 16, 32, 64]) for (const center of [-1000, 0, 1000]) {
      const xs = groundAxis(center, step), zs = groundAxis(center, step);
      const heights = zs.flatMap((z) => xs.map((x) => wk.surfaceHeight(x, z)));
      expect(groundSurface(-2000, -2000, xs, zs, heights)).toBeCloseTo(-0.2);
      expect(heights.every((h) => h >= WATER_Y)).toBe(true);
    }
    expect(wk.surfaceHeight(30, 40)).toBe(-0.2);
    expect(wk.height(30, 40)).toBe(-5);
    expect(wk.footing(30, 40)).toBe(SWIM_Y);
    expect(wk.surfaceHeight(90, 40)).toBe(wk.height(90, 40));
  });
  it("covers the camera horizon even before a high-flight terrain recenter", () => {
    for (const step of [4, 8, 16, 32, 64]) {
      const xs = groundAxis(0, step);
      const edge = xs[xs.length - 1];
      if (edge === undefined) throw new Error("Missing terrain edge");
      expect(edge - step * 40).toBeGreaterThan(WALK_FAR);
    }
    expect(GROUND_EXTENT).toBe(14000);
    expect(WALK_FAR).toBe(10000);
    expect(HORIZON_START).toBeGreaterThanOrEqual(7000);
    expect(HORIZON_END).toBeLessThan(WALK_FAR);
  });
  it("places foundations on rendered triangles, not a different height field", () => {
    expect(groundSurface(0.25, 0.25, [0, 1], [0, 1], [0, 4, 8, 20])).toBe(3);
    expect(groundSurface(0.75, 0.75, [0, 1], [0, 1], [0, 4, 8, 20])).toBe(13);
  });
  it("keeps detail stable inside the thirty-metre transition buffer", () => {
    expect(buildingTier(1229, 0)).toBe(0);
    expect(buildingTier(1231, 0)).toBe(1);
    expect(buildingTier(1171, 1)).toBe(1);
    expect(buildingTier(1169, 1)).toBe(0);
    expect(buildingTier(3529, 1)).toBe(1);
    expect(buildingTier(3531, 1)).toBe(2);
  });
  it("keeps city ground and lot positions fixed across focus and detail changes", () => {
    const w = 150, h = 150, centre = 75.5 * CELL_M;
    const t = { w, h, terrain: new Uint8Array(w * h).fill(1), biome: new Uint8Array(w * h), landCount: w * h,
      capitalCities: [{ x: 75, y: 75, name: "Test City" }] } as unknown as Terrain;
    const s = { owner: new Int16Array(w * h), empires: [{ name: "Testland" }] } as unknown as GameState;
    const wk = new WalkSampler(t, s), height = wk.height(centre + 40, centre + 40);
    wk.focus(centre, centre);
    const near = wk.buildingBlocks(centre, centre, [2000, 2000, 2000]);
    wk.focus(0, 0);
    expect(wk.height(centre + 40, centre + 40)).toBe(height);
    wk.focus(centre + 5000, centre);
    const far = wk.buildingBlocks(centre + 5000, centre, [2000, 2000, 2000]);
    const close = near.find((b) => b.tier === 0);
    expect(close).toBeDefined();
    if (!close) throw new Error("Missing nearby lot");
    const distant = far.find((b) => b.x === close.x && b.z === close.z);
    expect(distant).toEqual({ ...close, tier: 2 });
    expect(close.x % LOT).toBe(LOT / 2);
    expect(close.width).toBe(10.5);
  });
  it("keeps detailed buildings near and blocky cities visible through 7 km", () => {
    expect(buildingTier(1199)).toBe(0);
    expect(buildingTier(1200)).toBe(1);
    expect(buildingTier(3499)).toBe(1);
    expect(buildingTier(3500)).toBe(2);
    expect(buildingTier(7000)).toBe(2);
    expect(buildingTier(7001)).toBe(-1);
  });
  it("shares a 7 km scenery reach and a 4000-building instance budget", () => {
    expect(BUILDING_RANGES).toEqual([1200, 3500, 7000]);
    expect(TREE_RANGES).toEqual([1200, 3500, 7000]);
    expect(BUILDING_CAPS.reduce((sum, n) => sum + n, 0)).toBe(4000);
    expect(TREE_CAPS).toEqual([1400, 1000]);
  });
  it("retains the tallest lot in both medium and distant blocks", () => {
    expect(blockHeight(0, 0, 3, (x, z) => x === 2 && z === 1 ? 42 : 0)).toBe(42);
    expect(blockHeight(0, 0, 8, (x, z) => x === 7 && z === 7 ? 54 : 4)).toBe(54);
  });
  it("loads real city lots at all three distances without exceeding instance caps", () => {
    const w = 150, h = 150;
    const t = { w, h, terrain: new Uint8Array(w * h).fill(1), biome: new Uint8Array(w * h), landCount: w * h,
      capitalCities: [{ x: 75, y: 75, name: "Test City" }] } as unknown as Terrain;
    const s = { owner: new Int16Array(w * h), empires: [{ name: "Testland" }] } as unknown as GameState;
    const wk = new WalkSampler(t, s), centre = 75.5 * CELL_M;
    for (const [distance, tier] of [[0, 0], [2000, 1], [6500, 2]]) {
      wk.focus(centre + distance, centre);
      const blocks = wk.buildingBlocks(centre + distance, centre, [12, 10, 8]);
      const selected = blocks.filter((b) => b.tier === tier);
      expect(selected.length).toBeGreaterThan(0);
      expect(selected.length).toBeLessThanOrEqual([12, 10, 8][tier]);
      expect(selected.every((b) => b.height > 0)).toBe(true);
    }
  });
  it("lets you stand on land but not walk into the sea", () => {
    const wk = world();
    expect(wk.canStand(4.5 * CELL_M, 2 * CELL_M)).toBe(true);
    expect(wk.canStand(1.5 * CELL_M, 2 * CELL_M)).toBe(false);
    expect(wk.height(1.5 * CELL_M, 2 * CELL_M)).toBeLessThan(0);
  });
  it("starts you on the nearest dry land when the view is over water", () => {
    const wk = world(), p = wk.nearestLand(0, 2);
    expect(wk.canStand(p.x, p.z)).toBe(true);
    expect(wk.describe(p.x, p.z)).toContain("Testland");
  });
  it("lets the player wade and swim through water with eyes above the surface", () => {
    const wk = world(), x = 1.5 * CELL_M, z = 2 * CELL_M;
    expect(wk.canTraverse(x, z)).toBe(true);
    expect(wk.footing(x, z)).toBe(SWIM_Y);
    expect(wk.footing(x, z) + EYE).toBeGreaterThan(0);
    expect(wk.describe(x, z)).toBe("Open water");
  });
  it("lands exactly where chosen, even on water, and stays inside the map", () => {
    const wk = world(), p = wk.spawn(1.5, 2);
    expect(p).toEqual({ x: 1.5 * CELL_M, z: 2 * CELL_M });
    const q = wk.spawn(-50, 900);
    expect(q.x).toBeGreaterThan(0);
    expect(q.z).toBeLessThan(4 * CELL_M);
  });
  it("shows more of the world, in coarser detail, the higher you fly", () => {
    expect(viewStep(0)).toBe(4);
    expect(viewStep(2000)).toBeGreaterThan(viewStep(200));
  });
});
