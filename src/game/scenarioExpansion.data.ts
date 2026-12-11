import type { HistoricCountry } from "./pacific1941.data";
import { COUNTRIES_WORLD } from "./worldModern.data";
import { completeForYear } from "./periodStates.data";
import provinces from "./geodata/philippines-provinces.json";
import { germanStateAt, isEasternGermanState } from "./germanBoundary";
import { withinBorder, MALI_EXTENT, ROMAN_AFRICA, ROMAN_EUROPE, ROMAN_BRITAIN, SPANISH_FLORIDA, NEW_SPAIN_NORTH, LOUISIANA_PURCHASE } from "./referenceBorders.data";

const c = (name: string, color: string, sources: string[] = []): HistoricCountry => ({ name, color, sources, faction: name });
const index = (list: HistoricCountry[], name: string) => list.findIndex((c) => c.name === name);
const sourceIndex = (list: HistoricCountry[], source: string) => list.findIndex((c) => c.sources.includes(source));
export const EXPANSION_BOUNDS = {
  roman117: { west: -13, east: 53, south: 12, north: 61 },
  mali1325: { west: -20, east: 55, south: -36, north: 38 },
  africa1960: { west: -20, east: 55, south: -36, north: 38 },
  germany1949: { west: 5, east: 16, south: 47, north: 56 },
  war1812: { west: -126, east: -60, south: 18, north: 57 },
  philippinesProvinces: { west: 116, east: 127, south: 4, north: 21 },
};
export type ExpansionSource = keyof typeof EXPANSION_BOUNDS | "darkAges800" | "darkAgesTerritories800" | "corporate2100" | "capitalDefense" | "ukIrelandCounties" | "umayyad750";

