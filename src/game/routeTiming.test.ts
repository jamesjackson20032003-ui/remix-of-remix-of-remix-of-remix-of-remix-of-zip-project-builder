import { describe, expect, it } from "vitest";
import { repathInterval } from "./routeTiming";

describe("division route timing", () => {
  it("spreads 24-tick route refreshes across all 24 division slots", () => {
    expect(repathInterval(24, 0)).toBe(24);
    expect(repathInterval(24, 1)).toBe(25);
    expect(repathInterval(24, 23)).toBe(47);
    expect(new Set(Array.from({ length: 24 }, (_, id) => repathInterval(24, id))).size).toBe(24);
  });
});
