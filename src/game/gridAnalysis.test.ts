import { describe, expect, it } from "vitest";
import { labelsFromGrid, supplyFromGrid } from "./gridAnalysis";
import { applyCitySupply } from "./capitalBattles";
import type { GameState } from "./state";

const w = 10, h = 4, n = w * h;
// Country 0 holds columns 0-3 plus an isolated pocket at column 8; country 1 holds the rest.
function grid() {
  const owner = new Int16Array(n);
  for (let c = 0; c < n; c++) owner[c] = c % w < 4 ? 0 : 1;
  owner[1 * w + 8] = 0;
  return owner;
}
const none = new Int32Array(0);

describe("background grid scans", () => {
  it("marks a pocket cut off from the main region as unsupplied", () => {
    const r = supplyFromGrid(grid(), w, h, new Uint8Array(n), new Uint8Array(n), none, none, Int32Array.from([0, 5]));
    expect(r.supplied[1 * w + 8]).toBe(0);
    expect(r.supplied[0]).toBe(1);
    expect(r.supplied[5]).toBe(1);
  });

  it("flags a capital outside its occupier's main region as encircled", () => {
    const r = supplyFromGrid(grid(), w, h, new Uint8Array(n), new Uint8Array(n), none, none, Int32Array.from([1 * w + 8, 5]));
    expect(Array.from(r.cityEncircled)).toEqual([1, 0]);
  });

  it("a held town keeps its own region supplied", () => {
    const pocket = 1 * w + 8;
    const r = supplyFromGrid(grid(), w, h, new Uint8Array(n), new Uint8Array(n), Int32Array.from([pocket]), Int32Array.from([0]), Int32Array.from([0, 5]));
    expect(r.supplied[pocket]).toBe(1);
  });

  it("cells that changed hands after the background scan count as supplied until the next scan", () => {
    const snapshot = grid();
    const r = supplyFromGrid(snapshot, w, h, new Uint8Array(n), new Uint8Array(n), none, none, Int32Array.from([0, 5]));
    const live = snapshot.slice();
    live[1 * w + 8] = 1; // the pocket fell while the worker was busy
    live[2 * w + 8] = 0; // a fresh enemy cell taken behind the line
    const s = {
      t: { w, h }, owner: live, empires: [{ id: 0 }, { id: 1 }], capital: Int32Array.from([0, 5]),
      supplied: new Uint8Array(n),
    } as unknown as GameState;
    applyCitySupply(s, r, snapshot);
    expect(s.supplied[1 * w + 8]).toBe(1);
    expect(s.supplied[2 * w + 8]).toBe(1);
  });

  it("places one label per country on its largest region", () => {
    const labels = labelsFromGrid(grid(), w, h, ["France", "Spain"]);
    expect(labels.map((l) => l.name).sort()).toEqual(["FRANCE", "SPAIN"]);
    const france = labels.find((l) => l.id === 0)!;
    expect(france.x).toBeCloseTo(2, 5);
  });
});