// Ancient frontiers are explicit geographic approximations, not modern sovereignty.
export const ROMAN_COUNTRIES = [c("Roman Empire", "#bc5353"), c("Parthian Empire", "#779a61"), c("Kingdom of Kush", "#d0aa4e"), c("Kingdom of Aksum", "#976dac"), c("Germanic Tribes", "#759277"), c("Caledonian Tribes", "#647db4"), c("Irish Tribes", "#9da85b"), c("Sarmatian Tribes", "#ab8c61"), c("Arabian Tribes", "#bd9f7a"), c("Saharan Tribes", "#828d69")];
export function romanOwner(source: string, lon: number, lat: number) {
  let name = "Sarmatian Tribes";
  const core = ["Italy", "France", "Spain", "Portugal", "Greece", "Turkey", "Albania", "Macedonia", "Bulgaria", "Cyprus", "N. Cyprus", "Malta", "Slovenia", "Croatia", "Bosnia and Herz.", "Kosovo", "Montenegro", "Serbia", "Israel", "Palestine", "Lebanon", "Syria"];
  if (core.includes(source)) name = "Roman Empire";
  else if (["United Kingdom", "UK"].includes(source)) name = withinBorder(lon, lat, ROMAN_BRITAIN) ? "Roman Empire" : "Caledonian Tribes";
  else if (source === "Ireland") name = "Irish Tribes";
  else if (["Germany", "Netherlands", "Belgium", "Luxembourg", "Switzerland", "Austria", "Hungary", "Slovakia"].includes(source)) name = withinBorder(lon, lat, ROMAN_EUROPE) ? "Roman Empire" : "Germanic Tribes";
  else if (source === "Romania") name = withinBorder(lon, lat, ROMAN_EUROPE) ? "Roman Empire" : "Sarmatian Tribes";
  else if (["Morocco", "Algeria", "Tunisia", "Libya", "Egypt"].includes(source)) name = withinBorder(lon, lat, ROMAN_AFRICA) ? "Roman Empire" : "Saharan Tribes";
  else if (["Sudan", "S. Sudan"].includes(source)) name = "Kingdom of Kush";
  else if (["Ethiopia", "Eritrea", "Djibouti"].includes(source)) name = "Kingdom of Aksum";
  else if (source === "Armenia") name = "Roman Empire"; // a Roman province 114-118; no separate kingdom in 117
  else if (["Iran", "Iraq", "Azerbaijan"].includes(source)) name = source === "Iraq" && lon < 46 ? "Roman Empire" : "Parthian Empire";
  else if (source === "Jordan") name = "Roman Empire";
  else if (["Saudi Arabia", "Yemen", "Oman", "Kuwait", "Qatar", "Bahrain", "United Arab Emirates"].includes(source)) name = "Arabian Tribes";
  return index(ROMAN_COUNTRIES, name);
}
export const MALI_COUNTRIES = [c("Mali Empire", "#cfad46"), c("Mossi Kingdoms", "#a66a77"), c("Kanem Empire", "#6999a3"), c("Marinid Sultanate", "#8fa666"), c("Zayyanid Kingdom", "#ac775a"), c("Hafsid Sultanate", "#76997e"), c("Mamluk Sultanate", "#ab9052"), c("Ethiopian Empire", "#966b9e"), c("Makuria", "#628aad"), c("Great Zimbabwe", "#b77361"), c("Swahili City-States", "#57a38f"), c("Benin Kingdom", "#849553"), c("West African Tribes", "#799384"), c("Saharan Tribes", "#b2a278"), c("Central African Tribes", "#887ba3"), c("Southern African Tribes", "#ba8b65"), c("East African Tribes", "#6f97ba"), c("Malagasy Tribes", "#b07f8d")];
export function maliOwner(source: string, lon: number, lat: number) {
  let name = lat < -12 ? "Southern African Tribes" : lon > 28 ? "East African Tribes" : lat > 19 ? "Saharan Tribes" : lon > 10 ? "Central African Tribes" : "West African Tribes";
  if (withinBorder(lon, lat, MALI_EXTENT)) name = "Mali Empire";
  if (source === "Burkina Faso" && lat > 10) name = "Mossi Kingdoms";
  if (["Chad", "Niger", "Nigeria"].includes(source) && lon > 11 && lat > 11 && lat < 19) name = "Kanem Empire";
  if (source === "Morocco") name = "Marinid Sultanate";
  if (source === "Algeria" && lat > 31) name = "Zayyanid Kingdom";
  if (source === "Tunisia" || (source === "Libya" && lon < 20 && lat > 30)) name = "Hafsid Sultanate";
  if (source === "Egypt" || ["Israel", "Palestine", "Syria", "Lebanon", "Jordan"].includes(source)) name = "Mamluk Sultanate";
  if (source === "Sudan" && lon < 34 && lat > 14 && lat < 21) name = "Makuria";
  if (["Ethiopia", "Eritrea"].includes(source)) name = "Ethiopian Empire";
  if (source === "Zimbabwe" || source === "Mozambique" && lat < -17 && lat > -22 && lon < 34) name = "Great Zimbabwe";
  if (["Tanzania", "Kenya", "Mozambique"].includes(source) && lon > 38 && lat > -16 && lat < 0) name = "Swahili City-States";
  if (source === "Nigeria" && lon > 5 && lon < 7 && lat < 8) name = "Benin Kingdom";
  if (source === "Madagascar") name = "Malagasy Tribes";
  return index(MALI_COUNTRIES, name);
}
export const AFRICA_1960_COUNTRIES = completeForYear([c("United Arab Republic", "#cba858", ["Egypt", "Syria"]), c("Ethiopia", "#9e8253", ["Ethiopia", "Eritrea"]), c("Somalia", "#739ac4", ["Somalia", "Somaliland"]), c("Sudan", "#a58b63", ["Sudan", "S. Sudan"]), c("Republic of the Congo (Leopoldville)", "#7496b4", ["Dem. Rep. Congo"]), c("Republic of the Congo (Brazzaville)", "#b77987", ["Congo"]), c("Upper Volta", "#8c9768", ["Burkina Faso"]), c("Dahomey", "#9a7689", ["Benin"]), c("Federation of Rhodesia and Nyasaland", "#a5675f", ["Zambia", "Zimbabwe", "Malawi"]), c("Tanganyika", "#709b80", ["Tanzania"]), c("French Empire", "#6185b8", ["Algeria", "Djibouti", "Comoros"]), c("Spanish Empire", "#c9a153", ["W. Sahara", "Eq. Guinea"]), c("Portuguese Empire", "#698d63", ["Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe"]), c("South Africa", "#ae7769", ["South Africa", "Namibia"])], 1960, EXPANSION_BOUNDS.africa1960);

export const GERMANY_COUNTRIES = completeForYear([c("West Germany", "#629fc0", ["Germany"]), c("East Germany", "#bc686b"), c("West Berlin", "#d4ac4d"), c("Saar Protectorate", "#92ab70")], 1949, EXPANSION_BOUNDS.germany1949);
export function germanyOwner(source: string, lon: number, lat: number) {
  if (source !== "Germany") return sourceIndex(GERMANY_COUNTRIES, source);
  const id = germanStateAt(lon, lat);
  return index(GERMANY_COUNTRIES, id === "DE-SL" ? "Saar Protectorate" : id === "DE-BE" ? lon < 13.405 ? "West Berlin" : "East Germany" : isEasternGermanState(lon, lat) ? "East Germany" : "West Germany");
}
export const WAR_1812_COUNTRIES = completeForYear([c("United States", "#649ab7", ["United States of America"]), c("British Empire", "#bc6564", ["Canada"]), c("Spanish Empire", "#d0ab51", ["Mexico", "Cuba"]), c("Tecumseh's Confederacy", "#85a16c"), c("North American Tribes", "#a38767")], 1812, EXPANSION_BOUNDS.war1812);
export function war1812Owner(source: string, lon: number, lat: number) {
  if (source !== "United States of America") return sourceIndex(WAR_1812_COUNTRIES, source);
  if (withinBorder(lon, lat, SPANISH_FLORIDA) || withinBorder(lon, lat, NEW_SPAIN_NORTH)) return index(WAR_1812_COUNTRIES, "Spanish Empire");
  // Tecumseh's alliance was centered around the Wabash, not all Great Lakes.
  if (withinBorder(lon, lat, [[-88, 40], [-87.5, 41.8], [-85.4, 42.1], [-83.7, 41.7], [-84.1, 40.4], [-85.5, 39.6], [-87, 39.7]])) return index(WAR_1812_COUNTRIES, "Tecumseh's Confederacy");
  return index(WAR_1812_COUNTRIES, withinBorder(lon, lat, LOUISIANA_PURCHASE) || lon > -91 && lat < 49 ? "United States" : "North American Tribes");
}
export const PHILIPPINE_COUNTRIES = provinces.features.map((f, i) => c(f.properties.adm2_en ?? "Bangsamoro Special Geographic Area", ["#6fa88a", "#bd7582", "#679ac0", "#cea85e", "#a48bb4"][i % 5]));
export const PHILIPPINE_FEATURES = provinces.features;

