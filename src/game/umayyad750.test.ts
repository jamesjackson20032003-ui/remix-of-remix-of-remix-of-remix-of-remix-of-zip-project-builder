import { describe, expect, it } from "vitest";
import { UMAYYAD_COUNTRIES, umayyadOwner } from "./umayyad750.data";
const at = (source: string, lon: number, lat: number) => UMAYYAD_COUNTRIES[umayyadOwner(source, lon, lat)]?.name;
describe("late Umayyad geography", () => {
  it("unifies Damascus, Córdoba, Kairouan, Persia and Sindh", () => {
    for (const [source, lon, lat] of [["Syria", 36.3, 33.5], ["Spain", -4.78, 37.89], ["Tunisia", 10.1, 35.7], ["Iran", 51.4, 32.7], ["Pakistan", 68.4, 25.4]] as const) expect(at(source, lon, lat)).toBe("Umayyad Caliphate");
  });
  it("keeps the named neighboring kingdoms separate", () => {
    expect(at("France", 2.35, 48.86)).toBe("Frankish Kingdom");
    expect(at("Italy", 9.16, 45.18)).toBe("Kingdom of the Lombards");
    expect(at("Turkey", 28.98, 41.01)).toBe("Byzantine Empire");
    expect(at("Spain", -5.13, 43.35)).toBe("Kingdom of Asturias");
    expect(at("Sudan", 30.47, 18.22)).toBe("Makuria");
  });
  it("does not apply a straight latitude cut through all Anatolia", () => {
    expect(at("Turkey", 30.7, 37)).toBe("Byzantine Empire");
    expect(at("Turkey", 38, 37)).toBe("Umayyad Caliphate");
  });
});