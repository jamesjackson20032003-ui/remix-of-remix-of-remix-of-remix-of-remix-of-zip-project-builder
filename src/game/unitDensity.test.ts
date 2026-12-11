import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { setUnitDensity } from "./unitDensity";

describe("unit density", () => {
  it("releases 20 counters in High, 15 in Standard and 10 in Low", () => {
    setUnitDensity("high");
    expect(CONFIG.tokens.unitsPerArmy).toBe(20);
    expect(CONFIG.tokens.maxPerArmy).toBe(20);
    setUnitDensity("standard");
    expect(CONFIG.tokens.unitsPerArmy).toBe(15);
    expect(CONFIG.tokens.maxPerArmy).toBe(15);
    setUnitDensity("low");
    expect(CONFIG.tokens.unitsPerArmy).toBe(10);
    expect(CONFIG.tokens.maxPerArmy).toBe(10);
    setUnitDensity("standard");
  });
  it("scales border guards with the preset", () => {
    setUnitDensity("high");
    expect(CONFIG.tokens.guardsPerBorder).toBe(3);
    setUnitDensity("standard");
    expect(CONFIG.tokens.guardsPerBorder).toBe(2);
    setUnitDensity("low");
    expect(CONFIG.tokens.guardsPerBorder).toBe(1);
    setUnitDensity("standard");
  });
});
