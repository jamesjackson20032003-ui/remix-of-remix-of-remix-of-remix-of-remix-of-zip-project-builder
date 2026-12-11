import { describe, expect, it } from "vitest";
import { dirtyTiles, elevation, packPixel } from "./topography";
import { LAND, SEA, type Terrain } from "./terrain";

describe("shared visual terrain", () => {
  it("generates cached relief without changing terrain or combat mountain heights", () => {
    const t = { w: 4, h: 3, terrain: new Uint8Array(12).fill(LAND), landDist: new Uint16Array(12).fill(10), mountain: new Uint8Array(12), bridge: new Uint8Array(12) } as Terrain;
    if (!t.bridge || !t.mountain) throw new Error("Missing fixture arrays");
    t.terrain[0] = SEA; t.bridge[1] = 1; t.mountain[6] = 255;
    const before = t.terrain.slice(), mountains = t.mountain.slice();
    const heights = elevation(t);
    expect(heights[0]).toBe(0); expect(heights[1]).toBe(0); expect(heights[6]).toBe(1);
    expect(heights[5]).toBeGreaterThan(0); expect(elevation(t)).toBe(heights);
    expect(t.terrain).toEqual(before); expect(t.mountain).toEqual(mountains);
  });
  it("uploads only the changed tiles, deduplicating cells and clipping edge tiles", () => {
    expect(dirtyTiles([0, 1, 99, 9999], 100, 100)).toEqual([{ x: 0, y: 0, w: 32, h: 32 }, { x: 96, y: 0, w: 4, h: 32 }, { x: 96, y: 96, w: 4, h: 4 }]);
    expect(dirtyTiles([], 100, 100)).toEqual([]);
  });
  it("merges adjacent dirty tiles into one upload rectangle", () => {
    const cells = [];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) cells.push(y * 96 + x);
    expect(dirtyTiles(cells, 96, 64)).toEqual([{ x: 0, y: 0, w: 96, h: 64 }]);
  });
  it("writes opaque pixel channels in native byte order", () => {
    expect([...new Uint8Array(new Uint32Array([packPixel(-10, 128, 300)]).buffer)]).toEqual([0, 128, 255, 255]);
  });
});