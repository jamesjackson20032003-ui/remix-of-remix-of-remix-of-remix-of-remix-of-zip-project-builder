import type { HistoricCountry } from "./pacific1941.data";
import { completeCountries } from "./expandedMaps.data";

export const AFRICA_BOUNDS = { west: -20, east: 55, south: -36, north: 38 };
const c = (name: string, color: string, sources: string[] = [name]): HistoricCountry => ({ name, faction: name, color, sources });

export const COUNTRIES_AFRICA: HistoricCountry[] = completeCountries([
  c("Algeria", "#5b9b65"), c("Angola", "#be705d"), c("Benin", "#d5ad4f"), c("Botswana", "#6aa7c2"),
  c("Burkina Faso", "#ba8261"), c("Burundi", "#789b73"), c("Cabo Verde", "#537fad"), c("Cameroon", "#c66b55"),
  c("Central African Republic", "#b98aaf", ["Central African Rep."]), c("Chad", "#d09b58"), c("Comoros", "#6aa59d"),
  c("DR Congo", "#6e8eb7", ["Dem. Rep. Congo"]), c("Congo", "#c47d91"), c("Côte d'Ivoire", "#da9f45"),
  c("Djibouti", "#6bb8c4"), c("Egypt", "#d3b264"), c("Equatorial Guinea", "#8767a0", ["Eq. Guinea"]),
  c("Eritrea", "#c16b68"), c("Eswatini", "#8aa45f", ["eSwatini"]), c("Ethiopia", "#b6924e"), c("Gabon", "#568e79"),
  c("Gambia", "#bd6680"), c("Ghana", "#d3aa45"), c("Guinea", "#9c6762"), c("Guinea-Bissau", "#6f9e83"),
  c("Kenya", "#b77a6a"), c("Lesotho", "#658db5"), c("Liberia", "#8867ad"), c("Libya", "#8ca36a"),
  c("Madagascar", "#c26c75"), c("Malawi", "#779d67"), c("Mali", "#c58c51"), c("Mauritania", "#8b9a58"),
  c("Mauritius", "#9d72b1"), c("Morocco", "#c05a4e", ["Morocco", "W. Sahara"]), c("Mozambique", "#5a9b90"),
  c("Namibia", "#b7895e"), c("Niger", "#d5a24d"), c("Nigeria", "#4f966a"), c("Rwanda", "#7599bf"),
  c("São Tomé and Príncipe", "#a46b91", ["São Tomé and Principe"]), c("Senegal", "#c89b4f"), c("Seychelles", "#5d9fb6"),
  c("Sierra Leone", "#709b76"), c("Somalia", "#759fc7"), c("Somaliland", "#a3a85f"), c("South Africa", "#b96d5d"),
  c("South Sudan", "#6f9d9c", ["S. Sudan"]), c("Sudan", "#b98463"), c("Tanzania", "#619879"), c("Togo", "#9a8064"),
  c("Tunisia", "#c45f62"), c("Uganda", "#b39a4e"), c("Zambia", "#8aa55e"), c("Zimbabwe", "#8f739d"),
  // Countries at the edges of the map bounds so no visible land stays unclaimed.
  c("Saudi Arabia", "#a8995e"), c("Yemen", "#7d8f6a"), c("Oman", "#9e6f5f"), c("United Arab Emirates", "#6f8f96"),
  c("Qatar", "#8f7a9e"), c("Bahrain", "#a3707f"), c("Kuwait", "#6a9a85"), c("Iraq", "#b08d55"),
  c("Syria", "#7f8fae"), c("Lebanon", "#a5666f"), c("Jordan", "#8a9a5f"), c("Israel", "#6d9db0"),
  c("Palestine", "#9a8a55"), c("Iran", "#9e7f63"), c("Turkey", "#b3766a"), c("Cyprus", "#8a6f9a"),
  c("N. Cyprus", "#6f8a6f"), c("Greece", "#5f8fae"), c("Malta", "#a5805f"), c("Spain", "#c98a4f"),
  c("Portugal", "#6a9578"), c("Italy", "#7f8f6f"),
], 2026, AFRICA_BOUNDS);

export function countryOwnerAfrica(source: string): number {
  const owner = COUNTRIES_AFRICA.findIndex((country) => country.sources.includes(source));
  return owner;
}
