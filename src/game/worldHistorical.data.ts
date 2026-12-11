import type { HistoricCountry } from "./pacific1941.data";
import { completeForYear } from "./periodStates.data";
import { COUNTRIES_1939, countryOwner1939 } from "./europe1939.data";

const c = (name: string, color: string, sources: string[], faction = name): HistoricCountry => ({ name, color, sources, faction });
const complete = (primary: HistoricCountry[], year: number, bounds?: { west: number; east: number; south: number; north: number }): HistoricCountry[] => completeForYear(primary, year, bounds);
const owner = (countries: HistoricCountry[], source: string): number => countries.findIndex((country) => country.sources.includes(source));

// Circa 1790, simplified onto modern atlas borders. Colonial possessions are
// grouped with their sovereign, while independent states remain separate.
export const COUNTRIES_WORLD_1790 = complete([
  c("Spanish Empire", "#d3a53b", ["Spain", "Mexico", "Guatemala", "Honduras", "El Salvador", "Nicaragua", "Costa Rica", "Panama", "Cuba", "Dominican Rep.", "Puerto Rico", "Colombia", "Venezuela", "Ecuador", "Peru", "Bolivia", "Chile", "Argentina", "Paraguay", "Uruguay", "Philippines", "Guam", "W. Sahara"]),
  c("British Empire", "#b84646", ["United Kingdom", "Ireland", "Canada", "Belize", "Jamaica", "Bahamas", "Barbados", "Trinidad and Tobago", "Bermuda", "Gambia", "Sierra Leone"]),
  c("Portuguese Empire", "#5b916b", ["Portugal", "Brazil", "Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe", "Macao", "Timor-Leste"]),
  c("French Empire", "#4779ae", ["France", "Haiti", "French Guiana", "Senegal", "Mauritius", "Seychelles"]),
  c("Dutch Republic", "#d77e37", ["Netherlands", "Indonesia", "Suriname", "Guyana", "Sri Lanka"]),
  c("Russian Empire", "#73906b", ["Russia", "Ukraine", "Estonia", "Latvia"]),
  c("Ottoman Empire", "#84945c", ["Turkey", "Greece", "Bulgaria", "Serbia", "Kosovo", "Bosnia and Herz.", "Macedonia", "Albania", "Cyprus", "N. Cyprus", "Moldova", "Romania", "Montenegro", "Syria", "Lebanon", "Israel", "Palestine", "Jordan", "Iraq", "Egypt", "Libya", "Tunisia", "Algeria", "Kuwait"]),
  c("Habsburg Monarchy", "#c78970", ["Austria", "Hungary", "Czechia", "Slovakia", "Slovenia", "Croatia", "Belgium", "Luxembourg"]),
  c("Sweden", "#7f8fb8", ["Sweden", "Finland"]),
  c("Denmark-Norway", "#b0605d", ["Denmark", "Norway", "Iceland", "Greenland", "Faeroe Is."]),
  c("Italian States", "#a9765f", ["Italy", "Malta", "San Marino", "Vatican", "Monaco"]),
  c("Swiss Confederacy", "#c9b48a", ["Switzerland", "Liechtenstein"]),
  c("Polish-Lithuanian Commonwealth", "#b990a6", ["Poland", "Lithuania", "Belarus"]),
  c("Holy Roman Empire states", "#687b91", ["Germany"]),
  c("Qing Empire", "#b6a449", ["China", "Mongolia", "Taiwan"]),
  c("United States", "#6688b3", ["United States of America"]),
  ...["Inuit Tribes", "Patagonian Tribes", "Southern African Tribes", "Aboriginal Tribes"].map((name) => c(name, "#c9c2a8", [])),
], 1790);

const named = (name: string) => COUNTRIES_WORLD_1790.findIndex((country) => country.name === name);
export function countryOwnerWorld1790(source: string, lon = 0, lat = 0): number {
  if (source === "United States of America" && (lon < -88 || (lon < -80 && lat < 32))) {
    return owner(COUNTRIES_WORLD_1790, "Mexico");
  }
  // Right-bank Ukraine was still Polish-Lithuanian before the 1793 partition.
  if (source === "Ukraine" && lon < 30.5 && lat > 48) return owner(COUNTRIES_WORLD_1790, "Poland");
  // Only the Cape was Dutch; the interior belonged to Khoisan, Xhosa and other peoples.
  if (source === "South Africa") return lon < 24 && lat < -31 ? owner(COUNTRIES_WORLD_1790, "Netherlands") : named("Southern African Tribes");
  if ((source === "Argentina" && lat < -38) || (source === "Chile" && lat < -38)) return named("Patagonian Tribes");
  if (source === "Canada" && lat > 60) return named("Inuit Tribes");
  // British settlement was limited to New South Wales.
  if (source === "Australia") return lon > 147 && lat < -28 && lat > -38 ? owner(COUNTRIES_WORLD_1790, "United Kingdom") : named("Aboriginal Tribes");
  return owner(COUNTRIES_WORLD_1790, source);
}

