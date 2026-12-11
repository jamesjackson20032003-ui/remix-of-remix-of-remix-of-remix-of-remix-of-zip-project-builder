import { describe, expect, it } from "vitest";
import {
  NEUTRAL, SEA_CELL, addColony, addCountry, brush, brushRule, buildCustomGrids, customScenario, deleteLandmass,
  exportCustomMap, fillRegion, importCustomMap, removeCountry, type CustomMapData,
} from "./customMap";
import { createGame, sameRealm, spawnPlayer } from "./state";
import { LAND, type Terrain } from "./terrain";
import { imageFlagDesign, newImageLayer, flagDataUrl } from "./flagDesign";

const S = SEA_CELL, N = NEUTRAL;
function mapOf(rows: number[][], countries = 0): CustomMapData {
  const h = rows.length, w = rows[0].length;
  return {
    version: 1, id: "t", name: "Test", updated: 1, w, h, cells: Int16Array.from(rows.flat()),
    countries: Array.from({ length: countries }, (_, i) => ({ name: `C${i}`, color: "#336699", aggression: 0.5 })),
    startDate: "2026-01-01", winShare: 0.7,
  };
}

describe("studio brushes", () => {
  it("country paint never turns sea into land", () => {
    const m = mapOf([[S, N, N], [S, N, N]], 1);
    brush(m.cells, m.w, m.h, 1, 0.5, 5, brushRule("country", 0));
    expect([...m.cells]).toEqual([S, 0, 0, S, 0, 0]);
  });

  it("land paint only fills sea and never overwrites a country", () => {
    const m = mapOf([[S, 0, N]], 1);
    brush(m.cells, m.w, m.h, 1, 0, 5, brushRule("land", NEUTRAL));
    expect([...m.cells]).toEqual([N, 0, N]);
  });

  it("erase-to-sea removes land and countries", () => {
    const m = mapOf([[0, N, 0]], 1);
    brush(m.cells, m.w, m.h, 1, 0, 5, brushRule("sea", 0));
    expect([...m.cells]).toEqual([S, S, S]);
  });

  it("fill only claims the connected patch with the same owner", () => {
    const m = mapOf([[N, N, S, N], [N, 0, S, N]], 2);
    fillRegion(m.cells, m.w, m.h, 0, 1);
    expect([...m.cells]).toEqual([1, 1, S, N, 1, 0, S, N]);
  });

  it("sinking a landmass removes only that island", () => {
    const m = mapOf([[0, N, S, 0], [N, N, S, N]], 1);
    const before: number[] = [];
    deleteLandmass(m.cells, m.w, m.h, 0, (_c, b) => before.push(b));
    expect([...m.cells]).toEqual([S, S, S, 0, S, S, S, N]);
    expect(before).toHaveLength(4);
  });
});

describe("studio roster", () => {
  it("deleting a country leaves unclaimed land and frees its colonies", () => {
    const m = mapOf([[0, 1, 2]], 3);
    m.countries[2].colonyOf = 0;
    removeCountry(m, 0);
    expect([...m.cells]).toEqual([N, 0, 1]);
    expect(m.countries.map((c) => c.name)).toEqual(["C1", "C2"]);
    expect(m.countries[1].colonyOf).toBeUndefined();
  });

  it("a colony belongs to its parent and uses a shade of its colour", () => {
    const m = mapOf([[N]], 0);
    const p = addCountry(m, { name: "France", color: "#2244aa" });
    const c = addColony(m, p);
    expect(m.countries[c].colonyOf).toBe(p);
    expect(m.countries[c].name).toBe("France Colony");
    expect(m.countries[c].color).not.toBe("#2244aa");
  });
});

