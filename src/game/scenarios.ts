// Scenarios are pure data: map source, empires, colors, alliances, AI personality.
import { COUNTRIES_1939 } from "./europe1939.data";
import { COUNTRIES_MODERN } from "./europeModern.data";
import { COUNTRIES_PACIFIC, type HistoricCountry } from "./pacific1941.data";
import { COUNTRIES_1805 } from "./napoleon1805.data";
import { COUNTRIES_KOREA } from "./korea1950.data";
import { COUNTRIES_CHINA_220 } from "./china220.data";
import { COUNTRIES_CIVIL_WAR } from "./civilWar1861.data";
import { COUNTRIES_AMERICAS } from "./americas.data";
import { COUNTRIES_BRITISH_ISLES } from "./britishIsles.data";
import { COUNTRIES_ASIA } from "./asiaModern.data";
import { USA_EMPIRES } from "./usaStates.data";
import { COUNTRIES_AFRICA } from "./africaModern.data";
import { COUNTRIES_COLONIAL_AFRICA } from "./africaColonial.data";
import { COUNTRIES_WORLD } from "./worldModern.data";
import { extraScenarios } from "./scenarioExpansion";
import type { ExpansionSource } from "./scenarioExpansion.data";
import type { RealmCapital } from "./capitalStart";
import { TUTORIAL } from "./tutorialScenario";
import { COUNTRIES_VIETNAM, COUNTRIES_COLD_WAR, COUNTRIES_ATLANTIC_1939, COUNTRIES_ATLANTIC_COLONIAL, COUNTRIES_WW1, COUNTRIES_NATO, COUNTRIES_COLONIAL_WORLD, COUNTRIES_MONGOL, COUNTRIES_MIDDLE_EAST, COUNTRIES_1790, COUNTRIES_WW2_WORLD, COUNTRIES_FALKLANDS, COUNTRIES_UKRAINE, COUNTRIES_THIRTY_YEARS, type ExpandedSource } from "./expandedMaps.data";
export interface Personality {
  aggression: number; // 0..1 — how early / often it attacks
  expandBias: number; // 0..1 — preference for open land over enemies
  naval: number; // 0..1 — chance of naval landings when boxed in
}

import type { CountryLeaders } from "./leaderTraits";

export interface EmpireDef {
  name: string;
  color: string;
  personality: Personality;
  flagPick?: string; // studio maps: flag library id
  flagSvg?: string; // studio maps: designed flag as an SVG data URL
  colonyOf?: string; // studio maps: parent country name; the colony starts as its puppet
  leaders?: CountryLeaders; // studio maps: custom ruler and field marshals
}

export interface ScenarioBloc {
  name: string;
  color: string;
  members: string[];
  leader: string;
  land: import("./customDiplomacy").LandPolicy;
  landTo: string;
  flagSvg?: string;
  flagPick?: string;
  ruler?: import("./leaderTraits").RulerDef;
}

export interface Scenario {
  id: string;
  name: string;
  map: { src: string; width: number; height: number; source?: "europe1939" | "modern" | "pacific1941" | "napoleon1805" | "korea1950" | "china220" | "civilWar1861" | "americas" | "britishIsles" | "asiaModern" | "usaStates" | "africaModern" | "africaColonial" | "worldModern" | ExpandedSource | ExpansionSource; rivers?: boolean; bg?: string; bridges?: boolean; bridgeMaxGap?: number };
  player: { name: string; color: string };
  empires: EmpireDef[];
  alliances: [string, string][];
  winShare: number;
  aiSpawn: { minRegion: number; minDistance: number };
  startTroops: number;
  start?: "capitals";
  capitals?: RealmCapital[];
  economy?: { startCoins?: number; landIncome?: number; cityIncome?: number; capitalLoss?: number };
  rebellionRate?: number;
  randomNames?: boolean; // generated maps pick fresh country names each game
  initialWars?: [string, string][]; // historical conflicts already active when play begins
  naps?: [string, string][]; // studio maps: starting non-aggression pacts
  defensivePacts?: [string, string][]; // studio maps: starting defensive pacts
  blocs?: ScenarioBloc[]; // studio maps: named alliances with their own flag, colour and land policy
  startDate?: string | undefined; // ISO date the in-game clock starts on; one day passes per tick
  custom?: import("./customMap").CustomMapData; // player-made studio map; terrain is built from its grid
  freeplay?: boolean; // real geography that starts unclaimed; countries are founded on open land (freeplay.ts)
}

