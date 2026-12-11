import { describe, expect, it } from "vitest";
import { COUNTRIES_UK_IRELAND_COUNTIES, countyOwner } from "./ukIrelandCounties.data";
const at = (s: string, lon: number, lat: number) => COUNTRIES_UK_IRELAND_COUNTIES[countyOwner(s, lon, lat)]?.name;
describe("UK and Ireland counties", () => {
  it("has 134 counties plus France", () => expect(COUNTRIES_UK_IRELAND_COUNTIES).toHaveLength(135));
  it("places cities in their real counties", () => {
    expect(at("United Kingdom", -1.55, 53.8)).toBe("West Yorkshire");
    expect(at("United Kingdom", -3.18, 51.48)).toBe("Cardiff");
    expect(at("United Kingdom", -4.25, 55.86)).toBe("Glasgow City");
    expect(at("United Kingdom", -5.93, 54.6)).toBe("Antrim");
    expect(at("Ireland", -8.47, 51.9)).toBe("Cork");
    expect(at("Ireland", -6.26, 53.35)).toBe("Dublin");
  });
});
