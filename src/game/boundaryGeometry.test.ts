import { describe, expect, it } from "vitest";
import { boundaryLookup } from "./boundaryGeometry";
import { COUNTRIES_BRITISH_ISLES, countryOwnerBritishIsles } from "./britishIsles.data";
import { ROMAN_COUNTRIES, romanOwner, WAR_1812_COUNTRIES, war1812Owner, MALI_COUNTRIES, maliOwner } from "./scenarioExpansion.data";
import { germanStateAt } from "./germanBoundary";

describe("reference geographic boundaries", () => {
  it("handles both ring windings and holes", () => {
    const outer = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], hole = [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]];
    for (const ring of [outer, [...outer].reverse()]) {
      const at = boundaryLookup([{ properties: "region", geometry: { type: "Polygon", coordinates: [ring, hole] } }]);
      expect(at(3, 3)).toBe("region");
      expect(at(1.5, 1.5)).toBeUndefined();
      expect(at(5, 3)).toBeUndefined();
    }
  });
  it("matches British countries without cutting Cornwall or northern England away", () => {
    const at = (x: number, y: number) => COUNTRIES_BRITISH_ISLES[countryOwnerBritishIsles("United Kingdom", x, y)]?.name;
    expect(at(-5.05, 50.26)).toBe("England");
    expect(at(-1.61, 54.97)).toBe("England");
    expect(at(-2.75, 52.71)).toBe("England");
    expect(at(-3.18, 51.48)).toBe("Wales");
    expect(at(-3.19, 55.95)).toBe("Scotland");
    expect(at(-6.3, 54.6)).toBe("Northern Ireland");
  });
  it("finds German states on both sides of the real frontier", () => {
    expect(germanStateAt(13.74, 51.05)).toBe("DE-SN");
    expect(germanStateAt(7.1, 50.74)).toBe("DE-NW");
    expect(germanStateAt(6.99, 49.23)).toBe("DE-SL");
    expect(germanStateAt(1, 50)).toBeUndefined();
  });
  it("follows Rome's limes and coastal African frontier", () => {
    const at = (s: string, x: number, y: number) => ROMAN_COUNTRIES[romanOwner(s, x, y)]?.name;
    expect(at("Germany", 8.68, 50.11)).toBe("Roman Empire");
    expect(at("Germany", 13.4, 52.5)).toBe("Germanic Tribes");
    expect(at("Libya", 20.2, 32.1)).toBe("Roman Empire");
    expect(at("Libya", 20.2, 27)).toBe("Saharan Tribes");
    expect(at("Romania", 23.6, 46.8)).toBe("Roman Empire");
  });
  it("keeps Louisiana American and Florida Spanish in 1812", () => {
    const at = (x: number, y: number) => WAR_1812_COUNTRIES[war1812Owner("United States of America", x, y)]?.name;
    expect(at(-104, 45)).toBe("United States");
    expect(at(-81.65, 28.5)).toBe("Spanish Empire");
    expect(at(-118, 34)).toBe("Spanish Empire");
    expect(at(-120, 46)).toBe("North American Tribes");
  });
  it("does not turn Mali into a rectangular country", () => {
    const at = (x: number, y: number) => MALI_COUNTRIES[maliOwner("Mali", x, y)]?.name;
    expect(at(-8, 13)).toBe("Mali Empire");
    expect(at(-16, 18)).not.toBe("Mali Empire");
    expect(at(-2, 10.5)).not.toBe("Mali Empire");
  });
});