const p = (aggression: number, expandBias: number, naval: number): Personality => ({
  aggression,
  expandBias,
  naval,
});

export const ATLANTIC: Scenario = {
  id: "atlantic",
  name: "Atlantic",
  map: { src: "/maps/atlantic.jpg", width: 570, height: 760, rivers: true },
  player: { name: "You", color: "#f5c542" },
  empires: [
    { name: "Vega", color: "#e0484f", personality: p(0.7, 0.5, 0.3) },
    { name: "Orion", color: "#3fb6a8", personality: p(0.4, 0.8, 0.2) },
    { name: "Kestrel", color: "#8bc34a", personality: p(0.5, 0.6, 0.4) },
    { name: "Talon", color: "#ff7a2f", personality: p(0.8, 0.3, 0.2) },
    { name: "Nyx", color: "#5b6bd6", personality: p(0.6, 0.5, 0.5) },
    { name: "Solace", color: "#f06fa8", personality: p(0.3, 0.9, 0.1) },
    { name: "Ardent", color: "#c9a227", personality: p(0.6, 0.6, 0.3) },
    { name: "Boreal", color: "#4fc3f7", personality: p(0.5, 0.7, 0.6) },
    { name: "Cinder", color: "#a1503a", personality: p(0.9, 0.2, 0.3) },
    { name: "Juniper", color: "#2e9e5b", personality: p(0.4, 0.7, 0.2) },
    { name: "Marrow", color: "#d9d4c7", personality: p(0.5, 0.5, 0.4) },
  ],
  alliances: [],
  winShare: 0.7,
  aiSpawn: { minRegion: 3000, minDistance: 63 },
  startTroops: 500,
  randomNames: true,
};


export const EUROPE_1939: Scenario = {
  ...ATLANTIC,
  id: "europe1939",
  name: "WW2 Europe, 1939",
  map: { src: "", width: 570, height: 760, source: "europe1939" },
  // No extra player empire: a tapped country is remapped to player slot zero.
  empires: COUNTRIES_1939.map((c, i) => ({
    name: c.name,
    color: c.color,
    personality: { ...ATLANTIC.empires[i % ATLANTIC.empires.length].personality },
  })),
  // No alliances: every country can attack every other country.
  alliances: [],
  randomNames: false,
};

export const EUROPE_MODERN: Scenario = {
  ...EUROPE_1939,
  id: "europeModern",
  name: "Modern Europe, 2026",
  map: { src: "", width: 570, height: 760, source: "modern" },
  empires: COUNTRIES_MODERN.map((c, i) => ({
    name: c.name,
    color: c.color,
    personality: { ...ATLANTIC.empires[(i * 7) % ATLANTIC.empires.length].personality },
  })),
  // Present-day blocs as starting alliances; god mode can change them.
  alliances: modernAlliances(),
};

function modernAlliances(): [string, string][] {
  const bloc = (f: string) => COUNTRIES_MODERN.filter((c) => c.bloc === f).map((c) => c.name);
  const out: [string, string][] = [];
  for (const f of ["NATO", "CSTO"]) {
    const m = bloc(f);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) out.push([m[i], m[j]]);
  }
  return out;
}

function historic(id: string, name: string, source: NonNullable<Scenario["map"]["source"]>, list: HistoricCountry[], blocs: string[]): Scenario {
  const out: [string, string][] = [];
  for (const f of blocs) {
    const m = list.filter((c) => c.faction === f).map((c) => c.name);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) out.push([m[i], m[j]]);
  }
  return {
    ...EUROPE_1939,
    id,
    name,
    map: { src: "", width: 570, height: 760, source },
    empires: list.map((c, i) => ({ name: c.name, color: c.color, personality: { ...ATLANTIC.empires[(i * 5) % ATLANTIC.empires.length].personality } })),
    alliances: out,
  };
}