describe("studio map to game", () => {
  it("preserves multiple uploaded image layers in shared maps and playable scenarios", () => {
    const m = mapOf([[0]], 1);
    const c = m.countries[0];
    if (!c) throw new Error("Missing test country");
    c.flagDesign = imageFlagDesign({ src: "data:image/png;base64,YWJj", aspect: 1.5 });
    c.flagDesign.layers.push({ ...newImageLayer({ src: "data:image/png;base64,ZGVm", aspect: 1 }), x: 30, y: 45, rotation: 60, flip: true });
    const restored = importCustomMap(exportCustomMap(m));
    expect(restored.countries[0]?.flagDesign).toEqual(c.flagDesign);
    expect(customScenario(restored).empires[0]?.flagSvg).toBe(flagDataUrl(c.flagDesign));
  });
  it("enclosed water becomes a lake and capitals off their country are dropped", () => {
    const m = mapOf([[0, 0, 0], [0, S, 0], [0, 0, 1]], 2);
    m.countries[0].capital = 0;
    m.countries[1].capital = 0; // not on its own land
    const g = buildCustomGrids(m);
    expect(g.lakes[4]).toBe(1);
    expect(g.capitals).toEqual([0, undefined]);
  });

  it("colonies start as puppets of their parent even after the player picks the colony", () => {
    const m = mapOf([[0, 0, 1, 1, 2, 2]], 3);
    m.countries[1].colonyOf = 0;
    const sc = customScenario(m);
    expect(sc.empires[1].colonyOf).toBe("C0");
    const n = m.w * m.h;
    const t: Terrain = { w: m.w, h: m.h, initialOwner: Int16Array.from(m.cells), terrain: new Uint8Array(n).fill(LAND),
      waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
      continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
    const s = createGame(t, sc);
    expect(spawnPlayer(s, 2)).toBeNull(); // the colony becomes player slot 0
    const colony = s.empires.findIndex((e) => e.name === "C1"), parent = s.empires.findIndex((e) => e.name === "C0");
    expect(colony).toBe(0);
    expect(s.overlord?.get(colony)).toBe(parent);
    expect(sameRealm(s, colony, parent)).toBe(true);
    expect(sameRealm(s, colony, s.empires.findIndex((e) => e.name === "C2"))).toBe(false);
  });

  it("designed flags travel to the game as the country's flag", () => {
    const m = mapOf([[0]], 1);
    m.countries[0].flagDesign = { pattern: "solid", colors: ["#112233"], layers: [] };
    const sc = customScenario(m);
    expect(sc.empires[0].flagSvg).toMatch(/^data:image\/svg\+xml,/);
    const s = createGame({ w: 1, h: 1, initialOwner: new Int16Array([0]), terrain: new Uint8Array([LAND]), waterDist: new Uint16Array(1), landDist: new Uint16Array(1),
      river: new Uint8Array(1), ford: new Uint8Array(1), riverWide: new Uint8Array(1), continent: new Int32Array(1), continents: [], shore: new Uint8Array(1), landCount: 1 }, sc);
    expect(s.empires[0].flagSvg).toBe(sc.empires[0].flagSvg);
  });

  it("map files round-trip grid, roster and settings", () => {
    const m = mapOf([[S, S, 0, 0, N], [1, 1, 1, S, S]], 2);
    m.countries[1].colonyOf = 0;
    m.startDate = "1914-07-28";
    m.biomes = new Uint8Array(10).fill(4); m.mountains = new Uint8Array(10).fill(110);
    m.rivers = [{ id: 1, name: "Shared river", points: [[0, 0], [4, 1]], fords: [2] }];
    m.bridgesCustom = [{ a: 0, b: 4 }]; m.cities = [{ cell: 2, name: "Shared city" }];
    m.forts = [{ cell: 3, level: 3 }]; m.sites = [{ cell: 5, kind: "sam" }];
    const back = importCustomMap(exportCustomMap(m));
    expect([...back.cells]).toEqual([...m.cells]);
    expect([...back.biomes!]).toEqual([...m.biomes]); expect([...back.mountains!]).toEqual([...m.mountains]);
    expect(back.rivers).toEqual(m.rivers); expect(back.bridgesCustom).toEqual(m.bridgesCustom);
    expect(back.cities).toEqual(m.cities); expect(back.forts).toEqual(m.forts); expect(back.sites).toEqual(m.sites);
    expect(back.countries[1].colonyOf).toBe(0);
    expect(back.startDate).toBe("1914-07-28");
    expect(back.id).not.toBe(m.id);
  });

  it("rejects files that are not LandGrab maps", () => {
    expect(() => importCustomMap(JSON.stringify({ w: 2, h: 2 }))).toThrow();
  });
});