// World political control on 1 September 1939. Modern geometry is grouped
// into period empires; the opening wars begin without pre-annexing Poland.
export const COUNTRIES_WORLD_1939 = complete([
  c("Germany", "#686d70", ["Germany", "Austria", "Czechia"], "Axis"),
  c("Italy", "#438657", ["Italy", "Albania", "Libya", "Ethiopia", "Eritrea", "Somalia"], "Axis"),
  c("Japan", "#b85656", ["Japan", "North Korea", "South Korea", "Taiwan"], "Axis"),
  c("Slovakia", "#8e8172", ["Slovakia"], "Axis"),
  c("British Empire", "#b84040", ["United Kingdom", "Canada", "Australia", "New Zealand", "India", "Pakistan", "Bangladesh", "Myanmar", "Sri Lanka", "Malaysia", "Singapore", "Brunei", "Egypt", "Sudan", "S. Sudan", "Somaliland", "Kenya", "Uganda", "Tanzania", "Zambia", "Zimbabwe", "Malawi", "Botswana", "South Africa", "Lesotho", "eSwatini", "Nigeria", "Ghana", "Sierra Leone", "Gambia", "Guyana", "Belize", "Jamaica", "Bahamas", "Barbados", "Trinidad and Tobago", "Bermuda", "Falkland Is.", "Malta", "Cyprus", "N. Cyprus", "Gibraltar", "Kuwait", "Bahrain", "Qatar", "United Arab Emirates", "Oman", "Mauritius", "Seychelles", "Fiji", "Solomon Is.", "Papua New Guinea"] , "Allies"),
  c("French Empire", "#3e69a4", ["France", "Morocco", "Algeria", "Tunisia", "Mauritania", "Senegal", "Mali", "Guinea", "Côte d'Ivoire", "Burkina Faso", "Benin", "Niger", "Chad", "Central African Rep.", "Gabon", "Congo", "Djibouti", "Madagascar", "Comoros", "Vietnam", "Cambodia", "Laos", "New Caledonia", "Vanuatu", "Syria", "Lebanon"], "Allies"),
  c("Poland", "#d8d4c9", ["Poland"], "Allies"),
  c("USSR", "#a63d3d", ["Russia", "Ukraine", "Belarus", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan"]),
  c("China", "#c09843", ["China"], "China"),
  c("Netherlands", "#d47a37", ["Netherlands", "Indonesia", "Suriname"]),
  c("Belgium", "#c8a43e", ["Belgium", "Dem. Rep. Congo", "Rwanda", "Burundi"]),
  c("Portugal", "#55785c", ["Portugal", "Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe", "Timor-Leste"]),
  c("United States", "#6687b3", ["United States of America", "Philippines", "Puerto Rico", "Guam"]),
], 1939);

export function countryOwnerWorld1939(source: string, lon = 0, lat = 0): number {
  const europeanOwner = countryOwner1939(source, lon, lat);
  const europeanName = COUNTRIES_1939[europeanOwner]?.name;
  if (europeanName) {
    const matching = COUNTRIES_WORLD_1939.findIndex((country) => country.name === europeanName);
    if (matching >= 0) return matching;
  }
  return owner(COUNTRIES_WORLD_1939, source);
}

export const FALKLANDS_BOUNDS = { west: -76, east: -50, south: -57, north: -31 };
export const COUNTRIES_FALKLANDS_1982: HistoricCountry[] = complete([
  c("United Kingdom", "#b84040", ["Falkland Is."], "UK"),
  c("Argentina", "#68a4c4", ["Argentina"], "Argentina"),
  c("Chile", "#c27f56", ["Chile"], "Neutral"),
  c("Uruguay", "#d1b34f", ["Uruguay"], "Neutral"),
], 1982, FALKLANDS_BOUNDS);

export function countryOwnerFalklands1982(source: string): number {
  return owner(COUNTRIES_FALKLANDS_1982, source);
}