export const PACIFIC_1941 = historic("pacific1941", "Pacific War, 1941", "pacific1941", COUNTRIES_PACIFIC, ["Axis", "Allies", "Soviets"]);
export const NAPOLEON_1805 = historic("napoleon1805", "Napoleonic Europe, 1805", "napoleon1805", COUNTRIES_1805, ["French", "Coalition"]);

export const KOREA_1950: Scenario = {
  ...historic("korea1950", "Korean War, 1950", "korea1950", COUNTRIES_KOREA, []),
  map: { src: "", width: 500, height: 680, source: "korea1950" },
  initialWars: [["North Korea", "South Korea"]],
  startTroops: 900,
};

export const CHINA_220: Scenario = {
  ...historic("china220", "Three Kingdoms China, 220", "china220", COUNTRIES_CHINA_220, []),
  map: { src: "", width: 880, height: 690, source: "china220" },
  initialWars: [["Wei", "Shu Han"], ["Wei", "Eastern Wu"], ["Shu Han", "Eastern Wu"]],
  startTroops: 1400,
};

export const CIVIL_WAR_1861: Scenario = {
  ...historic("civilWar1861", "American Civil War, 1861", "civilWar1861", COUNTRIES_CIVIL_WAR, []),
  map: { src: "", width: 1040, height: 500, source: "civilWar1861" },
  initialWars: [["Union", "Confederacy"]],
  startTroops: 1200,
};

export const AMERICAS: Scenario = {
  ...ATLANTIC,
  id: "americas",
  name: "The Americas",
  map: { src: "", width: 600, height: 750, source: "americas" },
  empires: COUNTRIES_AMERICAS.map((c, i) => ({
    name: c.name,
    color: c.color,
    personality: { ...ATLANTIC.empires[(i * 3) % ATLANTIC.empires.length].personality },
  })),
  alliances: [],
  randomNames: false,
  startTroops: 1200,
};

export const BRITISH_ISLES: Scenario = {
  ...ATLANTIC,
  id: "britishIsles",
  name: "British Isles",
  map: { src: "", width: 500, height: 740, source: "britishIsles" },
  empires: COUNTRIES_BRITISH_ISLES.map((c, i) => ({
    name: c.name,
    color: c.color,
    personality: { ...ATLANTIC.empires[(i * 3) % ATLANTIC.empires.length].personality },
  })),
  alliances: [],
  randomNames: false,
  startTroops: 600,
};

export const ASIA_MODERN: Scenario = {
  ...historic("asiaModern", "Modern Asia, 2026", "asiaModern", COUNTRIES_ASIA, []),
  map: { src: "", width: 1000, height: 780, source: "asiaModern" },
};
export const USA_STATES: Scenario = {
  ...historic("usaStates", "USA States", "usaStates", USA_EMPIRES, []),
  map: { src: "", width: 1100, height: 920, source: "usaStates" },
};

export const AFRICA_MODERN: Scenario = {
  ...historic("africaModern", "Modern Africa, 2026", "africaModern", COUNTRIES_AFRICA, []),
  map: { src: "", width: 720, height: 760, source: "africaModern" },
};

export const AFRICA_COLONIAL: Scenario = {
  ...historic("africaColonial", "Colonised Africa, 1914", "africaColonial", COUNTRIES_COLONIAL_AFRICA, []),
  map: { src: "", width: 720, height: 760, source: "africaColonial" },
};

export const WORLD_MODERN: Scenario = {
  ...historic("worldModern", "Modern World, 2026", "worldModern", COUNTRIES_WORLD, []),
  map: { src: "", width: 1200, height: 700, source: "worldModern" },
  startTroops: 1500,
};

