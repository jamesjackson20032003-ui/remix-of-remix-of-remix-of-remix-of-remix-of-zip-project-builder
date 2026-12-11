import { describe, expect, it } from "vitest";
import { countryFlag, generatedFlag, pickFlag, rerollFlag, resolveFlag, restoreFlag } from "./flags";
import { OPENFRONT_FLAGS } from "./openfrontFlags.data";
import type { Empire, GameState } from "./state";

describe("accurate flags and randomisation", () => {
  it("shows an uploaded flag during random mode and clears it when restored or rerolled", () => {
    const e = { name: "Home", flagSvg: "data:image/png;base64,YWJj" } as Empire;
    const g = { flagRandomMode: true } as GameState;
    expect(countryFlag(g, e).src).toBe("data:image/png;base64,YWJj");
    restoreFlag(e);
    expect(e.flagSvg).toBeUndefined();
    e.flagSvg = "data:image/png;base64,YWJj";
    rerollFlag(e);
    expect(e.flagSvg).toBeUndefined();
    expect(countryFlag(g, e).kind).toBe("generated");
  });
  it("uses the Union Jack for UK and its pre-1801 variant for Britain", () => {
    expect(resolveFlag("UK", "2026-01-01").key).toBe("gb");
    expect(resolveFlag("British Empire", "1790-01-01").key).toBe("GB_1801");
    expect(resolveFlag("British Empire", "1939-09-01").src).toBeTruthy();
  });
  it("uses era-correct US star counts rather than fifty stars in every scenario", () => {
    expect(resolveFlag("USA", "2026-01-01").key).toBe("us");
    expect(resolveFlag("United States", "1812-06-18").key).toBe("US_1818");
    expect(resolveFlag("Union", "1861-04-12").key).toBe("US_1861");
    expect(resolveFlag("Union", "1861-07-04").key).toBe("US_1863");
    expect(resolveFlag("United States", "1939-09-01").key).toBe("US_1959");
    expect(resolveFlag("USA", "1960-07-04").key).toBe("us");
  });
  it("does not substitute Russian or modern flags for historic states", () => {
    expect(resolveFlag("USSR", "1939-09-01").key).toBe("SUHH_1955");
    expect(resolveFlag("Soviet Union", "1961-01-01").key).toBe("SUHH_1991");
    expect(resolveFlag("Qing Empire", "1900-01-01").key).toBe("qing");
    expect(resolveFlag("Cao Wei", "0220-01-01").src).toBeNull();
  });
  it("keeps original flag identity after rename and country slot changes", () => {
    const e = { id: 4, name: "Renamed", flagIdentity: "United Kingdom" } as Empire;
    const g = { sc: { startDate: "2026-01-01", map: { source: "worldModern" } } } as GameState;
    expect(countryFlag(g, e).key).toBe("gb"); e.id = 0;
    expect(countryFlag(g, e).key).toBe("gb");
    rerollFlag(e); const rerolled = countryFlag(g, e); expect(rerolled.kind).toBe("generated");
    expect(countryFlag(g, e)).toEqual(rerolled); rerollFlag(e); expect(countryFlag(g, e).key).not.toBe(rerolled.key);
    delete e.flagSeed; expect(countryFlag(g, e).key).toBe("gb");
    g.flagRandomMode = true; expect(countryFlag(g, e).kind).toBe("generated");
    g.flagRandomMode = false; expect(countryFlag(g, e).key).toBe("gb");
    expect(generatedFlag(123)).toEqual(generatedFlag(123));
  });
  it("gives countries without a verified flag a randomised one", () => {
    const e = { id: 2, name: "Zorblax Imaginaria", flagIdentity: "Zorblax Imaginaria" } as Empire;
    const g = { sc: { startDate: "0222-01-01", map: { source: "worldModern" } } } as GameState;
    expect(countryFlag(g, e).kind).toBe("generated");
    expect(new Set(Array.from({ length: 40 }, (_, i) => generatedFlag(i * 7919).src)).size).toBeGreaterThan(30);
  });
});
describe("hybrid flag sources", () => {
  it("covers every modern country through the offline bundle with FlagCDN as backup", () => {
    const bahamas = resolveFlag("Bahamas", "2026-01-01");
    expect(bahamas.key).toBe("bs");
    expect(bahamas.src).toBeTruthy();
    expect(bahamas.fallbacks).toEqual(["https://flagcdn.com/bs.svg"]);
    expect(resolveFlag("Dem. Rep. Congo", "2026-01-01").key).toBe("cd");
    expect(resolveFlag("Côte d'Ivoire", "2026-01-01").key).toBe("ci");
  });
  it("keeps curated artwork first and adds bundled and CDN backups", () => {
    const fr = resolveFlag("France", "2026-01-01");
    expect(fr.key).toBe("fr");
    expect(fr.fallbacks?.at(-1)).toBe("https://flagcdn.com/fr.svg");
  });
  it("never shows a modern design outside the years it was used", () => {
    expect(resolveFlag("Iran", "1960-01-01").key).toBe("wm_State_flag_of_Iran_1964_1980");
    expect(resolveFlag("South Africa", "1960-12-31").key).toBe("wm_Flag_of_South_Africa_1928_1994_dark_colors");
    expect(resolveFlag("Hungary", "1939-09-01").key).not.toBe("hu");
    expect(resolveFlag("Czechoslovakia", "1939-09-01").src).toBeTruthy();
    expect(resolveFlag("Estonia", "1939-09-01").src).toBeTruthy();
    expect(resolveFlag("Bahamas", "1960-01-01").src).toBeNull();
    expect(resolveFlag("Ghana", "1965-01-01").src).toBeNull();
    expect(resolveFlag("France", "1805-01-01").key).toBe("fr");
    expect(resolveFlag("France", "1259-01-01").key).not.toBe("fr");
  });
  it("uses US state flags on the USA map, not the country of Georgia", () => {
    const g = { sc: { startDate: "2026-01-01", map: { source: "usaStates" } } } as GameState;
    expect(countryFlag(g, { id: 1, name: "Georgia" } as Empire).src).toBe("https://flagcdn.com/us-ga.svg");
    expect(countryFlag(g, { id: 2, name: "New York" } as Empire).src).toBe("https://flagcdn.com/us-ny.svg");
    const world = { sc: { startDate: "2026-01-01", map: { source: "worldModern" } } } as GameState;
    expect(countryFlag(world, { id: 1, name: "Georgia" } as Empire).key).toBe("wm_Flag_of_Georgia");
  });
  it("falls back to heraldry when every real source fails", () => {
    const g = { sc: { startDate: "2026-01-01", map: { source: "worldModern" } } } as GameState;
    const f = countryFlag(g, { id: 1, name: "Bahamas" } as Empire);
    expect(f.fallbacks?.at(-1)).toMatch(/^data:image\/svg\+xml/);
  });
});

