import { describe, expect, it } from "vitest";
import { MAP_SCALE_MAX, distanceScale, mapGridSize, parseMapScale } from "./mapSize";

const cells = (g: { w: number; h: number }) => g.w * g.h;

describe("map grid sizing", () => {
  it("gives Dark Ages Europe and 1939 Europe the same cell count at 1x", () => {
    const dark = mapGridSize(1200, 1250, 1);
    const ww2 = mapGridSize(570, 760, 1);
    expect(Math.abs(cells(dark) - cells(ww2)) / cells(ww2)).toBeLessThan(0.01);
  });

  it("2x uses double the cells of 1x", () => {
    expect(cells(mapGridSize(800, 760, 2)) / cells(mapGridSize(800, 760, 1))).toBeCloseTo(2, 1);
  });

  it("the largest size is 20x", () => {
    expect(MAP_SCALE_MAX).toBe(20);
    expect(cells(mapGridSize(800, 760, 20)) / cells(mapGridSize(800, 760, 1))).toBeCloseTo(20, 0);
  });

  it("sizes above 20x are treated as 20x", () => {
    expect(mapGridSize(800, 760, 50)).toEqual(mapGridSize(800, 760, 20));
  });

  it("never exceeds 4096 cells on a side", () => {
    for (const [w, h] of [[570, 760], [1200, 700], [1200, 1250], [2000, 400], [300, 1800]] as const) {
      const g = mapGridSize(w, h, 20);
      expect(g.w).toBeLessThanOrEqual(4096);
      expect(g.h).toBeLessThanOrEqual(4096);
    }
  });

  it("keeps each map's shape", () => {
    const g = mapGridSize(1200, 700, 7);
    expect(g.w / g.h).toBeCloseTo(1200 / 700, 2);
  });

  it("reads saved sizes, old detail names, and falls back to 2x", () => {
    expect(parseMapScale("12")).toBe(12);
    expect(parseMapScale("25")).toBe(20);
    expect(parseMapScale("0")).toBe(1);
    expect(parseMapScale(null, "ultra")).toBe(4);
    expect(parseMapScale(null, "smooth")).toBe(1);
    expect(parseMapScale(null)).toBe(2);
    expect(parseMapScale("junk", "4x")).toBe(2);
  });
});

describe("travel distance scale", () => {
  it("is 1 at the default 2x size and on smaller maps", () => {
    const def = mapGridSize(1000, 800, 2);
    expect(distanceScale(def.w, def.h)).toBeCloseTo(1, 2);
    const small = mapGridSize(1000, 800, 1);
    expect(distanceScale(small.w, small.h)).toBe(1);
  });
  it("grows with the square root of the map area, so a 20x map moves things about 3.2x more cells per tick", () => {
    const big = mapGridSize(1000, 800, 20);
    expect(distanceScale(big.w, big.h)).toBeCloseTo(Math.sqrt(10), 1);
  });
});
