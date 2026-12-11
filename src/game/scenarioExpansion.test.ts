import { describe, expect, it } from "vitest";
import { geoContains } from "d3-geo";
import { ROMAN_COUNTRIES, romanOwner, MALI_COUNTRIES, maliOwner, GERMANY_COUNTRIES, germanyOwner, PHILIPPINE_COUNTRIES, PHILIPPINE_FEATURES, AFRICA_1960_COUNTRIES } from "./scenarioExpansion.data";
describe("new historical maps", () => {
  it("places ancient realms and tribes without modern country names", () => {
    expect(ROMAN_COUNTRIES[romanOwner("Italy", 12.5, 42)].name).toBe("Roman Empire");
    expect(ROMAN_COUNTRIES[romanOwner("Ireland", -7, 53)].name).toBe("Irish Tribes");
    expect(MALI_COUNTRIES[maliOwner("Mali", -8, 13)].name).toBe("Mali Empire");
    expect(MALI_COUNTRIES[maliOwner("Burkina Faso", -1, 12)].name).toBe("Mossi Kingdoms");
  });
  it("divides Germany along actual state outlines", () => {
    expect(GERMANY_COUNTRIES[germanyOwner("Germany", 7.1, 50.74)].name).toBe("West Germany");
    expect(GERMANY_COUNTRIES[germanyOwner("Germany", 13.74, 51.05)].name).toBe("East Germany");
    expect(GERMANY_COUNTRIES[germanyOwner("Germany", 6.99, 49.23)].name).toBe("Saar Protectorate");
  });
  it("has named Philippine provinces and does not fill the surrounding ocean", () => {
    expect(PHILIPPINE_COUNTRIES.length).toBeGreaterThan(80);
    expect(PHILIPPINE_COUNTRIES.every((c) => Boolean(c.name))).toBe(true);
    expect(PHILIPPINE_FEATURES.some((f) => geoContains(f as unknown as Parameters<typeof geoContains>[0], [123, 15]))).toBe(false);
    expect(PHILIPPINE_FEATURES.some((f) => geoContains(f as unknown as Parameters<typeof geoContains>[0], [120.6, 18.2]))).toBe(true);
  });
  it("uses late-1960 African names and colonial owners", () => {
    expect(AFRICA_1960_COUNTRIES.find((c) => c.sources.includes("Burkina Faso"))?.name).toBe("Upper Volta");
    expect(AFRICA_1960_COUNTRIES.find((c) => c.sources.includes("Angola"))?.name).toBe("Portuguese Empire");
  });
});