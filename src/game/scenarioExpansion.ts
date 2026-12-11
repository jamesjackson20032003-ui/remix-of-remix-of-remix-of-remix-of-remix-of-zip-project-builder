import type { Scenario } from "./scenarios";
import type { HistoricCountry } from "./pacific1941.data";
import { DARK_AGES_CAPITALS } from "./darkAges800.data";
import { DARK_AGES_COUNTRIES, DARK_AGES_TERRITORY_CAPITALS } from "./darkAgesTerritories.data";
import { COUNTRIES_UK_IRELAND_COUNTIES } from "./ukIrelandCounties.data";
import { UMAYYAD_COUNTRIES, UMAYYAD_CAPITALS } from "./umayyad750.data";
import { ROMAN_COUNTRIES, MALI_COUNTRIES, AFRICA_1960_COUNTRIES, GERMANY_COUNTRIES, WAR_1812_COUNTRIES, PHILIPPINE_COUNTRIES, CORPORATE_COUNTRIES, CORPORATE_CAPITALS, type ExpansionSource } from "./scenarioExpansion.data";

export function extraScenarios(base: Scenario, world: Scenario): Scenario[] {
  const make = (id: ExpansionSource, name: string, countries: HistoricCountry[], date: string, width: number, height: number): Scenario => ({
    ...base, id, name, map: { src: "", source: id, width, height }, startDate: date, alliances: [], initialWars: [],
    empires: countries.map((c, i) => ({ name: c.name, color: c.color, personality: { ...base.empires[i % base.empires.length].personality } })),
  });
  return [
    { ...make("umayyad750", "Umayyad Caliphate, circa 750", UMAYYAD_COUNTRIES, "0749-01-01", 1400, 900), capitals: UMAYYAD_CAPITALS },
    make("ukIrelandCounties", "UK and Ireland Counties", COUNTRIES_UK_IRELAND_COUNTIES, "2024-01-01", 900, 1150),
    { ...make("darkAgesTerritories800", "Dark Ages, 800 — Kingdoms", DARK_AGES_COUNTRIES, "0800-12-25", 1200, 1250), capitals: DARK_AGES_TERRITORY_CAPITALS },
    { ...make("darkAges800", "Dark Ages 800: Capital Start", DARK_AGES_CAPITALS.map((c, i) => ({ name: c.realm, color: base.empires[i % base.empires.length].color, sources: [], faction: c.realm })), "0800-01-01", 1200, 1250), start: "capitals", capitals: DARK_AGES_CAPITALS, winShare: .6, economy: { startCoins: 150, landIncome: .008, cityIncome: 6, capitalLoss: .5 }, rebellionRate: .5 },
    { ...make("corporate2100", "Corporate World, 2100 (fictional)", CORPORATE_COUNTRIES, "2100-01-01", 1200, 700), capitals: CORPORATE_CAPITALS },
    make("africa1960", "Africa, December 1960", AFRICA_1960_COUNTRIES, "1960-12-31", 720, 760),
    { ...make("roman117", "Roman Empire, 117 AD", ROMAN_COUNTRIES, "0117-01-01", 1000, 1050), capitals: [{ realm: "Roman Empire", name: "Rome", lon: 12.5, lat: 41.9 }, { realm: "Parthian Empire", name: "Ctesiphon", lon: 44.58, lat: 33.09 }, { realm: "Kingdom of Kush", name: "Meroe", lon: 33.73, lat: 16.94 }, { realm: "Kingdom of Aksum", name: "Aksum", lon: 38.72, lat: 14.13 }] },
    { ...make("mali1325", "Mansa Musa's Mali, 1325", MALI_COUNTRIES, "1325-01-01", 900, 950), capitals: [{ realm: "Mali Empire", name: "Niani (traditional site)", lon: -8.43, lat: 11.38 }, { realm: "Mossi Kingdoms", name: "Ouagadougou", lon: -1.52, lat: 12.37 }, { realm: "Kanem Empire", name: "Njimi", lon: 15.5, lat: 14.7 }] },
    { ...make("germany1949", "Divided Germany, October 1949", GERMANY_COUNTRIES, "1949-10-07", 1000, 1100), capitals: [{ realm: "West Germany", name: "Bonn", lon: 7.1, lat: 50.74 }, { realm: "East Germany", name: "East Berlin", lon: 13.43, lat: 52.53 }, { realm: "West Berlin", name: "West Berlin", lon: 13.3, lat: 52.5 }, { realm: "Saar Protectorate", name: "Saarbrucken", lon: 6.99, lat: 49.23 }] },
    { ...make("war1812", "War of 1812", WAR_1812_COUNTRIES, "1812-06-18", 1100, 800), initialWars: [["United States", "British Empire"], ["United States", "Tecumseh's Confederacy"]], capitals: [{ realm: "United States", name: "Washington", lon: -77.04, lat: 38.91 }, { realm: "British Empire", name: "Quebec (colonial seat)", lon: -71.21, lat: 46.81 }, { realm: "Tecumseh's Confederacy", name: "Prophetstown", lon: -86.84, lat: 40.5 }] },
    make("philippinesProvinces", "Philippines Provinces, 2023", PHILIPPINE_COUNTRIES, "2023-01-01", 800, 1150),
    { ...world, id: "capitalDefense", name: "Capital Defense", map: { ...world.map, source: "capitalDefense" }, start: "capitals", initialWars: [], startDate: "2026-01-01" },
  ];
}