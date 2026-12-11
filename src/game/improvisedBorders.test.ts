import { describe, expect, it } from "vitest";
import { textureImprovisedBorders } from "./improvisedBorders";

const grid = () => Int16Array.from({ length: 10000 }, (_, i) => i % 100 < 50 ? 0 : 1);
const land = new Uint8Array(10000).fill(1);
describe("improvised border texture", () => {
  it("gives straight tribal partitions pointed, seed-specific outlines", () => {
    const a = grid(), b = grid(), repeat = grid();
    const names = ["West African Tribes", "Saharan Tribes"];
    textureImprovisedBorders(a, land, 100, 100, names, 42);
    textureImprovisedBorders(b, land, 100, 100, names, 99);
    textureImprovisedBorders(repeat, land, 100, 100, names, 42);
    expect(a).toEqual(repeat);
    expect(a).not.toEqual(grid());
    expect(a).not.toEqual(b);
  });
  it("preserves countries, surveyed colonial lines and improved tribe polygons", () => {
    for (const [names, protectedIds] of [
      [["British Empire", "Spanish Empire"], []],
      [["West African Tribes", "Mali Empire"], []],
      [["West African Tribes", "Saharan Tribes"], [0]],
    ] as [string[], number[]][]) {
      const a = grid();
      textureImprovisedBorders(a, land, 100, 100, names, 42, protectedIds);
      expect(a).toEqual(grid());
    }
  });
  it("irregularizes only the designated 1812 enclave and never changes water", () => {
    const a = grid(), water = land.slice();
    water.fill(0, 0, 100);
    textureImprovisedBorders(a, water, 100, 100, ["United States", "Tecumseh's Confederacy"], 42, [], [0, 1]);
    expect(a).not.toEqual(grid());
    expect(a.slice(0, 100)).toEqual(grid().slice(0, 100));
  });
});