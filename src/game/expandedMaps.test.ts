import { describe, expect, it } from "vitest";
import { COUNTRIES_VIETNAM, COUNTRIES_COLD_WAR, COUNTRIES_ATLANTIC_1939, countryOwnerVietnam, countryOwnerColdWar, countryOwnerAtlantic1939, expandedOwners } from "./expandedMaps.data";
import { SCENARIOS } from "./scenarios";
import { historicalMap } from "./historicalMaps";
import { COUNTRIES_WORLD, countryOnMap } from "./worldModern.data";
import { COUNTRIES_AFRICA } from "./africaModern.data";
import { COUNTRIES_COLONIAL_AFRICA } from "./africaColonial.data";
import { AFRICA_1960_COUNTRIES } from "./scenarioExpansion.data";
import { COUNTRIES_ATLANTIC_COLONIAL, COUNTRIES_WW2_WORLD, COUNTRIES_1790 } from "./expandedMaps.data";

describe("expanded maps", () => {
  it("splits Vietnam at its historical demarcation", () => {
    expect(COUNTRIES_VIETNAM[countryOwnerVietnam("Vietnam", 105.83, 21.03)].name).toBe("North Vietnam");
    expect(COUNTRIES_VIETNAM[countryOwnerVietnam("Vietnam", 106.63, 10.82)].name).toBe("South Vietnam");
  });
  it("distinguishes Bonn, East Berlin, and Soviet territory", () => {
    expect(COUNTRIES_COLD_WAR[countryOwnerColdWar("Germany", 7.1, 50.74)].name).toBe("West Germany");
    expect(COUNTRIES_COLD_WAR[countryOwnerColdWar("Germany", 13.41, 52.52)].name).toBe("East Germany");
    expect(COUNTRIES_COLD_WAR[countryOwnerColdWar("Ukraine", 30, 50)].name).toBe("USSR");
  });
  it("includes historical Atlantic countries and colonies", () => {
    const name = (source: string, lon: number, lat: number) => COUNTRIES_ATLANTIC_1939[countryOwnerAtlantic1939(source, lon, lat)]?.name;
    expect(name("United States of America", -77, 39)).toBe("USA");
    expect(name("Nigeria", 8, 9)).toBe("British Empire");
    expect(name("Algeria", 2, 28)).toBe("France");
    expect(name("Estonia", 25, 59)).toBe("Estonia");
  });
  it("registers every new map with ownership for every world-atlas land source", async () => {
    for (const source of Object.keys(expandedOwners)) {
      const sc = SCENARIOS.find((sc) => sc.map.source === source);
      expect(sc).toBeDefined();
      if (!sc?.map.source) continue;
      const hm = await historicalMap(sc.map.source);
      for (const country of COUNTRIES_WORLD) if (countryOnMap(country.sources[0], hm.bounds)) expect(hm.owner(country.sources[0], 0, 0), `${source}: ${country.name}`).toBeGreaterThanOrEqual(0);
    }
  });
  it("keeps Asian and American countries off the Africa maps", () => {
    for (const list of [COUNTRIES_AFRICA, COUNTRIES_COLONIAL_AFRICA, AFRICA_1960_COUNTRIES]) {
      const sources = list.flatMap((c) => c.sources), names = list.map((c) => c.name);
      for (const off of ["Laos", "Vietnam", "Cambodia", "Canada", "Brazil", "Australia"]) {
        expect(sources).not.toContain(off); expect(names).not.toContain(off);
      }
    }
  });
  it("has one British Empire and no separate UK on Atlantic 1939", () => {
    const names = COUNTRIES_ATLANTIC_1939.map((c) => c.name);
    expect(names).not.toContain("UK");
    expect(names.filter((n) => n === "British Empire")).toHaveLength(1);
    expect(COUNTRIES_ATLANTIC_1939[countryOwnerAtlantic1939("United Kingdom", -1, 52)].name).toBe("British Empire");
  });
  it("never gives Canada to the French Empire", () => {
    for (const list of [COUNTRIES_ATLANTIC_1939, COUNTRIES_ATLANTIC_COLONIAL, COUNTRIES_WW2_WORLD, COUNTRIES_1790])
      expect(list.find((c) => c.sources.includes("Canada"))?.name).not.toBe("French Empire");
  });
});
