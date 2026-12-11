import { describe, expect, it } from "vitest";
import { carveBridges, chordCells, geographicBridgeOptions } from "./bridges";
import { projectLocation } from "./projection";
import { canTakeCity } from "./capitalBattles";
import { createGame, spectate, stepBridgeDecay, collapseCheck, capture } from "./state";
import { CONFIG } from "./config";
import { EUROPE_1939, SCENARIOS } from "./scenarios";
import { LAND, SEA, type Terrain } from "./terrain";

// Two islands separated by a 10-cell strait, plus a far island beyond reach.
function islands(gap = 10, far = 60) {
  const w = 40 + gap + far, h = 40, n = w * h;
  const terrain = new Uint8Array(n).fill(SEA), id = new Int32Array(n).fill(-1);
  for (let y = 5; y < 35; y++) {
    for (let x = 0; x < 20; x++) { terrain[y * w + x] = LAND; id[y * w + x] = 0; }
    for (let x = 20 + gap; x < 40 + gap; x++) { terrain[y * w + x] = LAND; id[y * w + x] = 1; }
    for (let x = 40 + gap + far - 5; x < w; x++) { terrain[y * w + x] = LAND; id[y * w + x] = 2; }
  }
  return { w, h, terrain, id };
}

describe("land bridges", () => {
  it("enables water bridges on every map", () => {
    expect(SCENARIOS.every((scenario) => scenario.map.bridges === true)).toBe(true);
  });
  it("keeps bowed crossings inside all four map edges without wrapping rows", () => {
    const w = 100, h = 100;
    for (const [a, b] of [[0, 99], [9900, 9999], [0, 9900], [99, 9999]]) {
      for (const bow of [-0.08, 0.08]) {
        const cells = chordCells(w, a, b, bow, h);
        for (let i = 0; i < cells.length; i++) {
          expect(cells[i]).toBeGreaterThanOrEqual(0); expect(cells[i]).toBeLessThan(w * h);
          if (i) expect(Math.abs(cells[i] % w - cells[i - 1] % w) + Math.abs(Math.floor(cells[i] / w) - Math.floor(cells[i - 1] / w))).toBeLessThanOrEqual(1);
        }
      }
    }
  });
  const bounds = { west: -180, east: 180, south: -60, north: 84 };
  const w = 1800, h = 1000;
  const cell = (lon: number, lat: number) => { const [x, y] = projectLocation(lon, lat, w, h, bounds); return Math.floor(y) * w + Math.floor(x); };
  it("allows the Greenland–Iceland coastal gap", () => {
    expect(geographicBridgeOptions(w, h, bounds).allowCrossing?.(cell(-25, 68), cell(-24, 66))).toBe(true);
  });
  it("allows Canadian mainland-to-island straits", () => {
    expect(geographicBridgeOptions(w, h, bounds).allowCrossing?.(cell(-81, 69), cell(-78, 69))).toBe(true);
  });
  it("never connects Greenland directly to Europe across the ocean", () => {
    expect(geographicBridgeOptions(w, h, bounds).allowCrossing?.(cell(-40, 65), cell(-5, 58))).toBe(false);
  });
  it("never connects North America to Europe across the Atlantic", () => {
    expect(geographicBridgeOptions(w, h, bounds).allowCrossing?.(cell(-60, 50), cell(-10, 50))).toBe(false);
  });
  it("connects reachable landmasses with exactly landmasses-1 bridges, 2 cells wide, on water", () => {
    const m = islands(10, 60);
    const { bridge, chords } = carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 500 });
    expect(chords.length).toBe(2); // 3 landmasses, minimum spanning tree
    for (const c of chords) {
      expect(c.length).toBeLessThanOrEqual(500);
      expect(c.cells.length).toBeGreaterThanOrEqual(c.length * 2 - 2);
      for (const cell of c.cells) expect(m.terrain[cell]).toBe(SEA);
    }
    expect(new Set(chords.map((c) => `${c.landA}-${c.landB}`)).size).toBe(2);
    expect(bridge.reduce((a, b) => a + b, 0)).toBe(chords.reduce((n, c) => n + c.cells.length, 0));
  });
  it("leaves landmasses beyond the gap separate, adds no extras, and is deterministic", () => {
    const m = islands();
    const a = carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 24 });
    expect(a.chords.length).toBe(1);
    expect(a.chords.some((c) => c.landB === 2)).toBe(false);
    expect(carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 8 }).chords.length).toBe(0);
    expect(carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 500, extra: 1 }).chords.length).toBe(2); // no other crossings exist
    const b = carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 24 });
    expect(Array.from(b.bridge)).toEqual(Array.from(a.bridge));
  });
  it("decays dangling bridge cells to unclaimed after 5 seconds", () => {
    const m = islands();
    const { bridge, chords } = carveBridges(m.w, m.h, m.terrain, m.id, { maxGap: 24 });
    const terrain = Uint8Array.from(m.terrain, (v, i) => (bridge[i] ? LAND : v));
    const n = m.w * m.h;
    const t: Terrain = { w: m.w, h: m.h, terrain, waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, bridge, bridges: chords };
    const s = createGame(t, { ...EUROPE_1939, empires: EUROPE_1939.empires.slice(0, 1), alliances: [], initialWars: [] });
    spectate(s);
    const mid = chords[0].cells[4];
    capture(s, mid, 1);
    stepBridgeDecay(s, CONFIG.bridgeDecaySeconds * CONFIG.ticksPerSec - 1);
    expect(s.owner[mid]).toBe(1);
    stepBridgeDecay(s, 1);
    expect(s.owner[mid]).toBe(-1);
  });
});