export const VIETNAM_1968: Scenario = { ...historic("vietnam1968", "Vietnam War, 1968", "vietnam1968", COUNTRIES_VIETNAM, ["SEATO"]), map: { src: "", width: 720, height: 800, source: "vietnam1968" }, initialWars: [["North Vietnam", "South Vietnam"]], startTroops: 1200 };
export const EURASIA: Scenario = { ...historic("eurasia", "Eurasia, modern day", "eurasia", COUNTRIES_WORLD, []), map: { src: "", width: 1200, height: 740, source: "eurasia" } };
export const COLD_WAR: Scenario = { ...historic("coldWar1961", "Cold War Europe, 1961", "coldWar1961", COUNTRIES_COLD_WAR, ["NATO", "Warsaw Pact"]), map: { src: "", width: 800, height: 850, source: "coldWar1961" } };
export const ATLANTIC_WW2: Scenario = { ...historic("atlantic1939", "Atlantic, WW2 1939", "atlantic1939", COUNTRIES_ATLANTIC_1939, []), map: { src: "", width: 1000, height: 900, source: "atlantic1939" }, initialWars: [["Germany", "Poland"], ["Germany", "British Empire"], ["Germany", "France"]] };
export const ATLANTIC_MODERN: Scenario = { ...historic("atlanticModern", "Atlantic, modern day", "atlanticModern", COUNTRIES_WORLD, []), map: { src: "", width: 1000, height: 900, source: "atlanticModern" } };
export const ATLANTIC_COLONIAL: Scenario = { ...historic("atlanticColonial", "Atlantic, colonial 1914", "atlanticColonial", COUNTRIES_ATLANTIC_COLONIAL, []), map: { src: "", width: 1000, height: 900, source: "atlanticColonial" } };
export const SOUTHEAST_ASIA: Scenario = { ...historic("southeastAsia", "Southeast Asia, modern day", "southeastAsia", COUNTRIES_WORLD, []), map: { src: "", width: 1000, height: 780, source: "southeastAsia" } };
export const OCEANIA: Scenario = { ...historic("oceania", "Oceania, modern day", "oceania", COUNTRIES_WORLD, []), map: { src: "", width: 1200, height: 720, source: "oceania" } };
export const WW1_EUROPE: Scenario = { ...historic("ww1Europe", "WW1 Europe, 1914", "ww1Europe", COUNTRIES_WW1, ["Central Powers", "Entente"]), map: { src: "", width: 800, height: 760, source: "ww1Europe" }, initialWars: [["Austria-Hungary", "Serbia"], ["German Empire", "France"], ["German Empire", "Russian Empire"], ["German Empire", "Belgium"]], startTroops: 1200 };
export const NATO_EUROPE: Scenario = { ...historic("natoEurope", "NATO Europe, 1960", "natoEurope", COUNTRIES_NATO, ["NATO", "Warsaw Pact"]), map: { src: "", width: 820, height: 820, source: "natoEurope" } };
export const COLONIAL_WORLD: Scenario = { ...historic("colonialWorld", "Colonial World, 1914", "colonialWorld", COUNTRIES_COLONIAL_WORLD, []), map: { src: "", width: 1200, height: 700, source: "colonialWorld" }, startTroops: 1500 };
export const MONGOL_EURASIA: Scenario = { ...historic("mongolEurasia", "Mongol Eurasia, 1259", "mongolEurasia", COUNTRIES_MONGOL, []), map: { src: "", width: 1200, height: 720, source: "mongolEurasia" }, initialWars: [["Mongol Empire", "Song China"]], startTroops: 1400 };

