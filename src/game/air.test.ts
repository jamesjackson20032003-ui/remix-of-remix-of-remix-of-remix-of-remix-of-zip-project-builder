import { describe, expect, it } from "vitest";
import { airEra, airMult } from "./air";
import type { GameState } from "./state";

const st = (date: string, a: number, b: number, fuelA = 5) => ({
  sc: { startDate: date }, tick: 0,
  empires: [{ alive: true, cells: a }, { alive: true, cells: b }],
  goods: { stock: { fuel: [fuelA, 5] } },
}) as unknown as GameState;

describe("air support", () => {
  it("no aircraft before 1914", () => { expect(airEra(1900)).toBe(0); expect(airMult(st("1900-01-01", 900, 100), 0, 1)).toBe(1); });
  it("bigger air force wins superiority", () => { expect(airMult(st("1960-01-01", 900, 100), 0, 1)).toBeGreaterThan(1.1); expect(airMult(st("1960-01-01", 900, 100), 1, 0)).toBeLessThan(0.9); });
  it("no fuel grounds the wings", () => { expect(airMult(st("1960-01-01", 900, 100, 0), 0, 1)).toBeLessThan(1); });
});
