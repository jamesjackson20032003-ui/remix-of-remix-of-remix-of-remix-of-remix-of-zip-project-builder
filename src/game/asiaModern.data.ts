import type { HistoricCountry } from "./pacific1941.data";

export const ASIA_BOUNDS = { west: 25, east: 155, south: -18, north: 65 };
const c = (name: string, color: string, sources = [name]): HistoricCountry => ({ name, faction: name, color, sources });
// Natural Earth's de-facto country outlines; Taiwan remains separately playable.
export const COUNTRIES_ASIA: HistoricCountry[] = [
  c("China", "#d7473e", ["China", "Hong Kong", "Macao"]),
  c("India", "#ef963e"), c("Russia", "#967b9d"), c("Mongolia", "#b1ad65"),
  c("Japan", "#e8bbbf"), c("South Korea", "#4f98c4"), c("North Korea", "#9c4758"),
  c("Taiwan", "#547dbc"), c("Vietnam", "#c4ab42"), c("Laos", "#9981b5"),
  c("Cambodia", "#d98776"), c("Thailand", "#65b4b6"), c("Myanmar", "#9bba76"),
  c("Malaysia", "#ca75a0"), c("Singapore", "#edc45d"), c("Indonesia", "#3d997c"),
  c("Philippines", "#9ac3dc"), c("Brunei", "#ccac74"), c("Timor-Leste", "#bc7268"),
  c("Pakistan", "#518b65", ["Pakistan", "Siachen Glacier"]), c("Bangladesh", "#86b263"),
  c("Nepal", "#b45b80"), c("Bhutan", "#dbb457"), c("Sri Lanka", "#bc9955"), c("Maldives", "#6bbfb2"),
  c("Afghanistan", "#be8d79"), c("Iran", "#789d83"), c("Kazakhstan", "#71b7ca"),
  c("Uzbekistan", "#b6b461"), c("Turkmenistan", "#759c65"), c("Kyrgyzstan", "#b3738f"), c("Tajikistan", "#cd9b70"),
  c("Turkey", "#bd6354"), c("Georgia", "#d3a97d"), c("Armenia", "#a579b8"), c("Azerbaijan", "#74a8bd"),
  c("Iraq", "#c7af70"), c("Syria", "#a989aa"), c("Lebanon", "#b8ae8a"),
  c("Israel", "#7c9ec7"), c("Palestine", "#74a181"), c("Jordan", "#bf9778"),
  c("Saudi Arabia", "#869c55"), c("Yemen", "#b88176"), c("Oman", "#c99f5a"),
  c("United Arab Emirates", "#77a9a3"), c("Qatar", "#9e677c"), c("Bahrain", "#dc9790"), c("Kuwait", "#b0b67e"),
  c("Papua New Guinea", "#ad8461"), c("Australia", "#c6bb7c", ["Australia", "Indian Ocean Ter.", "Ashmore and Cartier Is."]),
  c("Egypt", "#d8b174"), c("Ukraine", "#91afcf"), c("Belarus", "#99aa78"),
  c("Finland", "#c0d5db", ["Finland", "Åland"]), c("Romania", "#c6b85e"), c("Bulgaria", "#80a78d"),
  c("Greece", "#78a7c4"), c("Cyprus", "#d5c183", ["Cyprus", "N. Cyprus"]),
  c("Libya", "#8ca66c"), c("Chad", "#b68fbb"), c("Sudan", "#bc8c61"), c("South Sudan", "#71a7a2", ["S. Sudan"]),
  c("Eritrea", "#cb8487"), c("Djibouti", "#77b3c4"), c("Ethiopia", "#b3ac59"),
  c("Somalia", "#8db5d8"), c("Somaliland", "#b8ba80"), c("Kenya", "#bc758b"), c("Uganda", "#baa056"),
  c("Tanzania", "#68a797"), c("Rwanda", "#839fc8"), c("Burundi", "#d9a170"),
  c("DR Congo", "#ac8cb4", ["Dem. Rep. Congo"]), c("Congo", "#799caa"), c("Central African Republic", "#d49b7e", ["Central African Rep."]),
  c("Angola", "#ac9f71"), c("Zambia", "#d2ad6d"), c("Malawi", "#91b86a"),
  c("Mozambique", "#bb8d80"), c("Zimbabwe", "#8bb4c1"), c("Madagascar", "#ac786f"),
  c("Comoros", "#c8b96e"), c("Seychelles", "#779fd5"), c("Mauritius", "#ac7db4"), c("France", "#699aca"),
  c("Poland", "#ce9da3"), c("Slovakia", "#afbb82"), c("Hungary", "#b48aaa"), c("Serbia", "#ac8266"),
  c("Croatia", "#d0b27a"), c("Bosnia", "#7bacaa", ["Bosnia and Herz."]), c("Czechia", "#8ca6c0"),
  c("Austria", "#cb8a82"), c("Sweden", "#dbc573"), c("Norway", "#ae8b98"), c("Estonia", "#8cabbb"),
  c("Latvia", "#b78b85"), c("Lithuania", "#a9b681"), c("Moldova", "#c4af8b"), c("Albania", "#b77270"),
  c("Montenegro", "#a18aab"), c("North Macedonia", "#cca06c", ["Macedonia"]), c("Kosovo", "#7c9eb7"),
];
export function countryOwnerAsia(source: string): number {
  const owner = COUNTRIES_ASIA.findIndex((country) => country.sources.includes(source));
  return owner < 0 ? -2 : owner;
}