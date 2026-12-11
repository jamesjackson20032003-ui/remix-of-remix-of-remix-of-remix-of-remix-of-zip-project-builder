import { describe, expect, it } from "vitest";
import { COLOURS_ONLY, FULL_DISPLAY, parseDisplaySettings, presetOf } from "./displaySettings";

describe("display settings", () => {
  it("defaults to every layer on", () => {
    expect(parseDisplaySettings(null)).toEqual(FULL_DISPLAY);
    expect(presetOf(parseDisplaySettings(null))).toBe("full");
  });

  it("colours-only preset hides names, borders, guards, fronts and radar rings", () => {
    expect(COLOURS_ONLY.countryNames).toBe(false);
    expect(COLOURS_ONLY.borders).toBe(false);
    expect(COLOURS_ONLY.guards).toBe(false);
    expect(COLOURS_ONLY.fronts).toBe(false);
    expect(COLOURS_ONLY.airDefense).toBe(false);
    expect(presetOf({ ...COLOURS_ONLY })).toBe("colours");
  });

  it("a single toggled layer counts as a custom mix", () => {
    expect(presetOf({ ...FULL_DISPLAY, guards: true })).toBe("custom");
  });

  it("keeps saved choices and ignores junk", () => {
    const s = parseDisplaySettings(JSON.stringify({ countryNames: false, borders: "no", bogus: true }));
    expect(s.countryNames).toBe(false);
    expect(s.borders).toBe(true);
    expect(parseDisplaySettings("{not json")).toEqual(FULL_DISPLAY);
  });

  it("silos, missiles and SAM launchers are separate switches, kept in colours-only", () => {
    expect(FULL_DISPLAY.silos && FULL_DISPLAY.missiles && FULL_DISPLAY.sams).toBe(true);
    expect(COLOURS_ONLY.silos && COLOURS_ONLY.missiles && COLOURS_ONLY.sams).toBe(true);
    const s = parseDisplaySettings(JSON.stringify({ silos: false, missiles: false, sams: false }));
    expect([s.silos, s.missiles, s.sams, s.airDefense]).toEqual([false, false, false, true]);
  });

  it("country names default to written names, and flags-only is remembered", () => {
    expect(FULL_DISPLAY.countryFlagsOnly).toBe(false);
    expect(parseDisplaySettings(JSON.stringify({ countryFlagsOnly: true })).countryFlagsOnly).toBe(true);
    expect(presetOf({ ...FULL_DISPLAY, countryFlagsOnly: true })).toBe("custom");
  });
  it("biome map defaults off and persists when enabled", () => {
    expect(FULL_DISPLAY.biomeMap).toBe(false);
    expect(parseDisplaySettings(JSON.stringify({ biomeMap: true })).biomeMap).toBe(true);
  });
  it("city reserve text is off by default and can be switched back on", () => {
    expect(FULL_DISPLAY.citySupplyText).toBe(false);
    expect(COLOURS_ONLY.citySupplyText).toBe(false);
    expect(parseDisplaySettings(null).citySupplyText).toBe(false);
    expect(parseDisplaySettings(JSON.stringify({ citySupplyText: true })).citySupplyText).toBe(true);
    expect(presetOf({ ...FULL_DISPLAY, citySupplyText: true })).toBe("custom");
  });
  it("hybrid political underlay defaults on and can be saved off independently of map mode", () => {
    expect(FULL_DISPLAY.politicalUnderlay).toBe(true);
    const saved = parseDisplaySettings(JSON.stringify({ politicalUnderlay: false, populationDensity: true }));
    expect(saved.politicalUnderlay).toBe(false);
    expect(saved.populationDensity).toBe(true);
    expect(parseDisplaySettings(JSON.stringify({ biomeMap: true })).politicalUnderlay).toBe(true);
  });
});