describe("curated historical flags", () => {
  it("Russian Empire uses era-correct flags, never the modern tricolor", () => {
    expect(resolveFlag("Russian Empire", "1914-07-28").key).toBe("RU_1914");
    expect(resolveFlag("Russian Empire", "1870-01-01").key).toBe("RU_1883");
    expect(resolveFlag("Russian Empire", "1805-12-02").key).toBe("RU_STD");
  });
  it("East and West Germany have distinct flags", () => {
    expect(resolveFlag("East Germany", "1949-10-07").key).toBe("GDR");
    expect(resolveFlag("West Germany", "1961-08-13").key).toBe("FRG");
  });
  it("Austria-Hungary and the Confederacy get their own flags", () => {
    expect(resolveFlag("Austria-Hungary", "1914-07-28").key).toBe("AH");
    expect(resolveFlag("Confederacy", "1861-04-12").key).toBe("CSA_1863");
  });
});

describe("OpenFront flag library", () => {
  const asset = (name: string) => OPENFRONT_FLAGS.find((f) => f[0] === name)![2];
  it("ships the whole library (over 1,100 flags) with unique hosted images", () => {
    expect(OPENFRONT_FLAGS.length).toBeGreaterThanOrEqual(1100);
    expect(new Set(OPENFRONT_FLAGS.map((f) => f[2])).size).toBe(OPENFRONT_FLAGS.length);
  });
  it("gives named historical realms their library flag", () => {
    expect(resolveFlag("Abbasid Caliphate", "0800-01-01").src).toContain(asset("Abbasid Caliphate"));
    expect(resolveFlag("Roman Empire", "0117-01-01").kind).toBe("historical");
  });
  it("never lets the library replace era-guarded modern flags", () => {
    expect(resolveFlag("France", "2026-01-01").kind).toBe("modern");
    expect(resolveFlag("Germany", "1939-09-01").key).toBe("DE_1945");
    expect(resolveFlag("Germany", "1500-01-01").src).toBeNull();
  });
  it("uses a picked flag over everything until restored or rerolled", () => {
    const e = { id: 1, name: "Home", flagIdentity: "United Kingdom" } as Empire;
    const g = { flagRandomMode: true, sc: { startDate: "2026-01-01" } } as GameState;
    expect(pickFlag(e, "not-a-flag")).toBe(false);
    expect(pickFlag(e, asset("Mongol Empire"))).toBe(true);
    expect(countryFlag(g, e).kind).toBe("picked");
    expect(countryFlag(g, e).src).toContain(asset("Mongol Empire"));
    restoreFlag(e); g.flagRandomMode = false;
    expect(countryFlag(g, e).key).toBe("gb");
    pickFlag(e, asset("Mongol Empire")); rerollFlag(e);
    expect(countryFlag(g, e).kind).toBe("generated");
  });
});
