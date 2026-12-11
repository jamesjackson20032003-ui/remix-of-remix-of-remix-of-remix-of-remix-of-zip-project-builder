import { describe, expect, it } from "vitest";
import { generateTerrain, LAND } from "./terrain";
import { customScenario } from "./customMap";
import { createGame, spawnPlayer } from "./state";
import { groundForMap } from "./customTemplates";
import { NEUTRAL, SEA_CELL, type CustomMapData } from "./customMap";
import { applyClimatePreset, customBridgeTerrain, nearestRiverCell, rasterizeCustomRivers, riverCells, studioTemplateBounds } from "./customFeatures";

function mapOf(rows: number[][]): CustomMapData {
  return { version: 1, id: "features", name: "Features", updated: 1, w: rows[0]!.length, h: rows.length,
    cells: Int16Array.from(rows.flat()), countries: [], startDate: "2026-01-01", winShare: 0.7 };
}

describe("custom geography", () => {
  it("keeps the full world globe spanning west -180 to east 180 instead of wrapping its edges", () => {
    const m = mapOf([[0]]);
    m.w = 1000; m.h = 700;
    m.template = { scenarioId: "worldModern", label: "World", fullW: 1000, fullH: 700, x0: 0, y0: 0 };
    const b = { west: -180, east: 180, south: -60, north: 85 };
    expect(studioTemplateBounds(m, b)).toEqual(b);
  });

  it("keeps cropped date-line globe patches in increasing longitude order", () => {
    const m = mapOf([[0]]);
    m.w = 200; m.h = 400;
    m.template = { scenarioId: "worldModern", label: "Crop", fullW: 1000, fullH: 700, x0: 800, y0: 100 };
    const b = studioTemplateBounds(m, { west: 100, east: 260, south: -30, north: 30 });
    expect(b.west).toBeCloseTo(228);
    expect(b.east).toBeCloseTo(260);
    expect(b.north).toBeGreaterThan(b.south);
  });

  it("opens a fictional map without a real-world terrain template", async () => {
    const m = mapOf([[0, 0], [0, 0]]);
    const ground = await groundForMap(m);
    expect(ground).toHaveLength(12);
  });

  it("paints a frozen climate with concrete tundra and ice biomes", () => {
    const m = mapOf(Array.from({ length: 4 }, () => [NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL]));
    applyClimatePreset(m, "frozen");
    expect(m.biomes?.[0]).toBe(7);
    expect(m.biomes?.[11]).toBe(3);
  });

  it("rasterizes a drawn river as impassable except at its explicit ford", () => {
    const m = mapOf([[0, 0, 0, 0, 0]]);
    m.rivers = [{ id: 1, name: "Test river", points: [[0, 0], [4, 0]], fords: [2] }];
    const r = rasterizeCustomRivers(m, new Uint8Array(5).fill(LAND));
    expect([...r.river]).toEqual([1, 1, 1, 1, 1]);
    expect([...r.ford]).toEqual([0, 0, 1, 0, 0]);
    expect(nearestRiverCell(m, 4)?.cell).toBe(4);
  });

  it("keeps river paths four-connected", () => {
    const cells = riverCells({ points: [[0, 0], [2, 2]] }, 3, 3);
    for (let i = 1; i < cells.length; i++) expect(Math.abs(cells[i]! - cells[i - 1]!)).toSatisfy((d: number) => d === 1 || d === 3);
  });

  it("turns only the water between two land endpoints into a bridge", () => {
    const m = mapOf([[0, SEA_CELL, SEA_CELL, 0]]);
    m.bridgesCustom = [{ a: 0, b: 3 }];
    const b = customBridgeTerrain(m);
    expect([...b.bridge!]).toEqual([0, 1, 1, 0]);
    expect(b.bridges?.[0]?.cells).toEqual([1, 2]);
  });

  it("carries painted geography, cities, forts and weapons into play with the selected country", async () => {
    const rows = Array.from({ length: 6 }, () => [0, 0, 0, 0, 1, 1, 1, 1]);
    const m = mapOf(rows);
    m.countries = [{ name: "West", color: "#336699", aggression: 0.5 }, { name: "East", color: "#993366", aggression: 0.5 }];
    m.biomes = new Uint8Array(48).fill(4); m.mountains = new Uint8Array(48); m.mountains[12] = 255;
    m.rivers = [{ id: 1, name: "Border river", points: [[3, 0], [3, 5]], fords: [11] }];
    m.cities = [{ cell: 6, name: "Eastport" }]; m.forts = [{ cell: 7, level: 3 }];
    m.sites = [{ cell: 5, kind: "silo" }, { cell: 13, kind: "sam" }];
    const sc = customScenario(m), t = await generateTerrain(sc, undefined, false);
    expect(t.biome?.[0]).toBe(4); expect(t.mountain?.[12]).toBe(255);
    expect(t.river[11]).toBe(1); expect(t.ford[11]).toBe(1); expect(t.ford[19]).toBe(0);
    const s = createGame(t, sc);
    expect(s.importantCities[1]?.some((c) => c.name === "Eastport" && c.cell === 6)).toBe(true);
    expect(s.fort?.[7]).toBe(3);
    expect(s.missiles?.silos?.[0]).toMatchObject({ cell: 5, owner: 1 });
    expect(s.missiles?.sams?.[0]).toMatchObject({ cell: 13, owner: 1 });
    expect(spawnPlayer(s, 5)).toBeNull();
    expect(s.importantCities[0]?.some((c) => c.name === "Eastport")).toBe(true);
    expect(s.missiles?.silos?.[0]?.owner).toBe(0); expect(s.missiles?.sams?.[0]?.owner).toBe(0);
  });
});
