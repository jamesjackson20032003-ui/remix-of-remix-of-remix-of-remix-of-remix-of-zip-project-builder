import { describe, expect, it } from "vitest";
import { capitalCandidates, majorCities } from "./majorCities";
import { placeCapitals, placeImportantCities } from "./capitals";
import { usaCity } from "./usaCities.data";
import { fallbackTowns } from "./fallbackCities";

describe("curated capitals and major cities", () => {
  it("uses the real capital, not the largest city", () => {
    expect(majorCities("United States", 2026)?.capitals[0].name).toBe("Washington");
    expect(majorCities("Turkey", 2026)?.capitals[0].name).toBe("Ankara");
    expect(majorCities("Australia", 2026)?.capitals[0].name).toBe("Canberra");
  });
  it("always lists the largest city among the top three", () => {
    expect(majorCities("United States", 2026)?.cities[0].name).toBe("New York");
    expect(majorCities("Turkey", 2026)?.cities[0].name).toBe("Istanbul");
    expect(majorCities("Australia", 2026)?.cities[0].name).toBe("Sydney");
  });
  it("follows capital changes over time", () => {
    expect(majorCities("Pakistan", 1950)?.capitals[0].name).toBe("Karachi");
    expect(majorCities("Pakistan", 2026)?.capitals[0].name).toBe("Islamabad");
    expect(capitalCandidates(majorCities("USSR", 1961), undefined, 1961)[0].name).toBe("Moscow");
  });
  it("leaves maps before 1500 to their own cities", () => {
    expect(majorCities("France", 1259)).toBeUndefined();
  });
});

describe("US states", () => {
  it("each state has two cities besides its capital", () => {
    expect(usaCity("Arizona").map((c) => c.name)).toEqual(["Tucson", "Yuma"]);
    expect(usaCity("Alabama").map((c) => c.name)).toEqual(["Birmingham", "Huntsville"]);
    expect(usaCity("Texas")).toHaveLength(2);
  });
});

describe("city placement", () => {
  // 10x10 map, one realm on the left half, projected 1 cell per degree.
  const w = 10, h = 10, owner = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < 5; x++) owner[y * w + x] = 0;
  const project = (lon: number, lat: number): [number, number] => [lon, lat];
  it("an off-map capital falls back to the realm's largest real town", () => {
    const caps = placeCapitals(w, h, project, owner, ["Realm"], "test", () => [{ name: "Far", lon: 50, lat: 50 }], [{ name: "Town", lon: 1.5, lat: 1.5 }]);
    expect(caps[0]?.name).toBe("Town");
  });
  it("cities use real towns before placeholder names", () => {
    const caps = placeCapitals(w, h, project, owner, ["Realm"], "test", () => [{ name: "Cap", lon: 0.5, lat: 0.5 }]);
    const cities = placeImportantCities(w, h, owner, ["Realm"], caps, project, () => [], [{ name: "Port", lon: 4.5, lat: 8.5 }]);
    expect(cities[0].map((c) => c.name)).toEqual(["Port"]);
  });
  it("ships backup towns for every country", () => {
    expect(fallbackTowns().length).toBeGreaterThan(3000);
  });
});
