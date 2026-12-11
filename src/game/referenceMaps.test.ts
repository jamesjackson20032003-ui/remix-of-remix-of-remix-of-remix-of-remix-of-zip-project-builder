import { describe, expect, it } from "vitest";
import { WW1_COUNTRIES, NATO_1960_COUNTRIES, COLONIAL_1914_COUNTRIES, MONGOL_1259_COUNTRIES, MIDDLE_EAST_COUNTRIES, ownerWW1, ownerNATO1960, ownerColonial1914, ownerMongol1259, ownerMiddleEast } from "./referenceMaps.data";
import { SCENARIOS } from "./scenarios";
import { capitalLocation } from "./capitals";
import { COUNTRIES_WORLD_1790, COUNTRIES_WORLD_1939, COUNTRIES_FALKLANDS_1982, countryOwnerWorld1790, countryOwnerWorld1939, countryOwnerFalklands1982 } from "./worldHistorical.data";

describe("reference-matched historical maps", () => {
  it("restores representative 1914 borders", () => {
    const n = (s: string, x: number, y: number) => WW1_COUNTRIES[ownerWW1(s, x, y)]?.name;
    expect(n("Poland", 16.93, 52.41)).toBe("German Empire");
    expect(n("Poland", 19.94, 50.06)).toBe("Austria-Hungary");
    expect(n("Poland", 21.01, 52.23)).toBe("Russian Empire");
    expect(n("France", 7.75, 48.58)).toBe("German Empire");
    expect(n("Romania", 23.62, 46.77)).toBe("Austria-Hungary");
    expect(n("Ukraine", 24.03, 49.84)).toBe("Austria-Hungary");
    expect(n("Italy", 11.35, 46.5)).toBe("Austria-Hungary");
    expect(n("Finland", 24.94, 60.17)).toBe("Russian Empire");
  });
  it("uses 1960 countries, bloc colors, alliances and clock", () => {
    const n = (s: string, x: number, y: number) => NATO_1960_COUNTRIES[ownerNATO1960(s, x, y)];
    expect(n("Germany", 7.1, 50.74)?.name).toBe("West Germany");
    expect(n("Germany", 13.41, 52.52)?.name).toBe("East Germany");
    expect(n("Ukraine", 30, 50)?.name).toBe("USSR");
    expect(n("Slovakia", 19, 49)?.name).toBe("Czechoslovakia");
    expect(n("Croatia", 16, 45)?.name).toBe("Yugoslavia");
    expect(n("Spain", -3, 40)?.faction).not.toBe("NATO");
    expect(n("Albania", 20, 41)?.faction).toBe("Warsaw Pact");
    expect(n("Norway", 10, 60)?.color).toBe(n("France", 2, 48)?.color);
    expect(n("Hungary", 19, 47)?.color).toBe(n("Ukraine", 30, 50)?.color);
    const sc = SCENARIOS.find(x => x.id === "natoEurope");
    expect(sc?.startDate).toBe("1960-01-01");
    expect(sc?.initialWars).toBeUndefined();
    expect(sc?.alliances).toContainEqual(["West Germany", "UK"]);
    expect(sc?.alliances).not.toContainEqual(["UK", "USSR"]);
  });
  it("replaces 1750 claims with colonial-era ownership", () => {
    const n = (s: string, x = 0, y = 0) => COLONIAL_1914_COUNTRIES[ownerColonial1914(s, x, y)]?.name;
    expect(n("Canada")).toBe("British Empire");
    expect(n("United States of America")).toBe("USA");
    expect(n("Brazil")).toBe("Brazil");
    expect(n("India")).toBe("British Empire");
    expect(n("Vietnam")).toBe("French Empire");
    expect(n("Namibia")).toBe("German Empire");
    expect(n("Dem. Rep. Congo")).toBe("Belgian Empire");
    expect(n("Indonesia")).toBe("Dutch Empire");
    expect(n("North Korea")).toBe("Japan");
    expect(SCENARIOS.find(x => x.id === "colonialWorld")?.startDate).toBe("1914-01-01");
  });
  it("uses period realms across Mongol Eurasia and northern Africa", () => {
    const n = (s: string, x = 0, y = 0) => MONGOL_1259_COUNTRIES[ownerMongol1259(s, x, y)]?.name;
    expect(n("Mongolia", 103, 47)).toBe("Mongol Empire");
    expect(n("China", 120.15, 30.27)).toBe("Song China");
    expect(n("China", 116.4, 39.9)).toBe("Mongol Empire");
    expect(n("Russia", 31.27, 58.52)).toBe("Novgorod");
    expect(n("Mali", -3, 17)).toBe("Mali Empire");
    expect(n("Algeria", 3, 25)).toBe("Berber Tribes");
    expect(n("Morocco", -5, 34)).toBe("Marinid Sultanate");
    expect(n("Egypt", 31, 30)).toBe("Mamluk Sultanate");
    expect(n("Indonesia", 112, -7)).toBe("Singhasari"); // Majapahit did not exist yet
    expect(n("India", 78, 9)).toBe("Pandya");
    expect(capitalLocation("Mongol Empire")?.name).toBe("Karakorum");
    expect(capitalLocation("Song China")?.name).toBe("Lin'an");
  });
  it("registers separate modern Levant and Middle East maps", () => {
    for (const key of ["levant", "middleEast"]) expect(SCENARIOS.find(x => x.id === key)?.startDate).toBe("2026-01-01");
    for (const source of ["Syria", "Lebanon", "Israel", "Palestine", "Jordan", "Iraq", "Iran", "Saudi Arabia", "Oman", "Yemen"])
      expect(MIDDLE_EAST_COUNTRIES[ownerMiddleEast(source)]?.name).toBe(source);
  });
  it("groups Spanish America under Spain in 1790", () => {
    const n = (source: string, lon = 0, lat = 0) => COUNTRIES_WORLD_1790[countryOwnerWorld1790(source, lon, lat)]?.name;
    for (const source of ["Mexico", "Peru", "Argentina", "Colombia", "Cuba", "Philippines"]) expect(n(source)).toBe("Spanish Empire");
    expect(n("Brazil")).toBe("Portuguese Empire");
    expect(n("United States of America", -100, 30)).toBe("Spanish Empire");
    expect(n("United States of America", -75, 40)).toBe("United States");
  });
  it("registers WW2 world ownership and opening wars", () => {
    const n = (source: string, lon = 0, lat = 0) => COUNTRIES_WORLD_1939[countryOwnerWorld1939(source, lon, lat)]?.name;
    expect(n("Austria", 14, 48)).toBe("Germany");
    expect(n("India", 78, 22)).toBe("British Empire");
    expect(n("Vietnam", 106, 16)).toBe("French Empire");
    expect(n("South Korea", 127, 36)).toBe("Japan");
    expect(n("Ireland", -8, 53)).toBe("Ireland");
    expect(SCENARIOS.find((scenario) => scenario.id === "world1939")?.initialWars).toContainEqual(["Japan", "China"]);
  });
  it("sets up the Falklands War as Argentina against the United Kingdom", () => {
    const n = (source: string) => COUNTRIES_FALKLANDS_1982[countryOwnerFalklands1982(source)]?.name;
    expect(n("Falkland Is.")).toBe("United Kingdom");
    expect(n("Argentina")).toBe("Argentina");
    expect(SCENARIOS.find((scenario) => scenario.id === "falklands1982")?.initialWars).toEqual([["Argentina", "United Kingdom"]]);
  });
});