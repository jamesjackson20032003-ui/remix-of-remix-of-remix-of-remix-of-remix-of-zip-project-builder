import { describe, expect, it } from "vitest";
import { COUNTRIES_KOREA, countryOwnerKorea } from "./korea1950.data";
import { COUNTRIES_CHINA_220, countryOwnerChina220 } from "./china220.data";
import { COUNTRIES_CIVIL_WAR, countryOwnerCivilWar } from "./civilWar1861.data";
import { COUNTRIES_BRITISH_ISLES, countryOwnerBritishIsles } from "./britishIsles.data";
import { COUNTRIES_AMERICAS, countryOwnerAmericas } from "./americas.data";
import { COUNTRIES_AFRICA, countryOwnerAfrica } from "./africaModern.data";
import { COUNTRIES_COLONIAL_AFRICA, countryOwnerColonialAfrica } from "./africaColonial.data";
import { COUNTRIES_WORLD, countryOwnerWorld } from "./worldModern.data";
import { SCENARIOS } from "./scenarios";

const kn = (s: string, lon: number, lat: number) => COUNTRIES_KOREA[countryOwnerKorea(s, lon, lat)]?.name;
const cn = (s: string, lon: number, lat: number) => COUNTRIES_CHINA_220[countryOwnerChina220(s, lon, lat)]?.name;
const wn = (s: string, lon: number, lat: number) => COUNTRIES_CIVIL_WAR[countryOwnerCivilWar(s, lon, lat)]?.name;
const bn = (s: string, lon: number, lat: number) => COUNTRIES_BRITISH_ISLES[countryOwnerBritishIsles(s, lon, lat)]?.name;

describe("Korea 1950 ownership", () => {
  it("splits at the 38th parallel and colors the neighbors", () => {
    expect(kn("North Korea", 127.5, 39.5)).toBe("North Korea");
    expect(kn("South Korea", 127.5, 36.5)).toBe("South Korea");
    expect(kn("South Korea", 126.5, 38.4)).toBe("North Korea");
    expect(kn("China", 115, 40)).toBe("China");
    expect(kn("Russia", 131, 43)).toBe("Soviet Union");
    expect(kn("Japan", 130, 34)).toBe("Japan");
  });
});

describe("Three Kingdoms ownership", () => {
  it("assigns the three kingdoms and the outside peoples", () => {
    expect(cn("China", 110, 37)).toBe("Wei");
    expect(cn("China", 90, 40)).toBe("Wei"); // Western Regions
    expect(cn("China", 104, 30.5)).toBe("Shu Han");
    expect(cn("China", 115, 28)).toBe("Eastern Wu");
    expect(cn("Vietnam", 106, 20)).toBe("Eastern Wu"); // Jiaozhou
    expect(cn("Taiwan", 121, 23.7)).toBe("Eastern Wu");
    expect(cn("North Korea", 127, 42)).toBe("Goguryeo");
    expect(cn("China", 88, 32)).toBe("Qiang");
    expect(cn("China", 100, 44)).toBe("Xianbei");
    expect(cn("South Korea", 126, 36)).toBe("Baekje");
    expect(cn("South Korea", 127.5, 36)).toBe("Silla");
  });
});

describe("Civil War 1861 ownership", () => {
  it("splits Union, Confederacy, territories and neighbors", () => {
    expect(wn("United States of America", -90, 44)).toBe("Union"); // Iowa
    expect(wn("United States of America", -77, 40.2)).toBe("Union"); // Pennsylvania
    expect(wn("United States of America", -121, 38)).toBe("Union"); // California
    expect(wn("United States of America", -122, 44)).toBe("Union"); // Oregon
    expect(wn("United States of America", -98, 38.5)).toBe("Union"); // Kansas
    expect(wn("United States of America", -90, 33)).toBe("Confederacy"); // Mississippi
    expect(wn("United States of America", -78.5, 37.3)).toBe("Confederacy"); // Virginia
    expect(wn("United States of America", -99, 31.5)).toBe("Confederacy"); // Texas
    expect(wn("United States of America", -112, 32.8)).toBe("Confederacy"); // Confederate Arizona
    expect(wn("United States of America", -101.5, 46)).toBe("Dakota Territory");
    expect(wn("United States of America", -112, 40)).toBe("Utah Territory");
    expect(wn("United States of America", -105.5, 34)).toBe("New Mexico Territory");
    expect(wn("United States of America", -97, 35.5)).toBe("Indian Territory");
    expect(wn("United States of America", -119, 39.5)).toBe("Nevada Territory");
    expect(wn("United States of America", -111.5, 40.5)).toBe("Utah Territory");
    expect(wn("United States of America", -105, 39.5)).toBe("Colorado Territory");
    expect(wn("United States of America", -110, 47)).toBe("Idaho Territory");
    expect(wn("United States of America", -120.5, 47.5)).toBe("Washington Territory");
    expect(wn("Canada", -100, 52)).toBe("Canada");
    expect(wn("Mexico", -104, 28)).toBe("Mexico");
    expect(wn("United States of America", -150, 62)).toBe("Russian America"); // Alaska
    expect(wn("United States of America", -157, 20)).toBe("Hawaii");
    expect(wn("Cuba", -79, 22)).toBe("Spanish Caribbean");
    expect(wn("Jamaica", -77, 18)).toBe("British West Indies");
    expect(wn("Haiti", -72.5, 19)).toBe("Haiti");
  });
});

