import type { HistoricCountry } from "./pacific1941.data";
import { AFRICA_BOUNDS } from "./africaModern.data";
import { completeCountries } from "./expandedMaps.data";

export { AFRICA_BOUNDS as COLONIAL_AFRICA_BOUNDS };
const c = (name: string, color: string, sources: string[]): HistoricCountry => ({ name, faction: name, color, sources });

// Africa at the outbreak of the First World War (1914), grouped by colonial administration.
export const COUNTRIES_COLONIAL_AFRICA: HistoricCountry[] = completeCountries([
  c("British Empire", "#c75b53", ["Egypt", "Sudan", "S. Sudan", "Somaliland", "Uganda", "Kenya", "Zambia", "Zimbabwe", "Botswana", "South Africa", "Lesotho", "eSwatini", "Malawi", "Nigeria", "Ghana", "Sierra Leone", "Gambia", "Mauritius", "Seychelles",
    "Kuwait", "Bahrain", "Qatar", "United Arab Emirates", "Oman", "Cyprus", "N. Cyprus", "Malta"]),
  c("French Empire", "#527bb0", ["Morocco", "Algeria", "Tunisia", "Mauritania", "Senegal", "Mali", "Guinea", "Côte d'Ivoire", "Burkina Faso", "Benin", "Niger", "Chad", "Central African Rep.", "Congo", "Gabon", "Djibouti", "Madagascar", "Comoros"]),
  c("German Empire", "#697177", ["Namibia", "Tanzania", "Rwanda", "Burundi", "Cameroon", "Togo"]),
  c("Belgian Congo", "#d1aa48", ["Dem. Rep. Congo"]),
  c("Portuguese Empire", "#5d9668", ["Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe", "Portugal"]),
  c("Italian Empire", "#70956c", ["Libya", "Eritrea", "Somalia", "Somaliland", "Italy"]),
  c("Spanish Empire", "#d1a04f", ["W. Sahara", "Eq. Guinea", "Spain"]),
  c("Ethiopia", "#a48157", ["Ethiopia"]),
  c("Liberia", "#785f9f", ["Liberia"]),
  // Land beyond Africa visible inside the map bounds.
  c("Ottoman Empire", "#7a9464", ["Saudi Arabia", "Yemen", "Iraq", "Syria", "Lebanon", "Jordan", "Israel", "Palestine", "Turkey"]),
  c("Persia", "#9e8558", ["Iran"]),
  c("Greece", "#5f8fae", ["Greece"]),
], 1914, AFRICA_BOUNDS);

export function countryOwnerColonialAfrica(source: string): number {
  const owner = COUNTRIES_COLONIAL_AFRICA.findIndex((country) => country.sources.includes(source));
  return owner;
}
