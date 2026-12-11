import { completeForYear } from "./periodStates.data";
import type { HistoricCountry } from "./pacific1941.data";
import { isEasternGermanState } from "./germanBoundary";

const c = (name: string, color: string, sources: string[], faction = name): HistoricCountry => ({ name, color, sources, faction });
const complete = (primary: HistoricCountry[], year: number, bounds?: { west: number; east: number; south: number; north: number }) => completeForYear(primary, year, bounds);
const id = (list: HistoricCountry[], name: string) => list.findIndex(x => x.name === name);
const sourceId = (list: HistoricCountry[], source: string) => list.findIndex(x => x.sources.includes(source));
type Point = [number, number];
function inside(lon: number, lat: number, polygon: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x, y] = polygon[i], [px, py] = polygon[j];
    if ((y > lat) !== (py > lat) && lon < (px - x) * (lat - y) / (py - y) + x) hit = !hit;
  }
  return hit;
}

// Reference atlas colors; ownership below uses geographic partitions where 1914
// borders do not coincide with the modern world-atlas source geometry.
export const WW1_COUNTRIES = complete([
  c("German Empire", "#f27787", ["Germany"], "Central Powers"),
  c("Austria-Hungary", "#91b5ce", ["Austria", "Hungary", "Czechia", "Slovakia", "Slovenia", "Croatia", "Bosnia and Herz."], "Central Powers"),
  c("Russian Empire", "#7e9e78", ["Russia", "Finland", "Poland", "Estonia", "Latvia", "Lithuania", "Belarus", "Ukraine", "Moldova", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan"], "Entente"),
  c("Ottoman Empire", "#b4a38b", ["Turkey", "Syria", "Iraq", "Lebanon", "Israel", "Palestine", "Jordan"], "Central Powers"),
  c("France", "#9db8aa", ["France", "Algeria", "Tunisia", "Morocco"], "Entente"),
  c("British Empire", "#b5a8aa", ["United Kingdom", "Ireland", "Egypt", "Sudan", "S. Sudan", "Malta", "Cyprus", "N. Cyprus", "Gibraltar"], "Entente"),
  c("Italy", "#cf857d", ["Italy", "Libya"]), c("Serbia", "#ca94b9", ["Serbia", "Kosovo", "Macedonia"], "Entente"),
  c("Montenegro", "#dba982", ["Montenegro"], "Entente"), c("Belgium", "#e2c994", ["Belgium"], "Entente"),
  c("Romania", "#e4bf8f", ["Romania"]), c("Bulgaria", "#a4a5ce", ["Bulgaria"]), c("Greece", "#eee44d", ["Greece"]),
  c("Albania", "#dfb69c", ["Albania"]), c("Spain", "#9d9bc2", ["Spain", "W. Sahara"]), c("Portugal", "#ece5ba", ["Portugal"]),
  c("Switzerland", "#e7dedc", ["Switzerland"]), c("Netherlands", "#ecd3a4", ["Netherlands"]), c("Luxembourg", "#e6cab5", ["Luxembourg"]),
  c("Denmark", "#e6c99c", ["Denmark", "Iceland", "Greenland", "Faeroe Is."]), c("Norway", "#7e97b4", ["Norway"]),
  c("Sweden", "#aea5c9", ["Sweden"]), c("Persia", "#b9a687", ["Iran"]),
  c("Nejd", "#d2b58a", ["Saudi Arabia"]), c("Yemen", "#b4a38b", ["Yemen"]), c("Oman", "#d2b58a", ["Oman"]),
], 1914, { west: -14, east: 50, south: 28, north: 68 });

export function owner1914Name(source: string, lon: number, lat: number): string | undefined {
  if (source === "Poland") {
    if (inside(lon, lat, [[14, 55], [23, 55], [22.8, 53.7], [20.7, 53.1], [19.1, 53.1], [18.2, 52.2], [18.1, 51.3], [18.7, 50.4], [19.2, 50.15], [18.8, 49.7], [14, 49.7]])) return "German Empire";
    if (lat < 50.3 + Math.max(0, lon - 19.5) * 0.16) return "Austria-Hungary";
    return "Russian Empire";
  }
  if (source === "Russia" && lon < 23 && lat > 54 && lat < 56) return "German Empire"; // East Prussia
  if (source === "Lithuania" && lon < 21.6 && lat < 56) return "German Empire"; // Memel
  if (source === "France" && inside(lon, lat, [[5.9, 49.5], [7.1, 49.2], [8.3, 49.0], [8.3, 47.5], [7.0, 47.5], [6.8, 48.1], [6.8, 48.6], [6, 49.0]])) return "German Empire";
  if (source === "Italy" && lat > 46.25 && lon > 10.3 && lon < 13.8) return "Austria-Hungary";
  if (source === "Romania" && (lon < 25.6 && lat > 45.4 || lat > 47.5 && lon < 26.5)) return "Austria-Hungary";
  if (source === "Ukraine" && (lon < 25.5 && lat < 50.6 || lon < 27 && lat < 48.6)) return "Austria-Hungary";
  if (source === "Serbia" && lat > 45) return "Austria-Hungary";
  if (source === "Moldova") return "Russian Empire";
  if (source === "Bulgaria" && lat > 43.75 && lon > 27) return "Romania";
  if (source === "Turkey" && lon > 41.6 && lat > 39.7) return "Russian Empire";
  return undefined;
}
export const ownerWW1 = (source: string, lon: number, lat: number) => {
  const name = owner1914Name(source, lon, lat);
  return name ? id(WW1_COUNTRIES, name) : sourceId(WW1_COUNTRIES, source);
};

const BLUE = "#386aad", RED = "#ee5158", NEUTRAL = "#bcbfc1";
export const NATO_1960_COUNTRIES = complete([
  c("West Germany", BLUE, ["Germany"], "NATO"), c("East Germany", RED, [], "Warsaw Pact"),
  c("USSR", RED, ["Russia", "Ukraine", "Belarus", "Estonia", "Latvia", "Lithuania", "Moldova", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan"], "Warsaw Pact"),
  c("Czechoslovakia", RED, ["Czechia", "Slovakia"], "Warsaw Pact"),
  ...["Poland", "Hungary", "Romania", "Bulgaria", "Albania"].map(name => c(name, RED, [name], "Warsaw Pact")),
  c("UK", BLUE, ["United Kingdom", "Malta", "Gibraltar"], "NATO"), c("France", BLUE, ["France", "Algeria"], "NATO"),
  ...["Italy", "Greece", "Turkey", "Portugal", "Netherlands", "Belgium", "Luxembourg", "Norway", "Iceland", "Canada"].map(name => c(name, BLUE, [name], "NATO")),
  c("USA", BLUE, ["United States of America"], "NATO"), c("Denmark", BLUE, ["Denmark", "Greenland", "Faeroe Is."], "NATO"),
  c("Yugoslavia", NEUTRAL, ["Serbia", "Croatia", "Slovenia", "Bosnia and Herz.", "Montenegro", "Kosovo", "Macedonia"]),
  ...["Spain", "Ireland", "Austria", "Switzerland", "Sweden", "Finland", "Morocco", "Tunisia", "Libya", "Egypt", "Israel", "Jordan", "Lebanon", "Iraq", "Iran", "Syria"].map(name => c(name, NEUTRAL, [name])),
  c("Cyprus", NEUTRAL, ["Cyprus", "N. Cyprus"]),
], 1960, { west: -26, east: 50, south: 30, north: 71 });
export const isEastGermany = isEasternGermanState;
export function ownerNATO1960(source: string, lon: number, lat: number): number {
  if (source === "Germany") return id(NATO_1960_COUNTRIES, isEastGermany(lon, lat) ? "East Germany" : "West Germany");
  if (source === "Palestine") return id(NATO_1960_COUNTRIES, lat < 31.6 && lon < 34.6 ? "Egypt" : "Jordan");
  return sourceId(NATO_1960_COUNTRIES, source);
}

export const COLONIAL_1914_COUNTRIES = complete([
  c("British Empire", "#ed1c24", ["United Kingdom", "Ireland", "Canada", "Australia", "New Zealand", "India", "Pakistan", "Bangladesh", "Myanmar", "Sri Lanka", "Malaysia", "Singapore", "Brunei", "Egypt", "Sudan", "S. Sudan", "Somaliland", "Kenya", "Uganda", "Zambia", "Zimbabwe", "Malawi", "Botswana", "South Africa", "Lesotho", "eSwatini", "Nigeria", "Ghana", "Sierra Leone", "Gambia", "Guyana", "Belize", "Jamaica", "Bahamas", "Barbados", "Trinidad and Tobago", "Bermuda", "Falkland Is.", "Malta", "Cyprus", "N. Cyprus", "Gibraltar", "Kuwait", "Bahrain", "Qatar", "United Arab Emirates", "Oman", "Mauritius", "Seychelles", "Fiji", "Solomon Is."]),
  c("French Empire", "#07568e", ["France", "Morocco", "Algeria", "Tunisia", "Mauritania", "Senegal", "Mali", "Guinea", "Côte d'Ivoire", "Burkina Faso", "Benin", "Niger", "Chad", "Central African Rep.", "Gabon", "Congo", "Djibouti", "Madagascar", "Comoros", "Vietnam", "Cambodia", "Laos", "New Caledonia", "Vanuatu"]),
  c("Russian Empire", "#652d8b", ["Russia", "Finland", "Poland", "Estonia", "Latvia", "Lithuania", "Ukraine", "Belarus", "Moldova", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan"]),
  c("German Empire", "#56585a", ["Germany", "Namibia", "Tanzania", "Rwanda", "Burundi", "Cameroon", "Togo", "Papua New Guinea"]),
  c("Austria-Hungary", "#dc2485", ["Austria", "Hungary", "Czechia", "Slovakia", "Slovenia", "Croatia", "Bosnia and Herz."]),
  c("Ottoman Empire", "#96ba4b", ["Turkey", "Syria", "Iraq", "Lebanon", "Israel", "Palestine", "Jordan"]),
  c("Belgian Empire", "#fff128", ["Belgium", "Dem. Rep. Congo"]),
  c("Portuguese Empire", "#007335", ["Portugal", "Angola", "Mozambique", "Guinea-Bissau", "Cabo Verde", "São Tomé and Principe", "Timor-Leste"]),
  c("Spanish Empire", "#ffec27", ["Spain", "W. Sahara", "Eq. Guinea"]), c("Italian Empire", "#3c9a38", ["Italy", "Libya", "Eritrea", "Somalia"]),
  c("Dutch Empire", "#f49a35", ["Netherlands", "Indonesia", "Suriname"]), c("Denmark", "#95ba50", ["Denmark", "Iceland", "Greenland", "Faeroe Is."]),
  c("USA", "#07568e", ["United States of America", "Philippines", "Puerto Rico", "Guam"]),
  c("Republic of China", "#ed1c24", ["China"]), c("Japan", "#ed1c24", ["Japan", "North Korea", "South Korea", "Taiwan"]),
  c("Mongolia", "#ed1c24", ["Mongolia"]), c("Tibet", "#ed1c24", []), c("Persia", "#ed1c24", ["Iran"]),
  c("Nejd", "#a7bb50", ["Saudi Arabia"]), c("Hejaz", "#96ba4b", []), c("Yemen", "#96ba4b", ["Yemen"]),
  c("Afghanistan", "#ed1c24", ["Afghanistan"]), c("Siam", "#aabd45", ["Thailand"]),
  c("Ethiopia", "#afbc43", ["Ethiopia"]), c("Liberia", "#ffed26", ["Liberia"]),
  c("Norway", "#ed1c24", ["Norway"]), c("Sweden", "#95ba50", ["Sweden"]),
  c("Brazil", "#007335", ["Brazil"]),
  ...["Mexico", "Guatemala", "Honduras", "El Salvador", "Nicaragua", "Costa Rica", "Panama", "Cuba", "Dominican Rep.", "Haiti", "Colombia", "Venezuela", "Ecuador", "Peru", "Bolivia", "Argentina", "Paraguay", "Uruguay"].map(name => c(name, "#fff128", [name])),
  c("Chile", "#ed1c24", ["Chile"]), c("Switzerland", "#95ba50", ["Switzerland"]),
], 1914);
export function ownerColonial1914(source: string, lon: number, lat: number): number {
  const historical = owner1914Name(source, lon, lat);
  if (historical) return id(COLONIAL_1914_COUNTRIES, historical);
  if (source === "France" && lon < -40) return id(COLONIAL_1914_COUNTRIES, "French Empire");
  if (source === "China") {
    if (lon < 98 && lat > 27 && lat < 36) return id(COLONIAL_1914_COUNTRIES, "Tibet");
    if (lon > 113.8 && lon < 114.5 && lat < 22.6) return id(COLONIAL_1914_COUNTRIES, "British Empire");
  }
  if (source === "Hong Kong") return id(COLONIAL_1914_COUNTRIES, "British Empire");
  if (source === "Macao") return id(COLONIAL_1914_COUNTRIES, "Portuguese Empire");
  if (source === "Saudi Arabia" && lon < 41 && lat > 19) return id(COLONIAL_1914_COUNTRIES, "Hejaz");
  if (source === "Papua New Guinea" && lat < -6) return id(COLONIAL_1914_COUNTRIES, "British Empire");
  return sourceId(COLONIAL_1914_COUNTRIES, source);
}

// Named period realms cover all visible Africa and Eurasia. These polygons are
// simplified political extents, not modern-country claims or exact survey lines.
export const MONGOL_1259_COUNTRIES = complete([
  c("Mongol Empire", "#009b99", ["Mongolia", "China", "Kazakhstan", "Kyrgyzstan", "Uzbekistan", "Turkmenistan", "Tajikistan", "Afghanistan", "Iran", "Iraq", "Azerbaijan", "Armenia", "Georgia", "Russia", "Ukraine", "Belarus", "Moldova", "North Korea", "South Korea"], "Mongols"),
  c("Song China", "#99175c", [], "Song"), c("Tibet", "#039a96", []), c("Dali", "#b53d86", []),
  c("Novgorod", "#65a4a4", []), c("Siberian Tribes", "#c9c2a8", []), c("Kingdom of Hungary", "#824b58", ["Hungary", "Slovakia", "Croatia"]),
  c("Poland", "#be3243", ["Poland"]), c("Holy Roman Empire", "#af4337", ["Germany", "Austria", "Czechia", "Netherlands", "Belgium", "Luxembourg", "Switzerland", "Slovenia"]),
  c("France", "#decb41", ["France"]), c("England", "#a92b32", ["United Kingdom"]), c("Scotland", "#248c76", []), c("Wales", "#50976b", []), c("Ireland", "#6aab75", ["Ireland"]),
  c("Castile", "#e3c144", ["Spain"]), c("Aragon", "#d5bc3c", []), c("Granada", "#56927d", []), c("Portugal", "#e3d36e", ["Portugal"]),
  c("Italian States", "#b9685b", ["Italy"]), c("Latin Empire", "#8d77b8", ["Greece", "Albania", "Macedonia"]), c("Nicaea", "#b88cc0", []),
  c("Sultanate of Rum", "#9051ac", ["Turkey", "Cyprus", "N. Cyprus"]), c("Bulgaria", "#d29965", ["Bulgaria", "Romania"]), c("Serbia", "#a75385", ["Serbia", "Kosovo", "Montenegro", "Bosnia and Herz."]),
  c("Mamluk Sultanate", "#276338", ["Egypt", "Syria", "Lebanon", "Israel", "Palestine", "Jordan"]), c("Crusader States", "#bdb258", []),
  c("Delhi Sultanate", "#dbc343", ["India", "Pakistan", "Bangladesh"]), c("Rajput Kingdoms", "#7760b9", []), c("Yadava", "#289647", []), c("Kakatiya", "#b06591", []), c("Hoysala", "#3c7949", []), c("Pandya", "#429380", []),
  c("Nepal", "#926cb0", ["Nepal", "Bhutan"]), c("Lanka", "#8d6da9", ["Sri Lanka"]), c("Japan", "#508e7b", ["Japan"]), c("Lithuania", "#799f7f", ["Lithuania", "Latvia", "Estonia"]),
  c("Norway", "#ae302b", ["Norway", "Iceland", "Greenland", "Faeroe Is."]), c("Sweden", "#bf452f", ["Sweden", "Finland"]), c("Denmark", "#b53832", ["Denmark"]),
  c("Dai Viet", "#bd3c88", ["Vietnam"]), c("Khmer Empire", "#bc278a", ["Cambodia", "Laos", "Thailand"]), c("Pagan", "#ae2077", ["Myanmar"]),
  c("Srivijaya", "#a75437", ["Indonesia", "Malaysia", "Singapore", "Brunei", "Timor-Leste"]), c("Singhasari", "#b7763a", []), c("Island Chiefdoms", "#937f6a", ["Philippines", "Taiwan"]),
  c("Arab Tribes", "#d1ccad", ["Saudi Arabia", "Kuwait", "United Arab Emirates", "Qatar", "Bahrain"]), c("Rasulid Sultanate", "#46683b", ["Yemen"]), c("Oman", "#728255", ["Oman"]),
  c("Marinid Sultanate", "#366c43", ["Morocco", "W. Sahara"]), c("Zayyanid Kingdom", "#456a40", ["Algeria"]), c("Hafsid Sultanate", "#577e4c", ["Tunisia", "Libya"]),
  c("Berber Tribes", "#cbcbbd", []), c("Mali Empire", "#ab56b1", ["Mali", "Senegal", "Gambia", "Guinea", "Guinea-Bissau", "Mauritania"]),
  c("Songhai", "#975e8c", ["Burkina Faso"]), c("Hausa States", "#a99c88", ["Nigeria", "Benin", "Togo", "Ghana", "Côte d'Ivoire", "Liberia", "Sierra Leone"]),
  c("Kanem Empire", "#afb55c", ["Chad", "Niger"]), c("Makuria", "#b5c080", ["Sudan", "S. Sudan"]),
  c("Abyssinia", "#618c51", ["Ethiopia", "Eritrea"]), c("Adal", "#c18151", ["Djibouti", "Somalia", "Somaliland"]),
  c("Kitara", "#968177", ["Uganda", "Rwanda", "Burundi", "Kenya"]), c("Swahili City-States", "#3c723e", ["Tanzania", "Mozambique", "Comoros"]),
  c("Central African Kingdoms", "#bcb9a3", ["Cameroon", "Central African Rep.", "Eq. Guinea", "Gabon", "Congo", "Dem. Rep. Congo", "Angola", "Zambia", "Malawi"]),
], 1259, { west: -18, east: 146, south: -12, north: 72 });
export function ownerMongol1259(source: string, lon: number, lat: number): number {
  let name: string | undefined;
  if (source === "China") {
    if (inside(lon, lat, [[79, 35], [85, 36.5], [91, 36], [96, 34], [99, 31], [97, 28], [91, 27], [84, 29]])) name = "Tibet";
    else if (lat < 27 && lon < 104) name = "Dali";
    else if (lat < 33 - Math.max(0, 110 - lon) * 0.15 && lon > 103) name = "Song China";
  }
  if (source === "Russia" && inside(lon, lat, [[27, 57], [32, 55.5], [40, 57], [47, 59], [54, 60], [58, 64], [61, 68], [53, 71], [27, 72]])) name = "Novgorod";
  if (source === "Russia" && lon > 62 && name !== "Novgorod") name = "Siberian Tribes";
  if (source === "United Kingdom") name = lat > 55.3 ? "Scotland" : lon < -3 && lat > 51.4 && lat < 53.5 ? "Wales" : "England";
  if (source === "Spain") name = lat < 38 && lon > -6 ? "Granada" : lon > -1.8 && lat > 38 ? "Aragon" : "Castile";
  if (source === "Turkey" && lon < 29.5) name = "Nicaea";
  if ((source === "Israel" || source === "Lebanon") && lon < 35.8 && lat > 32.5 && lat < 34.8) name = "Crusader States";
  if (source === "India") {
    if (lat < 10.5) name = "Pandya";
    else if (lat < 14.5) name = "Hoysala";
    else if (lat < 19 && lon > 78) name = "Kakatiya";
    else if (lat < 22) name = "Yadava";
    else if (lon < 77 && lat < 27) name = "Rajput Kingdoms";
  }
  if (source === "Indonesia" && lat < -5 && lon > 105 && lon < 116) name = "Singhasari";
  if ((source === "Algeria" || source === "Libya" || source === "Mauritania" || source === "Mali" || source === "Niger") && inside(lon, lat, [[-14, 25], [-9, 29], [0, 31], [9, 29], [16, 30], [23, 26], [20, 22], [10, 20], [1, 21], [-8, 22]])) name = "Berber Tribes";
  return name ? id(MONGOL_1259_COUNTRIES, name) : sourceId(MONGOL_1259_COUNTRIES, source);
}

export const MIDDLE_EAST_COUNTRIES = complete([
  c("Syria", "#ba6374", ["Syria"]), c("Lebanon", "#d0ac51", ["Lebanon"]), c("Israel", "#668bb4", ["Israel"]), c("Palestine", "#75a16f", ["Palestine"]),
  c("Jordan", "#bd9664", ["Jordan"]), c("Iraq", "#a281b0", ["Iraq"]), c("Turkey", "#bf6b5c", ["Turkey"]), c("Egypt", "#c5ad66", ["Egypt"]),
  c("Saudi Arabia", "#6d9a80", ["Saudi Arabia"]), c("Iran", "#789baf", ["Iran"]), c("Kuwait", "#cf8963", ["Kuwait"]),
  c("Bahrain", "#af7a9c", ["Bahrain"]), c("Qatar", "#a16f82", ["Qatar"]), c("United Arab Emirates", "#95ad64", ["United Arab Emirates"]),
  c("Oman", "#cb997e", ["Oman"]), c("Yemen", "#a8a06c", ["Yemen"]), c("Cyprus", "#70aaa6", ["Cyprus"]), c("Northern Cyprus", "#9ca57e", ["N. Cyprus"]),
], 2026, { west: 24, east: 65, south: 12, north: 43 });
export const ownerMiddleEast = (source: string) => sourceId(MIDDLE_EAST_COUNTRIES, source);