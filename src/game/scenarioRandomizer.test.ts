import { describe, expect, it } from "vitest";
import { SEA_CELL, type CustomMapData } from "./customMap";
import { RANDOM_PRESETS, randomizeMap } from "./scenarioRandomizer";

function canvas(): CustomMapData {
  const w = 90, h = 60, cells = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < 6; x++) cells[y * w + x] = SEA_CELL;
  return { version: 1, id: "t", name: "t", updated: 0, w, h, cells, countries: [], startDate: "2026-01-01", winShare: 0.7,
    rivers: [{ id: 1, name: "R", points: [[48, 0], [48, 59]], fords: [] }] };
}

describe("world randomizer", () => {
  it("keeps real borders: two base countries stay two countries with the same frontier", () => {
    const base = canvas(), w = base.w;
    base.cells = base.cells.map((v, i) => (v === SEA_CELL ? v : i % w < 30 ? 0 : 1));
    base.countries = [{ name: "A", color: "#aa0000", capital: 10 * w + 15, aggression: 0.5 }, { name: "B", color: "#0000aa", capital: 10 * w + 70, aggression: 0.5 }];
    const { map } = randomizeMap(base, "powers", 5, { count: 2, borders: "real", geography: "real" });
    for (let i = 0; i < map.cells.length; i++) if (base.cells[i]! >= 0) expect(map.cells[i]).toBe(map.cells[base.countries[base.cells[i]!]!.capital!]);
  });

  it("gives the same world for the same seed and a different one for another", () => {
    const a = randomizeMap(canvas(), "balkan", 42), b = randomizeMap(canvas(), "balkan", 42), c = randomizeMap(canvas(), "balkan", 43);
    expect(Array.from(a.map.cells)).toEqual(Array.from(b.map.cells));
    expect(a.map.countries).toEqual(b.map.countries);
    expect(Array.from(c.map.cells)).not.toEqual(Array.from(a.map.cells));
  });

  it("claims every land cell, keeps the sea and puts each capital on its own land", () => {
    for (const p of RANDOM_PRESETS) {
      const base = canvas(), { map } = randomizeMap(base, p.id, 7);
      map.cells.forEach((v, i) => { if (base.cells[i] === SEA_CELL) expect(v).toBe(SEA_CELL); else expect(v).toBeGreaterThanOrEqual(0); });
      map.countries.forEach((c, i) => expect(map.cells[c.capital!]).toBe(i));
      expect(map.countries.length).toBeLessThanOrEqual(p.count[1]);
    }
  });

  it("never starts allies at war", () => {
    for (let seed = 1; seed < 20; seed++) {
      const { map } = randomizeMap(canvas(), "coldwar", seed);
      for (const r of map.relations ?? []) if (r.kind === "war") expect((map.alliances ?? []).some((a) => a.members.includes(r.a) && a.members.includes(r.b))).toBe(false);
    }
  });

  it("draws winding borders that run along rivers instead of straight lines", () => {
    let onRiver = 0, total = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { map } = randomizeMap(canvas(), "wild", seed, { count: 4, geography: "real" });
      const cols = new Set<number>();
      for (let y = 0; y < map.h; y++) for (let x = 7; x < map.w - 1; x++) {
        if (map.cells[y * map.w + x] === map.cells[y * map.w + x + 1]) continue;
        cols.add(x); total++;
        if (Math.abs(x - 48) <= 1) onRiver++;
      }
      expect(cols.size).toBeGreaterThan(8); // a straight vertical frontier would sit in one column
    }
    expect(onRiver / total).toBeGreaterThan(0.12); // by chance only 3% would fall on the 3-column river strip
  });

  it("invents rivers that run unbroken to the coast and mountains on land only", () => {
    const base = canvas(), { map } = randomizeMap(base, "powers", 11);
    expect(map.rivers!.length).toBeGreaterThan(1);
    expect(map.rivers).not.toEqual(base.rivers);
    for (const r of map.rivers!) {
      expect(r.points.length).toBeGreaterThanOrEqual(10);
      for (let i = 1; i < r.points.length; i++) expect(Math.abs(r.points[i]![0] - r.points[i - 1]![0]) + Math.abs(r.points[i]![1] - r.points[i - 1]![1])).toBe(1);
      expect(r.fords.length).toBeGreaterThan(0);
    }
    const peaks = Array.from(map.mountains!).filter((v) => v > 0).length;
    expect(peaks).toBeGreaterThan(0);
    map.mountains!.forEach((v, i) => { if (base.cells[i] === SEA_CELL) expect(v).toBe(0); });
  });

  it("fortifies only frontiers between countries that are not allies or treaty partners", () => {
    for (let seed = 1; seed < 8; seed++) {
      const { map, forts } = randomizeMap(canvas(), "coldwar", seed);
      expect(forts).toBeGreaterThan(0);
      const friendly = (a: number, b: number) => (map.alliances ?? []).some((l) => l.members.includes(a) && l.members.includes(b))
        || (map.relations ?? []).some((r) => r.kind !== "war" && ((r.a === a && r.b === b) || (r.a === b && r.b === a)));
      for (const f of map.forts!) {
        const a = map.cells[f.cell]!, x = f.cell % map.w;
        expect(f.level).toBeGreaterThanOrEqual(1); expect(f.level).toBeLessThanOrEqual(3);
        const rivals = [x > 0 ? f.cell - 1 : -1, x < map.w - 1 ? f.cell + 1 : -1, f.cell - map.w, f.cell + map.w]
          .map((q) => (q >= 0 && q < map.cells.length ? map.cells[q]! : -1)).filter((b) => b >= 0 && b !== a);
        expect(rivals.some((b) => !friendly(a, b))).toBe(true);
      }
    }
  });

  it("gives every country a ruler and flag, and missile sites only from 1945 on, each on its owner's land", () => {
    const cold = randomizeMap(canvas(), "coldwar", 3).map, old = randomizeMap(canvas(), "feudal", 3).map;
    for (const c of [...cold.countries, ...old.countries]) { expect(c.leaders?.ruler?.name).toBeTruthy(); expect(c.flagDesign ?? c.flagPick).toBeTruthy(); }
    expect(cold.sites!.filter((s) => s.kind === "silo").length).toBeGreaterThanOrEqual(2);
    expect(cold.sites!.some((s) => s.kind === "sam")).toBe(true);
    for (const s of cold.sites!) expect(cold.cells[s.cell]).toBeGreaterThanOrEqual(0);
    expect(new Set(cold.sites!.map((s) => s.cell)).size).toBe(cold.sites!.length);
    expect(old.sites).toEqual([]);
  });
});