export const LEVANT: Scenario = { ...historic("levant", "Levant, 2026", "levant", COUNTRIES_MIDDLE_EAST, []), map: { src: "", width: 880, height: 940, source: "levant" }, startTroops: 1000 };
export const MIDDLE_EAST: Scenario = { ...historic("middleEast", "Middle East, 2026", "middleEast", COUNTRIES_MIDDLE_EAST, []), map: { src: "", width: 1200, height: 900, source: "middleEast" }, startTroops: 1200 };
export const WORLD_1790: Scenario = { ...historic("world1790", "World Empires, 1790", "world1790", COUNTRIES_1790, []), map: { src: "", width: 1200, height: 700, source: "world1790" }, startTroops: 1500 };
export const WW2_WORLD_1939: Scenario = { ...historic("world1939", "WW2 World, 1939", "world1939", COUNTRIES_WW2_WORLD, ["Axis", "Allies"]), map: { src: "", width: 1200, height: 700, source: "world1939" }, initialWars: [["Germany", "Poland"], ["Germany", "British Empire"], ["Germany", "French Empire"], ["Japan", "China"]], startTroops: 1600 };
export const FALKLANDS_1982: Scenario = { ...historic("falklands1982", "Falklands War, 1982", "falklands1982", COUNTRIES_FALKLANDS, []), map: { src: "", width: 760, height: 760, source: "falklands1982" }, initialWars: [["Argentina", "United Kingdom"]], startTroops: 900 };
export const UKRAINE_2022: Scenario = { ...historic("ukraine2022", "Russia vs Ukraine, 2022", "ukraine2022", COUNTRIES_UKRAINE, ["Russia"]), map: { src: "", width: 1000, height: 760, source: "ukraine2022" }, initialWars: [["Russia", "Ukraine"]], startTroops: 1200 };
export const THIRTY_YEARS_1618: Scenario = { ...historic("thirtyYears1618", "Thirty Years' War, 1618", "thirtyYears1618", COUNTRIES_THIRTY_YEARS, ["Catholic League", "Protestant Union"]), map: { src: "", width: 900, height: 900, source: "thirtyYears1618" }, initialWars: [["Bohemia", "Habsburg Austria"]], startTroops: 1000 };

const START_DATES: Record<string, string> = {
  atlantic: "2026-01-01", europe1939: "1939-09-01", europeModern: "2026-01-01", pacific1941: "1941-12-07", napoleon1805: "1805-01-01",
  korea1950: "1950-06-25", china220: "0220-01-01", civilWar1861: "1861-04-12", americas: "2026-01-01", britishIsles: "2026-01-01",
  asiaModern: "2026-01-01", usaStates: "2026-01-01", africaModern: "2026-01-01", africaColonial: "1914-01-01", worldModern: "2026-01-01",
  vietnam1968: "1968-01-30", eurasia: "2026-01-01", coldWar1961: "1961-08-13", atlantic1939: "1939-09-01", atlanticModern: "2026-01-01",
  atlanticColonial: "1914-01-01", southeastAsia: "2026-01-01", oceania: "2026-01-01", ww1Europe: "1914-07-28", natoEurope: "1960-01-01",
  colonialWorld: "1914-01-01", mongolEurasia: "1259-01-01", levant: "2026-01-01", middleEast: "2026-01-01",
  world1790: "1790-01-01", world1939: "1939-09-01", falklands1982: "1982-04-02", ukraine2022: "2022-02-24", thirtyYears1618: "1618-05-23",
};
export const SCENARIOS: Scenario[] = [TUTORIAL, ...extraScenarios(EUROPE_1939, WORLD_MODERN), WORLD_1790, WW2_WORLD_1939, FALKLANDS_1982, UKRAINE_2022, THIRTY_YEARS_1618, ATLANTIC, EUROPE_1939, EUROPE_MODERN, PACIFIC_1941, NAPOLEON_1805, KOREA_1950, CHINA_220, CIVIL_WAR_1861, AMERICAS, BRITISH_ISLES, ASIA_MODERN, USA_STATES, AFRICA_MODERN, AFRICA_COLONIAL, WORLD_MODERN, VIETNAM_1968, EURASIA, COLD_WAR, ATLANTIC_WW2, ATLANTIC_MODERN, ATLANTIC_COLONIAL, SOUTHEAST_ASIA, OCEANIA, WW1_EUROPE, NATO_EUROPE, COLONIAL_WORLD, MONGOL_EURASIA, LEVANT, MIDDLE_EAST];
for (const sc of SCENARIOS) sc.startDate ??= START_DATES[sc.id];

