import { describe, expect, it } from "vitest";
import { AIR, airEra, airMult, airPower, airRaids, buildAirport, planesOf, setAirPatrol } from "./air";
import type { GameState } from "./state";

/** Two countries on a 100-wide strip: 0 owns the left half, 1 the right. Each starts with one airfield unless told otherwise. */
const st = (date: string, a: number, b: number, fuelA = 5, airports = true) => {
  const w = 100, h = 40, owner = new Int16Array(w * h);
  for (let c = 0; c < owner.length; c++) owner[c] = c % w < 50 ? 0 : 1;
  const c0 = 20 * w + 25, c1 = 20 * w + 75;
  return {
    sc: { startDate: date }, tick: 0, phase: "play", t: { w, h }, owner,
    capital: [c0, c1], importantCities: [[], []], messages: [],
    empires: [
      { id: 0, name: "A", alive: true, cells: a, troops: 100, coins: 1e9, airports: airports ? [c0] : [] },
      { id: 1, name: "B", alive: true, cells: b, troops: 100, coins: 1e9, airports: airports ? [c1] : [] },
    ],
    goods: { stock: { fuel: [fuelA, 5], steel: [1000, 1000], arms: [5, 5] }, produced: { fuel: [], steel: [], arms: [] }, consumed: { fuel: [], steel: [], arms: [] } },
    treasury: { coins: [1000, 1000], fatigue: [0, 0], broke: [0, 0] },
  } as unknown as GameState;
};

describe("air support", () => {
  it("no aircraft before 1914", () => { expect(airEra(1900)).toBe(0); expect(airMult(st("1900-01-01", 900, 100), 0, 1)).toBe(1); });
  it("bigger air force wins superiority", () => { expect(airMult(st("1960-01-01", 900, 100), 0, 1)).toBeGreaterThan(1.1); });
  it("no fuel grounds the wings", () => { expect(airMult(st("1960-01-01", 900, 100, 0), 0, 1)).toBeLessThan(1); });
  it("no airports means no air power", () => {
    const s = st("1960-01-01", 900, 100, 5, false);
    expect(airPower(s, 0)).toBe(0);
    expect(airMult(s, 0, 1)).toBe(1);
  });
  it("an airport costs 15k troops and stops at 10", () => {
    const s = st("1960-01-01", 900, 100, 5, false), e = s.empires[0]!;
    e.troops = 1000;
    expect(typeof buildAirport(s, 0)).toBe("number");
    expect(e.troops).toBe(1000 - 15);
    expect(e.airports).toHaveLength(1);
    expect(s.goods.stock.steel[0]).toBe(1000 - 20);
    expect(s.treasury.coins[0]).toBe(1000 - 60);
    for (let i = 1; i < 10; i++) expect(typeof buildAirport(s, 0)).toBe("number");
    expect(e.airports).toHaveLength(10);
    expect(buildAirport(s, 0)).toBe("Max 10 airports");
    expect(e.troops).toBe(1000 - 10 * 15);
    expect(s.goods.stock.steel[0]).toBe(1000 - 10 * 20);
    e.troops = 14; e.airports = [];
    expect(typeof buildAirport(s, 0)).toBe("string");
  });
  it("air patrol gives up to +40% over its sector and 60% cover elsewhere", () => {
    const s = st("1960-01-01", 900, 900, 5);
    s.empires[1]!.airports = []; // uncontested skies
    expect(airMult(s, 0, 1)).toBeCloseTo(1 + AIR.maxBonus);
    expect(setAirPatrol(s, 0, 20 * 100 + 25)).toBe("Choose enemy land");
    expect(setAirPatrol(s, 0, 20 * 100 + 80)).toBe("Air patrol over B");
    expect(airMult(s, 0, 1)).toBeCloseTo(1.4);
    // Patrolling B thins cover against a third country to 60%.
    const t = st("1960-01-01", 900, 900, 5);
    const before = airMult(t, 0, 1);
    t.empires.push({ ...t.empires[1]!, id: 2, airports: [] });
    t.goods.stock.fuel.push(5);
    t.empires[0]!.airPatrol = 20 * 100 + 80; t.owner[20 * 100 + 80] = 2;
    const pa = airPower(t, 0) * AIR.spreadShare, pb = airPower(t, 1);
    expect(airMult(t, 0, 1)).toBeCloseTo(1 + AIR.maxBonus * (pa / (pa + pb) - 0.5) * 2);
    expect(airMult(t, 0, 1)).toBeLessThan(before + 1e-9);
    expect(setAirPatrol(t, 0, -1)).toBe("Air force on general cover");
    expect(t.empires[0]!.airPatrol).toBeUndefined();
  });
  it("a runway can be placed on any own cell, never on foreign land, and fields 5 planes", () => {
    const s = st("1960-01-01", 900, 100, 5, false);
    s.empires[0]!.troops = 1000;
    expect(buildAirport(s, 0, 5 * 100 + 80)).toBe("Place the runway on your own land");
    expect(buildAirport(s, 0, 5 * 100 + 3)).toBe(5 * 100 + 3);
    expect(buildAirport(s, 0, 5 * 100 + 3)).toBe("A runway is already there");
    expect(planesOf(s, 0)).toBe(5);
    expect(planesOf(s, 1)).toBe(0);
  });
  it("a bombing raid takes 5% of a front-line division and leaves a missile crater; no runway, no raid", () => {
    const s = st("1960-01-01", 900, 900, 5), cell = 20 * 100 + 51;
    const div = { id: 1, army: -1, empire: 1, cell, strength: 40, fighting: true };
    Object.assign(s, { tick: AIR.raidEvery, wars: new Map([[1, 0]]), offensives: [], tokens: { divisions: [div] } });
    s.empires[1]!.airports = [];
    airRaids(s);
    expect(div.strength).toBeCloseTo(38);
    expect(s.empires[1]!.troops).toBeCloseTo(98);
    expect(s.missiles!.craters).toHaveLength(1);
    expect(s.missiles!.craters[0]!.cell).toBe(cell);
    expect(s.empires[0]!.airRaid).toBe(cell);
    expect(s.empires[0]!.troops).toBe(100); // B has no runway, so A is not bombed
  });
});