describe("British Isles ownership", () => {
  it("assigns the home nations and the island's neighbors", () => {
    expect(bn("United Kingdom", -4.2, 56.8)).toBe("Scotland");
    expect(bn("United Kingdom", -1.5, 52.5)).toBe("England");
    expect(bn("United Kingdom", -3.8, 52.2)).toBe("Wales");
    expect(bn("United Kingdom", -6.5, 54.7)).toBe("Northern Ireland");
    expect(bn("Ireland", -8.5, 53.3)).toBe("Ireland");
    expect(bn("Ireland", -6.3, 52.3)).toBe("Ireland");
    expect(bn("Isle of Man", -4.5, 54.2)).toBe("Isle of Man");
    expect(bn("France", -1.5, 49)).toBe("France");
    expect(bn("Belgium", 3, 51)).toBe(undefined); // outside the map's bounds
  });
});

describe("Americas ownership", () => {
  it("maps modern nations across both continents", () => {
    expect(COUNTRIES_AMERICAS[countryOwnerAmericas("United States of America", -100, 45)]?.name).toBe("USA");
    expect(COUNTRIES_AMERICAS[countryOwnerAmericas("Brazil", -52, -10)]?.name).toBe("Brazil");
    expect(COUNTRIES_AMERICAS[countryOwnerAmericas("Argentina", -65, -40)]?.name).toBe("Argentina");
    expect(COUNTRIES_AMERICAS[countryOwnerAmericas("Colombia", -74, 4)]?.name).toBe("Colombia");
    expect(countryOwnerAmericas("France", -53, 5)).toBe(-1); // French Guiana stays background
  });
});

describe("new Africa and world maps", () => {
  it("maps modern African countries", () => {
    expect(COUNTRIES_AFRICA[countryOwnerAfrica("Nigeria")]?.name).toBe("Nigeria");
    expect(COUNTRIES_AFRICA[countryOwnerAfrica("Dem. Rep. Congo")]?.name).toBe("DR Congo");
    expect(COUNTRIES_AFRICA[countryOwnerAfrica("South Africa")]?.name).toBe("South Africa");
    expect(COUNTRIES_AFRICA[countryOwnerAfrica("Saudi Arabia")]?.name).toBe("Saudi Arabia"); // edge land is claimed too
  });

  it("groups 1914 territories under their colonial rulers", () => {
    expect(COUNTRIES_COLONIAL_AFRICA[countryOwnerColonialAfrica("Kenya")]?.name).toBe("British Empire");
    expect(COUNTRIES_COLONIAL_AFRICA[countryOwnerColonialAfrica("Algeria")]?.name).toBe("French Empire");
    expect(COUNTRIES_COLONIAL_AFRICA[countryOwnerColonialAfrica("Namibia")]?.name).toBe("German Empire");
    expect(COUNTRIES_COLONIAL_AFRICA[countryOwnerColonialAfrica("Ethiopia")]?.name).toBe("Ethiopia");
    expect(COUNTRIES_COLONIAL_AFRICA[countryOwnerColonialAfrica("Saudi Arabia")]?.name).toBe("Ottoman Empire"); // Arabia is Ottoman in 1914
  });

  it("includes countries worldwide and registers all three scenarios", () => {
    expect(COUNTRIES_WORLD[countryOwnerWorld("Brazil")]?.name).toBe("Brazil");
    expect(COUNTRIES_WORLD[countryOwnerWorld("Japan")]?.name).toBe("Japan");
    expect(SCENARIOS.map((scenario) => scenario.id)).toEqual(expect.arrayContaining(["africaModern", "africaColonial", "worldModern"]));
  });
});