// Every independent country gets a visibly distinct color. Bloc-colored maps
// (NATO 1960) intentionally share faction colors and are skipped.
const BLOC_COLORED = new Set<string>();
const hexToNum = (h: string) => parseInt(h.replace("#", ""), 16);
// Numeric redmean distance: this runs for every country of every map at page start,
// so parsing hex strings inside the loop used to stall the first paint by seconds.
function colorDistNum(a: number, b: number): number {
  const r1 = (a >> 16) & 255, g1 = (a >> 8) & 255, b1 = a & 255;
  const r2 = (b >> 16) & 255, g2 = (b >> 8) & 255, b2 = b & 255;
  const rm = (r1 + r2) / 2;
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2);
}
function hsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
export function distinctColors(colors: string[], minDist = 40): string[] {
  const out: string[] = [];
  const nums = new Int32Array(colors.length);
  const clashes = (v: number) => {
    for (let k = 0; k < out.length; k++) if (colorDistNum(nums[k], v) < minDist) return true;
    return false;
  };
  colors.forEach((c, i) => {
    let color = c, value = hexToNum(c), tries = 0;
    while (clashes(value) && tries < 400) {
      const t = i * 7 + tries++;
      color = hsl((t * 137.508) % 360, 0.35 + ((t * 3) % 5) * 0.1, 0.4 + ((t * 7) % 5) * 0.07);
      value = hexToNum(color);
    }
    nums[out.length] = value;
    out.push(color);
  });
  return out;
}
for (const sc of SCENARIOS) {
  if (BLOC_COLORED.has(sc.id)) continue;
  const fixed = distinctColors(sc.empires.map((e) => e.color));
  sc.empires.forEach((e, i) => { e.color = fixed[i]; });
}

// Water bridges are available on every map; per-map gaps only tune non-geographic maps.
const BRIDGE_GAPS: Record<string, number> = {}; // per-map overrides; empty = CONFIG.bridgeMaxGap everywhere
for (const sc of SCENARIOS) {
  sc.map.bridges = true;
  if (BRIDGE_GAPS[sc.id] !== undefined) sc.map.bridgeMaxGap ??= BRIDGE_GAPS[sc.id];
}

// Freeplay: the same real coastlines with no starting countries. The base scenario still supplies
// the map source and its country table for rasterizing; freeplay.ts supplies the founders.
const FREEPLAY_REGIONS: [string, string][] = [
  ["worldModern", "World"], ["europeModern", "Europe"], ["americas", "The Americas"], ["asiaModern", "Asia"],
  ["africaModern", "Africa"], ["eurasia", "Eurasia"], ["atlanticModern", "Atlantic World"], ["usaStates", "USA"],
  ["britishIsles", "British Isles"], ["middleEast", "Middle East"], ["levant", "Levant"], ["southeastAsia", "Southeast Asia"],
  ["oceania", "Oceania"], ["pacific1941", "Pacific"], ["china220", "China"], ["korea1950", "Korea"],
  ["vietnam1968", "Indochina"], ["philippinesProvinces", "Philippines"], ["ukraine2022", "Eastern Europe"],
  ["roman117", "Mediterranean"], ["mali1325", "West Africa"], ["falklands1982", "South Atlantic"],
];
export const FREEPLAY_SCENARIOS: Scenario[] = FREEPLAY_REGIONS.flatMap(([id, label]) => {
  const base = SCENARIOS.find((s) => s.id === id);
  if (!base?.map.source) return [];
  const { start: _start, capitals: _capitals, economy: _economy, initialWars: _wars, ...rest } = base;
  return [{
    ...rest, id: `${id}:freeplay`, name: `${label} Freeplay`, freeplay: true, alliances: [],
    player: ATLANTIC.player, aiSpawn: { minRegion: 300, minDistance: 34 }, startTroops: ATLANTIC.startTroops, startDate: "0001-01-01",
  }];
});
/** Every built-in scenario by id, freeplay variants included (workers and saved games resolve through this). */
export const scenarioById = (id: string): Scenario | undefined =>
  SCENARIOS.find((s) => s.id === id) ?? FREEPLAY_SCENARIOS.find((s) => s.id === id);