describe("cities and collapse", () => {
  function game() {
    const w = 40, h = 20, n = w * h;
    const owner = Int16Array.from({ length: n }, (_, c) => (c % w < 20 ? 0 : 1));
    const t: Terrain = { w, h, initialOwner: owner, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
      capitalCities: [{ cell: 10 * w + 5, x: 5, y: 10, name: "A" }, { cell: 10 * w + 30, x: 30, y: 10, name: "B" }] };
    const s = createGame(t, { ...EUROPE_1939, empires: EUROPE_1939.empires.slice(0, 2), alliances: [], initialWars: [] });
    spectate(s); s.culturesOn = false;
    s.empires.forEach((e) => { e.troops = 1000; e.nextThink = 1e9; });
    s.tick = 1; return s;
  }
  it("a city cannot fall before 10k garrison losses while its holder has troops", () => {
    const s = game(), cell = s.capitalCities[1]!.cell;
    s.capitalAt[cell] = 1;
    const perTick = CONFIG.cityGarrison * CONFIG.citySiegeLossRate;
    for (let i = 0; i < CONFIG.citySurrenderLoss / perTick - 1; i++) { s.tick++; expect(canTakeCity(s, cell, 0, 1e9, 0, () => 0)).toBe(false); }
    s.tick++; expect(canTakeCity(s, cell, 0, 1e9, 0, () => 0.05)).toBe(true); // 10% surrender roll
  });
  it("surrender rolls fail 90% of the time and a defenceless holder loses the city", () => {
    const s = game(), cell = s.capitalCities[1]!.cell;
    s.capitalAt[cell] = 1;
    s.siegeAttacker[cell] = 0; s.siegeLast[cell] = s.tick; s.siegeProgress[cell] = CONFIG.citySurrenderLoss - 1;
    s.tick++; expect(canTakeCity(s, cell, 0, 1e9, 0, () => 0.5)).toBe(false);
    s.empires[1].troops = 0;
    s.tick++; expect(canTakeCity(s, cell, 0, 1, 0)).toBe(true);
  });
  it("countries never collapse early — they fight to the last cell", () => {
    const s = game();
    collapseCheck(s);
    const c1 = s.capitalCities[1]!.cell;
    s.capital[1] = c1;
    let lost = 0;
    for (let c = 0; c < s.owner.length && lost < 300; c++) if (s.owner[c] === 1 && c !== c1) { capture(s, c, 0); lost++; }
    capture(s, c1, 0);
    s.tick += CONFIG.collapseQuietTicks;
    collapseCheck(s);
    expect(s.empires[1].alive).toBe(true);
    expect(s.owner.some((o) => o === 1)).toBe(true);
  });
});
