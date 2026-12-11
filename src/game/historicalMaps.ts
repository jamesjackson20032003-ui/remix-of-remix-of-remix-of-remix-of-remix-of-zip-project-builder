// Registry of vector-map sources: bounds, ownership table and loading message per scenario.
import type { Scenario } from "./scenarios";
import { REGIONAL_BOUNDS, expandedOwners, type ExpandedSource } from "./expandedMaps.data";
import { EXPANSION_BOUNDS, EXPANSION_OWNERS, CORPORATE_COUNTRIES } from "./scenarioExpansion.data";
import { DARK_AGES_BOUNDS } from "./darkAges800.data";
import { darkAgesOwner } from "./darkAgesTerritories.data";

type Source = NonNullable<Scenario["map"]["source"]>;
export interface HistoricalMap {
  loading: string;
  bounds: { west: number; east: number; south: number; north: number };
  owner: (source: string, lon: number, lat: number) => number;
}

export async function historicalMap(source: Source): Promise<HistoricalMap> {
  if (source === "umayyad750") {
    const m = await import("./umayyad750.data");
    return { loading: "Drawing the Umayyad Caliphate", bounds: m.UMAYYAD_BOUNDS, owner: m.umayyadOwner };
  }
  if (source === "ukIrelandCounties") {
    const m = await import("./ukIrelandCounties.data");
    return { loading: "Drawing UK and Ireland counties", bounds: m.UK_IRELAND_COUNTIES_BOUNDS, owner: m.countyOwner };
  }
  if (source in EXPANSION_BOUNDS) {
    const key = source as keyof typeof EXPANSION_BOUNDS;
    return { loading: "Drawing historical borders", bounds: EXPANSION_BOUNDS[key], owner: EXPANSION_OWNERS[key] };
  }
  if (source === "darkAges800") return { loading: "Placing Dark Ages capitals", bounds: DARK_AGES_BOUNDS, owner: () => -1 };
  if (source === "darkAgesTerritories800") return { loading: "Drawing Dark Ages kingdoms", bounds: DARK_AGES_BOUNDS, owner: darkAgesOwner };
  if (source === "corporate2100" || source === "capitalDefense") {
    const m = await import("./worldModern.data");
    return { loading: "Drawing the world", bounds: m.WORLD_BOUNDS, owner: source === "corporate2100" ? (s) => CORPORATE_COUNTRIES.findIndex((c) => c.sources.includes(s)) : m.countryOwnerWorld };
  }
  if (source in REGIONAL_BOUNDS) {
    const key = source as ExpandedSource;
    return { loading: "Drawing country borders", bounds: REGIONAL_BOUNDS[key], owner: expandedOwners[key] };
  }
  const { EUROPE_BOUNDS, countryOwner1939 } = await import("./europe1939.data");
  switch (source) {
    case "modern":
      return { loading: "Drawing Europe today", bounds: EUROPE_BOUNDS, owner: (await import("./europeModern.data")).countryOwnerModern };
    case "asiaModern": {
      const m = await import("./asiaModern.data");
      return { loading: "Drawing modern Asia", bounds: m.ASIA_BOUNDS, owner: m.countryOwnerAsia };
    }
    case "usaStates":
      return { loading: "Drawing the USA states", bounds: EUROPE_BOUNDS, owner: (await import("./usaStates.data")).stateOwner };
    case "pacific1941": {
      const m = await import("./pacific1941.data");
      return { loading: "Drawing the Pacific, 1941", bounds: m.PACIFIC_BOUNDS, owner: m.countryOwnerPacific };
    }
    case "napoleon1805":
      return { loading: "Drawing Europe, 1805", bounds: EUROPE_BOUNDS, owner: (await import("./napoleon1805.data")).countryOwner1805 };
    case "korea1950": {
      const m = await import("./korea1950.data");
      return { loading: "Drawing Korea, 1950", bounds: m.KOREA_BOUNDS, owner: m.countryOwnerKorea };
    }
    case "china220": {
      const m = await import("./china220.data");
      return { loading: "Drawing China, 220", bounds: m.CHINA_220_BOUNDS, owner: m.countryOwnerChina220 };
    }
    case "civilWar1861": {
      const m = await import("./civilWar1861.data");
      return { loading: "Drawing America, 1861", bounds: m.CIVIL_WAR_BOUNDS, owner: m.countryOwnerCivilWar };
    }
    case "americas": {
      const m = await import("./americas.data");
      return { loading: "Drawing the Americas", bounds: m.AMERICAS_BOUNDS, owner: m.countryOwnerAmericas };
    }
    case "britishIsles": {
      const m = await import("./britishIsles.data");
      return { loading: "Drawing the British Isles", bounds: m.BRITISH_ISLES_BOUNDS, owner: m.countryOwnerBritishIsles };
    }
    case "africaModern": {
      const m = await import("./africaModern.data");
      return { loading: "Drawing modern Africa", bounds: m.AFRICA_BOUNDS, owner: m.countryOwnerAfrica };
    }
    case "africaColonial": {
      const m = await import("./africaColonial.data");
      return { loading: "Drawing colonial Africa, 1914", bounds: m.COLONIAL_AFRICA_BOUNDS, owner: m.countryOwnerColonialAfrica };
    }
    case "worldModern": {
      const m = await import("./worldModern.data");
      return { loading: "Drawing the modern world", bounds: m.WORLD_BOUNDS, owner: m.countryOwnerWorld };
    }
    default:
      return { loading: "Drawing Europe, 1939", bounds: EUROPE_BOUNDS, owner: countryOwner1939 };
  }
}
