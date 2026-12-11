import { COUNTRIES_WORLD } from "./worldModern.data";
import { COUNTRIES_1939, countryOwner1939 } from "./europe1939.data";
import type { HistoricCountry } from "./pacific1941.data";
import { completeForYear } from "./periodStates.data";
import { WW1_COUNTRIES, NATO_1960_COUNTRIES, COLONIAL_1914_COUNTRIES, MONGOL_1259_COUNTRIES, MIDDLE_EAST_COUNTRIES, ownerWW1, ownerNATO1960, ownerColonial1914, ownerMongol1259, ownerMiddleEast } from "./referenceMaps.data";
import { COUNTRIES_WORLD_1790, COUNTRIES_WORLD_1939, COUNTRIES_FALKLANDS_1982, countryOwnerWorld1790, countryOwnerWorld1939, countryOwnerFalklands1982 } from "./worldHistorical.data";
import { germanStateAt, isEasternGermanState } from "./germanBoundary";
import { wobble } from "./borderNoise";

const c = (name: string, color: string, sources: string[], faction = name): HistoricCountry => ({ name, color, sources, faction });
/** Include every atlas source, even countries clipped at the edge of a regional map. */
export function completeCountries(primary: HistoricCountry[], year = 2026, bounds?: { west: number; east: number; south: number; north: number }): HistoricCountry[] {
  return completeForYear(primary, year, bounds);
}
export const REGIONAL_BOUNDS = {
  vietnam1968: { west: 92, east: 113, south: 5, north: 26 },
  eurasia: { west: -15, east: 180, south: -12, north: 76 },
  coldWar1961: { west: -14, east: 46, south: 29, north: 68 },
  atlantic1939: { west: -105, east: 42, south: -57, north: 72 },
  atlanticColonial: { west: -105, east: 42, south: -57, north: 72 },
  atlanticModern: { west: -105, east: 42, south: -57, north: 72 },
  southeastAsia: { west: 88, east: 143, south: -13, north: 27 },
  oceania: { west: 105, east: 240, south: -51, north: 26 },
  ww1Europe: { west: -14, east: 50, south: 28, north: 68 },
  natoEurope: { west: -26, east: 50, south: 30, north: 71 },
  colonialWorld: { west: -170, east: 190, south: -56, north: 76 },
  mongolEurasia: { west: -18, east: 146, south: -12, north: 72 },
  levant: { west: 31, east: 43, south: 28, north: 39 },
  middleEast: { west: 24, east: 65, south: 12, north: 43 },
  world1790: { west: -170, east: 190, south: -56, north: 76 },
  world1939: { west: -170, east: 190, south: -56, north: 76 },
  falklands1982: { west: -76, east: -50, south: -57, north: -31 },
  ukraine2022: { west: 20, east: 50, south: 41, north: 58 },
  thirtyYears1618: { west: -10, east: 30, south: 40, north: 60 },
};
export type ExpandedSource = keyof typeof REGIONAL_BOUNDS;

export const COUNTRIES_VIETNAM = completeCountries([
  c("North Vietnam", "#bf4944", ["Vietnam"], "Communist"),
  c("South Vietnam", "#d6b74d", [], "SEATO"),
  c("Laos", "#9880ae", ["Laos"]), c("Cambodia", "#679b89", ["Cambodia"]),
  c("Thailand", "#5798b0", ["Thailand"], "SEATO"),
  c("Burma", "#8da567", ["Myanmar"]), c("China", "#c45d55", ["China", "Hong Kong", "Macao"], "Communist"),
  c("Pakistan", "#678d68", ["Pakistan", "Bangladesh"]),
], 1968, REGIONAL_BOUNDS.vietnam1968);
// The 1954 demarcation followed the Ben Hai River, slightly south of 17°N.
export function countryOwnerVietnam(source: string, lon: number, lat: number): number {
  if (source === "Vietnam") {
    const riverLat = 16.99 - Math.max(0, lon - 106.7) * 0.18;
    return COUNTRIES_VIETNAM.findIndex((country) => country.name === (lat >= riverLat ? "North Vietnam" : "South Vietnam"));
  }
  return COUNTRIES_VIETNAM.findIndex((country) => country.sources.includes(source));
}

