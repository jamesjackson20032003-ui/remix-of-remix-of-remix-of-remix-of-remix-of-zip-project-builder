import { describe, it, expect } from "vitest";
import { fortMult, FORT_MAX } from "./warfare";
import { CONFIG } from "./config";
describe("fort stacking", () => {
  it("caps at 5 levels and silo costs 20k", () => {
    expect(FORT_MAX).toBe(5);
    expect(fortMult(9)).toBe(fortMult(5));
    expect(fortMult(5)).toBeGreaterThan(fortMult(1));
    expect(CONFIG.missiles.siloCost).toBe(20);
  });
});
