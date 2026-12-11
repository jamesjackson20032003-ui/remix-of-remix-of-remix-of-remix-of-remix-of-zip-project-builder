import { describe, expect, it, vi } from "vitest";
import { createGame, godPeace, godWar, isAtWar, launch, spectate, tick } from "./state";
import { capitalOccupied, cityDefense, canTakeCity, updateCitySupply, supplyOffload } from "./capitalBattles";
import { CONFIG } from "./config";
import { LAND, type Terrain } from "./terrain";
import { EUROPE_1939 } from "./scenarios";
import { projectLocation } from "./projection";
import { placeCapitals } from "./capitals";

function fixture() {
  const w = 24, h = 12, n = w * h;
  const owner = Int16Array.from({ length: n }, (_, c) => c % w < 12 ? 0 : 1);
  const t: Terrain = { w, h, initialOwner: owner, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
    capitalCities: [{ cell: 6 * w + 4, x: 4.5, y: 6.5, name: "City A" }, { cell: 6 * w + 18, x: 18.5, y: 6.5, name: "City B" }],
    importantCities: [[{ cell: 3 * w + 4, x: 4.5, y: 3.5, name: "Town A" }], [{ cell: 3 * w + 18, x: 18.5, y: 3.5, name: "Town B" }]] };
  const s = createGame(t, { ...EUROPE_1939, empires: EUROPE_1939.empires.slice(0, 2), alliances: [], initialWars: [] });
  s.combatMode = "fronts";
  spectate(s); s.culturesOn = false;
  s.empires.forEach((e) => { e.nextThink = 999999; e.troops = 1000; });
  return s;
}

describe("fortified capitals", () => {
  it("does not request debug-only supply scans during ordinary play", () => {
    const s = fixture(), scan = vi.fn(() => true); supplyOffload.set(s, scan);
    s.tick = CONFIG.capitalReliefEvery - 1; tick(s);
    expect(scan).not.toHaveBeenCalled();
  });
  it("still refreshes supply when the debug overlay is enabled", () => {
    const s = fixture(), scan = vi.fn(() => true); supplyOffload.set(s, scan); s.debug = true;
    s.tick = CONFIG.capitalReliefEvery - 1; tick(s);
    expect(scan).toHaveBeenCalledTimes(1);
  });
  it("keeps god-forced wars going for the minimum duration", () => {
    const s = fixture(), old = CONFIG.godWarMinTicks; CONFIG.godWarMinTicks = 600;
    godWar(s, 0, 1); godPeace(s, 0, 1); expect(isAtWar(s, 0, 1)).toBe(true);
    s.tick += 600; godPeace(s, 0, 1); expect(isAtWar(s, 0, 1)).toBe(false);
    CONFIG.godWarMinTicks = old;
  });
  it("holds out while the defender has troops until siege losses force a surrender roll", () => {
    const s = fixture(), cell = s.capital[1];
    for (let i = 1; i < 10; i++) { s.tick = i; expect(canTakeCity(s, cell, 0, 1000, 100, () => 0)).toBe(false); }
    expect(cityDefense(s, cell)).toBe(CONFIG.capitalDefenseMult);
  });
  it("a surrounded city keeps full defense and backup armies to retake an occupied capital", () => {
    const s = fixture(), c = s.capital[1];
    for (const cell of [c - 1, c + 1, c - s.t.w, c + s.t.w]) s.owner[cell] = 0;
    updateCitySupply(s);
    expect(cityDefense(s, c)).toBe(CONFIG.capitalDefenseMult); // no encirclement penalty
    tick(s); expect(s.owner[c]).toBe(1); // cleanup must not bypass city defenses
    s.owner[c] = 0; s.empires[1].cells--; s.empires[0].cells++;
    expect(capitalOccupied(s, 1)).toBe(true);
    s.tick = CONFIG.capitalReliefEvery - 1;
    tick(s);
    expect(s.capital[1]).toBe(c); expect(s.empires[1].alive).toBe(true);
    expect(s.offensives.some((o) => o.from === 1 && o.reliefCapital === c)).toBe(true);
  });
  it("reduces recruitment during occupation and restores it after recapture", () => {
    const healthy = fixture(), occupied = fixture();
    occupied.owner[occupied.capital[1]] = 0;
    healthy.tick = occupied.tick = 2; // no relief sweep on this tick
    tick(healthy); tick(occupied);
    expect(occupied.empires[1].troops - 1000).toBeCloseTo((healthy.empires[1].troops - 1000) * CONFIG.capitalRecruitmentMult);
    occupied.owner[occupied.capital[1]] = 1;
    expect(capitalOccupied(occupied, 1)).toBe(false);
  });
  it("does not allow tiny naval assault strengths to take fortified cities", () => {
    const s = fixture();
    expect(canTakeCity(s, s.capital[1], 0, 10, CONFIG.capitalGarrison * cityDefense(s, s.capital[1]))).toBe(false);
  });
  it("gives secondary cities half-strength defenses and operational penalties", () => {
    const s = fixture(), cell = s.importantCities[1]?.[0]?.cell ?? -1;
    expect(cityDefense(s, cell)).toBe(1 + (CONFIG.capitalDefenseMult - 1) * CONFIG.importantCityStrength);
    s.owner[cell] = 0;
    const healthy = fixture(); healthy.tick = s.tick = 2;
    tick(healthy); tick(s);
    const fullPenalty = 1 - CONFIG.capitalRecruitmentMult;
    const ratio = (s.empires[1].troops - 1000) / (healthy.empires[1].troops - 1000);
    expect(ratio).toBeCloseTo(1 - fullPenalty * CONFIG.importantCityStrength);
  });
});

describe("geographic cities", () => {
  it("projects Pacific capitals on both sides of the date line", () => {
    const b = { west: 105, east: 240, south: -51, north: 26 };
    const [x, y] = projectLocation(-175.2, -21.1, 1200, 720, b);
    expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(1200); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(720);
  });
  it("never uses an off-map real capital name for a placeholder", () => {
    expect(placeCapitals(20, 20, { west: 92, east: 113, south: 5, north: 26 }, new Int16Array(400), ["UK"], "vietnam1968")[0]?.name).toBe("UK capital");
  });
});