export const CORPORATE_CAPITALS = [
  { realm: "Microsoft", name: "Redmond HQ", lon: -122.12, lat: 47.67, sources: ["United States of America", "Canada", "Greenland"] },
  { realm: "Mercado Libre", name: "Montevideo HQ", lon: -56.16, lat: -34.9, sources: ["Brazil", "Argentina", "Uruguay", "Chile", "Peru", "Colombia", "Mexico", "Venezuela"] },
  { realm: "ASML", name: "Veldhoven HQ", lon: 5.4, lat: 51.42, sources: ["Netherlands", "Belgium", "France", "Germany", "United Kingdom", "Ireland", "Spain", "Portugal", "Italy", "Poland", "Sweden", "Norway", "Finland", "Denmark"] },
  { realm: "Saudi Aramco", name: "Dhahran HQ", lon: 50.13, lat: 26.29, sources: ["Saudi Arabia", "Yemen", "Oman", "United Arab Emirates", "Qatar", "Bahrain", "Kuwait", "Iraq", "Iran", "Egypt"] },
  { realm: "Dangote Group", name: "Lagos HQ", lon: 3.38, lat: 6.52, sources: ["Nigeria", "Niger", "Mali", "Senegal", "Ghana", "Cameroon", "Chad", "Algeria", "Morocco", "Tunisia"] },
  { realm: "Naspers", name: "Cape Town HQ", lon: 18.42, lat: -33.93, sources: ["South Africa", "Namibia", "Botswana", "Zimbabwe", "Mozambique", "Angola", "Zambia", "Tanzania", "Kenya", "Ethiopia", "Dem. Rep. Congo"] },
  { realm: "Tata Group", name: "Mumbai HQ", lon: 72.88, lat: 19.08, sources: ["India", "Pakistan", "Bangladesh", "Nepal", "Bhutan", "Sri Lanka", "Afghanistan"] },
  { realm: "Tencent", name: "Shenzhen HQ", lon: 114.06, lat: 22.54, sources: ["China", "Mongolia", "Russia", "Kazakhstan", "Taiwan", "Hong Kong", "Macao", "North Korea"] },
  { realm: "Samsung", name: "Suwon HQ", lon: 127.03, lat: 37.26, sources: ["South Korea"] },
  { realm: "Toyota", name: "Toyota City HQ", lon: 137.16, lat: 35.08, sources: ["Japan"] },
  { realm: "Sea Limited", name: "Singapore HQ", lon: 103.85, lat: 1.29, sources: ["Singapore", "Malaysia", "Indonesia", "Thailand", "Vietnam", "Philippines", "Myanmar", "Laos", "Cambodia", "Brunei", "Timor-Leste"] },
  { realm: "BHP", name: "Melbourne HQ", lon: 144.96, lat: -37.81, sources: ["Australia", "New Zealand", "Papua New Guinea"] },
];
export const CORPORATE_COUNTRIES = CORPORATE_CAPITALS.map((p, i) => c(p.realm, ["#618ec0", "#d29259", "#b6749c", "#a9aa58", "#69a494", "#9a80bb"][i % 6], p.sources));
for (const state of COUNTRIES_WORLD) for (const source of state.sources) if (sourceIndex(CORPORATE_COUNTRIES, source) < 0) {
  // Fictional spheres of influence; unlisted territories join the European sphere.
  const defaults = source.includes("African") ? 4 : 2;
  CORPORATE_COUNTRIES[defaults].sources.push(source);
}
export const EXPANSION_OWNERS = { roman117: romanOwner, mali1325: maliOwner, africa1960: (s: string) => sourceIndex(AFRICA_1960_COUNTRIES, s), germany1949: germanyOwner, war1812: war1812Owner, philippinesProvinces: () => -1 };