export const COUNTRIES_COLD_WAR = completeCountries([
  c("West Germany", "#658ba9", ["Germany"], "NATO"),
  c("East Germany", "#bc776d", [], "Warsaw Pact"),
  c("USSR", "#b9504f", ["Russia", "Ukraine", "Belarus", "Estonia", "Latvia", "Lithuania", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan", "Moldova"], "Warsaw Pact"),
  c("Czechoslovakia", "#a982a5", ["Czechia", "Slovakia"], "Warsaw Pact"),
  c("Yugoslavia", "#69a28e", ["Serbia", "Croatia", "Slovenia", "Bosnia and Herz.", "Montenegro", "Kosovo", "Macedonia"]),
  c("Poland", "#c5989b", ["Poland"], "Warsaw Pact"),
  c("Hungary", "#b4a765", ["Hungary"], "Warsaw Pact"), c("Romania", "#d2ac54", ["Romania"], "Warsaw Pact"),
  c("Bulgaria", "#86a36c", ["Bulgaria"], "Warsaw Pact"), c("Albania", "#aa625a", ["Albania"]),
  c("UK", "#b95757", ["United Kingdom", "Malta", "Gibraltar"], "NATO"),
  c("France", "#5888ba", ["France", "Algeria"], "NATO"),
  c("Italy", "#5f9f72", ["Italy"], "NATO"), c("Greece", "#71a7c3", ["Greece"], "NATO"),
  c("Turkey", "#c27a62", ["Turkey"], "NATO"), c("Portugal", "#729a67", ["Portugal", "Angola", "Mozambique", "Guinea-Bissau"], "NATO"),
  c("Netherlands", "#ce9a55", ["Netherlands"], "NATO"), c("Belgium", "#c2ae68", ["Belgium"], "NATO"),
  c("Luxembourg", "#74aeb1", ["Luxembourg"], "NATO"), c("Denmark", "#c27b82", ["Denmark", "Greenland", "Faeroe Is."], "NATO"),
  c("Norway", "#b47b96", ["Norway"], "NATO"), c("Iceland", "#86adb6", ["Iceland"], "NATO"),
  c("Cyprus", "#c8b47c", ["Cyprus", "N. Cyprus"]),
], 1961, REGIONAL_BOUNDS.coldWar1961);
export function countryOwnerColdWar(source: string, lon: number, lat: number): number {
  const name = source === "Germany" ? (isEasternGermanState(lon, lat) ? "East Germany" : "West Germany") : undefined;
  return COUNTRIES_COLD_WAR.findIndex((country) => name ? country.name === name : country.sources.includes(source));
}

const ATLANTIC_BRITISH_COLONIES = ["Nigeria", "Ghana", "Sierra Leone", "Gambia", "Sudan", "S. Sudan", "Kenya", "Uganda", "Tanzania", "Zambia", "Zimbabwe", "Malawi", "Botswana", "Lesotho", "eSwatini", "Somaliland", "Belize", "Guyana", "Jamaica", "Bahamas", "Trinidad and Tobago", "Barbados", "Bermuda", "Falkland Is.", "Seychelles", "Mauritius"];
export const COUNTRIES_ATLANTIC_1939 = completeCountries([
  // The UK and its colonies are one British Empire on this map.
  ...COUNTRIES_1939.filter((country) => country.name !== "Baltics").map((country) => country.name === "UK" ? { ...country, name: "British Empire", sources: [...country.sources, ...ATLANTIC_BRITISH_COLONIES] } : { ...country }),
  c("Iceland", "#86adb6", ["Iceland"]), c("Estonia", "#8c9c71", ["Estonia"]), c("Latvia", "#a47783", ["Latvia"]), c("Lithuania", "#b0a16d", ["Lithuania"]),
  c("USA", "#6687b3", ["United States of America", "Puerto Rico", "U.S. Virgin Is."]),
  c("French Empire", "#3e69a4", ["Mauritania", "Senegal", "Mali", "Guinea", "Côte d'Ivoire", "Burkina Faso", "Benin", "Niger", "Chad", "Central African Rep.", "Gabon", "Congo", "Cameroon", "Togo", "Madagascar", "Djibouti", "Comoros"]),
  c("Belgian Congo", "#c8a43e", ["Dem. Rep. Congo", "Rwanda", "Burundi"]),
  c("Portuguese Empire", "#55785c", ["Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe"]),
  c("Spanish Empire", "#c59a45", ["Eq. Guinea"]),
  c("Italian East Africa", "#3f8a55", ["Ethiopia", "Eritrea", "Somalia"]),
], 1939, REGIONAL_BOUNDS.atlantic1939);
export function countryOwnerAtlantic1939(source: string, lon: number, lat: number): number {
  if (source === "Greenland" || source === "Faeroe Is.") return COUNTRIES_ATLANTIC_1939.findIndex((country) => country.name === "Denmark");
  if (source === "Iceland") return COUNTRIES_ATLANTIC_1939.findIndex((country) => country.name === "Iceland");
  const historical = countryOwner1939(source, lon, lat);
  const rawName = COUNTRIES_1939[historical]?.name;
  const historicName = rawName === "UK" ? "British Empire" : rawName;
  if (historicName && historicName !== "Baltics") return COUNTRIES_ATLANTIC_1939.findIndex((country) => country.name === historicName);
  return COUNTRIES_ATLANTIC_1939.findIndex((country) => country.sources.includes(source));
}

// The Atlantic world on the eve of the First World War (1914), grouped by empire.
export const COUNTRIES_ATLANTIC_COLONIAL = completeCountries([
  c("British Empire", "#c75b53", ["United Kingdom", "Ireland", "Canada", "Egypt", "Sudan", "S. Sudan", "Somaliland", "Uganda", "Kenya", "Zambia", "Zimbabwe", "Botswana", "South Africa", "Lesotho", "eSwatini", "Malawi", "Nigeria", "Ghana", "Sierra Leone", "Gambia", "Guyana", "Belize", "Jamaica", "Bahamas", "Trinidad and Tobago", "Barbados", "Bermuda", "Falkland Is.", "Malta", "Cyprus", "N. Cyprus", "Kuwait", "Qatar", "Bahrain", "United Arab Emirates", "Oman"]),
  c("French Empire", "#527bb0", ["France", "Morocco", "Algeria", "Tunisia", "Mauritania", "Senegal", "Mali", "Guinea", "Côte d'Ivoire", "Burkina Faso", "Benin", "Niger", "Chad", "Central African Rep.", "Congo", "Gabon", "Djibouti", "Madagascar", "Comoros"]),
  c("German Empire", "#697177", ["Germany", "Namibia", "Tanzania", "Rwanda", "Burundi", "Cameroon", "Togo"]),
  c("Austria-Hungary", "#d6c27a", ["Austria", "Hungary", "Czechia", "Slovakia", "Slovenia", "Croatia", "Bosnia and Herz."]),
  c("Russian Empire", "#5f8a5a", ["Russia", "Finland", "Poland", "Estonia", "Latvia", "Lithuania", "Belarus", "Ukraine", "Moldova", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Turkmenistan"]),
  c("Ottoman Empire", "#7a9464", ["Turkey", "Syria", "Iraq", "Lebanon", "Israel", "Palestine", "Jordan", "Saudi Arabia", "Yemen"]),
  c("Belgian Congo", "#d1aa48", ["Belgium", "Dem. Rep. Congo"]),
  c("Portuguese Empire", "#5d9668", ["Portugal", "Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe"]),
  c("Spanish Empire", "#d1a04f", ["Spain", "W. Sahara", "Eq. Guinea"]),
  c("Italian Empire", "#70956c", ["Italy", "Libya", "Eritrea", "Somalia"]),
  c("Dutch Empire", "#e08a3c", ["Netherlands", "Suriname"]),
  c("Danish Realm", "#c27b82", ["Denmark", "Greenland", "Iceland", "Faeroe Is."]),
  c("Sweden-Norway", "#8fa3c8", ["Sweden", "Norway"]),
  c("USA", "#6687b3", ["United States of America", "Puerto Rico", "U.S. Virgin Is.", "Cuba"]),
  c("Serbia", "#a35d5d", ["Serbia", "Kosovo", "Macedonia", "Montenegro"]),
  c("Ethiopia", "#a48157", ["Ethiopia"]), c("Liberia", "#785f9f", ["Liberia"]),
], 1914, REGIONAL_BOUNDS.atlanticColonial);

// Reference-matched historical tables share one geographic ownership module.
export const COUNTRIES_WW1 = WW1_COUNTRIES;
export const COUNTRIES_NATO = NATO_1960_COUNTRIES;
export const COUNTRIES_COLONIAL_WORLD = COLONIAL_1914_COUNTRIES;
export const COUNTRIES_MONGOL = MONGOL_1259_COUNTRIES;
export const COUNTRIES_MIDDLE_EAST = MIDDLE_EAST_COUNTRIES;
export const COUNTRIES_1790 = COUNTRIES_WORLD_1790;
export const COUNTRIES_WW2_WORLD = COUNTRIES_WORLD_1939;
export const COUNTRIES_FALKLANDS = COUNTRIES_FALKLANDS_1982;
export const countryOwnerMongol = ownerMongol1259;

export const expandedOwners = {
  atlanticColonial: (source: string) => COUNTRIES_ATLANTIC_COLONIAL.findIndex((country) => country.sources.includes(source)),
  vietnam1968: countryOwnerVietnam,
  coldWar1961: countryOwnerColdWar,
  atlantic1939: countryOwnerAtlantic1939,
  eurasia: (source: string) => COUNTRIES_WORLD.findIndex((country) => country.sources.includes(source)),
  atlanticModern: (source: string) => COUNTRIES_WORLD.findIndex((country) => country.sources.includes(source)),
  southeastAsia: (source: string) => COUNTRIES_WORLD.findIndex((country) => country.sources.includes(source)),
  oceania: (source: string) => COUNTRIES_WORLD.findIndex((country) => country.sources.includes(source)),
  ww1Europe: ownerWW1,
  natoEurope: ownerNATO1960,
  colonialWorld: ownerColonial1914,
  mongolEurasia: countryOwnerMongol,
  levant: ownerMiddleEast,
  middleEast: ownerMiddleEast,
  world1790: countryOwnerWorld1790,
  world1939: countryOwnerWorld1939,
  falklands1982: countryOwnerFalklands1982,
  ukraine2022: countryOwnerUkraine,
  thirtyYears1618: countryOwnerThirtyYears,
};

// Russia vs Ukraine, 24 Feb 2022: Crimea and the separatist Donbas start Russian-held.
export const COUNTRIES_UKRAINE = completeCountries([
  c("Russia", "#b9504f", ["Russia"], "Russia"), c("Ukraine", "#e2c044", ["Ukraine"]),
  c("Belarus", "#a86a5e", ["Belarus"], "Russia"),
], 2026, REGIONAL_BOUNDS.ukraine2022);
// Occupied zone traced from the reference map along the Dnipro, the Zaporizhzhia front and the Donbas arc; edges are noise-warped so no straight lines remain.
const UKRAINE_OCCUPIED: [number, number][] = [
  [31.5, 46.55], [32.1, 46.62], [32.55, 46.75], [33.0, 46.9], [33.4, 47.05], [33.9, 47.25], [34.35, 47.4], [34.9, 47.52],
  [35.3, 47.6], [35.75, 47.68], [36.2, 47.72], [36.55, 47.78], [36.9, 47.85], [37.2, 47.92], [37.45, 48.1], [37.55, 48.3],
  [37.75, 48.5], [37.95, 48.68], [38.05, 48.85], [37.95, 49.05], [37.85, 49.3], [38.05, 49.6], [38.25, 49.85], [38.7, 50.05],
  [39.3, 50.0], [39.9, 49.85], [40.25, 49.4], [40.1, 48.6], [39.9, 47.9], [38.6, 47.1], [37.2, 44.6], [33.5, 44.2], [31.5, 45.6],
];
function inPoly(poly: [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function countryOwnerUkraine(source: string, lon: number, lat: number): number {
  const occupied = source === "Ukraine" && inPoly(UKRAINE_OCCUPIED, ...wobble(lon, lat, 0.12));
  const name = occupied ? "Russia" : undefined;
  return COUNTRIES_UKRAINE.findIndex((k) => name ? k.name === name : k.sources.includes(source));
}

// Thirty Years' War, 1618: German princes follow real state boundaries; internal splits use noise-warped curves.
function hrePrince(lon: number, lat: number): string {
  const [x, y] = wobble(lon, lat, 0.18);
  switch (germanStateAt(lon, lat)) {
    case "DE-SH": return "Denmark-Norway";
    case "DE-MV": return x > 13.1 ? "Pomerania" : "Mecklenburg";
    case "DE-BB": case "DE-BE": return "Brandenburg";
    case "DE-ST": return y > 52.25 ? "Brandenburg" : "Saxony";
    case "DE-SN": case "DE-TH": return "Saxony";
    case "DE-NI": return x < 8.1 ? "Munster" : "Brunswick-Luneburg";
    case "DE-HB": case "DE-HH": return "Brunswick-Luneburg";
    case "DE-NW": return y > 51.65 || x > 8.1 ? "Munster" : "Electorate of Cologne";
    case "DE-HE": return y < 50.25 ? "Electorate of Mainz" : "Hesse-Kassel";
    case "DE-RP": return y > 50.15 ? "Electorate of Cologne" : "Palatinate";
    case "DE-SL": return "Lorraine";
    case "DE-BW": return y > 49.15 ? "Palatinate" : "Wurttemberg";
    case "DE-BY": return x > 11.4 && y > 49.0 && y < 50.0 ? "Palatinate" : "Bavaria";
  }
  return "Brandenburg";
}
export const COUNTRIES_THIRTY_YEARS = completeCountries([
  c("Habsburg Austria", "#e8d35a", ["Austria", "Slovenia", "Hungary", "Slovakia", "Croatia"], "Catholic League"),
  c("Bohemia", "#c0504d", ["Czechia"], "Protestant Union"),
  c("Bavaria", "#5b9bd5", [], "Catholic League"), c("Electorate of Cologne", "#d9d9d9", [], "Catholic League"),
  c("Electorate of Mainz", "#b4a7d6", [], "Catholic League"),
  c("Palatinate", "#6aa84f", [], "Protestant Union"), c("Wurttemberg", "#e69138", [], "Protestant Union"),
  c("Hesse-Kassel", "#8e7cc3", [], "Protestant Union"), c("Brandenburg", "#7f6000", ["Germany"], "Protestant Union"),
  c("Saxony", "#76a5af", []), c("Brunswick-Luneburg", "#c27ba0", []), c("Mecklenburg", "#a2c4c9", []),
  c("Pomerania", "#93c47d", []), c("Munster", "#cc4125", [], "Catholic League"),
  c("Habsburg Spain", "#f1c232", ["Spain", "Portugal"], "Catholic League"), c("Spanish Netherlands", "#ffd966", ["Belgium", "Luxembourg"], "Catholic League"),
  c("Dutch Republic", "#f6b26b", ["Netherlands"]), c("France", "#3d85c6", ["France"]),
  c("Denmark-Norway", "#cc0000", ["Denmark", "Norway"]), c("Sweden", "#0b5394", ["Sweden", "Finland", "Estonia"]),
  c("Poland-Lithuania", "#e06666", ["Poland", "Lithuania", "Belarus", "Latvia", "Ukraine"]), c("Wallachia and Moldavia", "#d5a6bd", ["Romania", "Moldova"]), c("Swiss Confederacy", "#990000", ["Switzerland"]),
  c("England", "#a61c00", ["United Kingdom"]),
  c("Lorraine", "#9fc5e8", [], "Catholic League"), c("Savoy", "#6d9eeb", []), c("Salzburg", "#bf9000", [], "Catholic League"),
], 1618, REGIONAL_BOUNDS.thirtyYears1618);
export function countryOwnerThirtyYears(source: string, lon: number, lat: number): number {
  let name: string | undefined;
  if (source === "Germany") {
    name = hrePrince(lon, lat);
  } else if (source === "France") {
    const [x, y] = wobble(lon, lat, 0.15); lon = x; lat = y;
    // Lorraine and the Franche-Comte (Spanish) and Savoy were outside the French crown in 1618.
    if (lon > 5.5 && lat > 48 && lat < 49.6) name = "Lorraine";
    else if (lon > 5.1 && lat > 46.3 && lat <= 48 && lon > 5.1 + (48 - lat) * 0.2) name = "Habsburg Spain";
    else if (lon > 5.7 && lat > 45 && lat <= 46.4) name = "Savoy";
  } else if (source === "Poland" && ((w) => w[0] < 18.6 && w[1] < 51.8 - (w[0] - 15) * 0.15)(wobble(lon, lat, 0.15))) name = "Bohemia"; // Silesia, Bohemian crown
  else if (source === "Austria" && lon > 12.1 && lon < 13.9 && lat > 47 && lat < 48.1) name = "Salzburg";
  else if (source === "Austria" && lon < 10.5) name = "Habsburg Austria";
  return COUNTRIES_THIRTY_YEARS.findIndex((k) => name ? k.name === name : k.sources.includes(source));
}
