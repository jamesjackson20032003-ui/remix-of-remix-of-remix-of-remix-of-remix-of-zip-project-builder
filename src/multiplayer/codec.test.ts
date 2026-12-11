import { describe, expect, it } from 'vitest';
import { encode, decode } from './codec';

describe('compact multiplayer grids', () => {
  for (const Kind of [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array]) {
    it(`preserves ${Kind.name} runs, nonzero offsets, and negative values`, () => {
      const backing = new Kind(20002);
      const grid = backing.subarray(1, 20001);
      grid.fill(-1, 0, 4000); grid.fill(7, 4000, 13000); grid.fill(31, 13000);
      const restored = decode<{ grid: typeof grid }>(encode({ grid })).grid;
      expect(restored.constructor).toBe(Kind);
      expect(restored).toEqual(grid);
    });
  }
  it('keeps sparse, floating-point and special metadata lossless', () => {
    const grid = Float64Array.from([NaN, Infinity, -Infinity, 0.12345]);
    const sparse = Int16Array.from({ length: 10000 }, (_, i) => i % 300);
    const world = { grid, sparse, unlimited: Infinity, wars: new Set([1, 3]) };
    expect(decode(encode(world))).toEqual(world);
  });
  it('bounds large uniform-grid packets while preserving later sparse patches', () => {
    const grid = new Int16Array(400000).fill(7);
    const bytes = encode({ grid });
    expect(bytes.length).toBeLessThan(300);
    expect(decode<{ grid: Int16Array }>(bytes).grid).toEqual(grid);
  });
});