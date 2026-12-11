// Period sovereignty for modern atlas countries that a historical map's primary
// list does not cover. Each entry is [fromYear, label]; the last entry whose year
// is <= the scenario year wins. "" means the modern country name. Labels may name a
// colonial owner (merged into the matching primary empire via aliases) or a
// regional "Tribes" group for areas without an organised state.
import type { HistoricCountry } from "./pacific1941.data";
import { COUNTRIES_WORLD, countryOnMap, type LonLatBox } from "./worldModern.data";

const B = "British Empire", F = "French Empire", P = "Portuguese Empire", S = "Spanish Empire", N = "Dutch Empire";
const O = "Ottoman Empire", R = "Russian Empire", U = "USSR", G = "German Empire", I = "Italian Empire", BE = "Belgian Empire";
const US = "United States", J = "Japanese Empire", Q = "Qing Empire", DK = "Danish Realm", YU = "Yugoslavia", CS = "Czechoslovakia";
const NA = "North American Tribes", CA = "Caribbean Tribes", AM = "Amazonian Tribes", AN = "Andean Tribes", PA = "Patagonian Tribes";
const WA = "West African Tribes", CF = "Central African Tribes", EA = "East African Tribes", SA = "Southern African Tribes", SH = "Saharan Tribes";
const AR = "Arabian Tribes", ST = "Steppe Tribes", SI = "Siberian Tribes", AU = "Aboriginal Tribes", PI = "Pacific Islander Tribes", PP = "Papuan Tribes";
const IN = "Inuit Tribes", MG = "Malagasy Tribes", MA = "Mesoamerican Tribes", MO = "Maori Tribes";

type T = [number, string][];
const colony = (pre: string, owner: string, from: number, indep: number, extra: T = []): T =>
  [[0, pre], [from, owner], ...extra, [indep, ""]];

export const PERIOD_STATES: Record<string, T> = {
  // Americas
  "United States of America": [[0, NA], [1776, US], [1997, ""]],
  Canada: [[0, NA], [1763, B], [1867, ""]],
  Greenland: [[0, IN], [1721, DK]],
  Mexico: [[0, MA], [1521, S], [1821, ""]],
  Guatemala: colony(MA, S, 1524, 1821), Belize: colony(MA, B, 1798, 1981), Honduras: colony(MA, S, 1524, 1821),
  "El Salvador": colony(MA, S, 1524, 1821), Nicaragua: colony(MA, S, 1524, 1821), "Costa Rica": colony(MA, S, 1524, 1821),
  Panama: [[0, MA], [1519, S], [1821, "Colombia"], [1903, ""]],
  Cuba: colony(CA, S, 1511, 1902), Haiti: colony(CA, F, 1697, 1804), "Dominican Rep.": colony(CA, S, 1496, 1844),
  "Puerto Rico": [[0, CA], [1508, S], [1898, US]], Jamaica: colony(CA, B, 1655, 1962), Bahamas: colony(CA, B, 1718, 1973),
  "Trinidad and Tobago": colony(CA, B, 1797, 1962), Barbados: colony(CA, B, 1627, 1966), Bermuda: [[0, B]],
  Colombia: colony(AN, S, 1530, 1819), Venezuela: colony(AM, S, 1522, 1811), Ecuador: colony(AN, S, 1534, 1822),
  Peru: colony(AN, S, 1533, 1821), Bolivia: colony(AN, S, 1538, 1825), Chile: colony(AN, S, 1541, 1818),
  Argentina: colony(PA, S, 1580, 1816), Paraguay: colony(AM, S, 1537, 1811), Uruguay: colony(PA, S, 1680, 1828),
  Brazil: colony(AM, P, 1500, 1822), Guyana: [[0, AM], [1616, N], [1814, B], [1966, ""]],
  Suriname: colony(AM, N, 1667, 1975), "French Guiana": [[0, AM], [1664, F]], "Falkland Is.": [[0, PA], [1833, B]],
  // Europe
  Ireland: [[0, ""], [1171, "England"], [1707, B], [1922, ""]],
  Iceland: [[0, ""], [1262, "Norway"], [1397, DK], [1944, ""]],
  Finland: [[0, ST], [1250, "Sweden"], [1809, R], [1917, ""]],
  Norway: [[0, ""], [1397, DK], [1814, "Sweden"], [1905, ""]],
  Estonia: [[0, ""], [1710, R], [1918, ""], [1940, U], [1991, ""]], Latvia: [[0, ""], [1795, R], [1918, ""], [1940, U], [1991, ""]],
  Lithuania: [[0, ""], [1795, R], [1918, ""], [1940, U], [1991, ""]],
  Belarus: [[0, ""], [1795, R], [1922, U], [1991, ""]], Ukraine: [[0, ""], [1795, R], [1922, U], [1991, ""]],
  Moldova: [[0, ""], [1812, R], [1918, "Romania"], [1940, U], [1991, ""]],
  Poland: [[0, ""], [1795, R], [1918, ""]],
  Austria: [[0, ""], [1526, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, ""]], Hungary: [[0, ""], [1699, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, ""]],
  Czechia: [[0, ""], [1526, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, CS], [1993, ""]],
  Slovakia: [[0, "Hungary"], [1699, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, CS], [1939, ""], [1945, CS], [1993, ""]],
  Slovenia: [[0, ""], [1526, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, YU], [1991, ""]], Croatia: [[0, "Hungary"], [1699, "Habsburg Monarchy"], [1867, "Austria-Hungary"], [1918, YU], [1991, ""]],
  "Bosnia and Herz.": [[0, ""], [1463, O], [1878, "Austria-Hungary"], [1918, YU], [1992, ""]],
  Serbia: [[0, ""], [1459, O], [1817, ""], [1918, YU], [1992, ""]], Montenegro: [[0, ""], [1918, YU], [2006, ""]],
  Kosovo: [[0, ""], [1455, O], [1913, "Serbia"], [1918, YU], [1992, "Serbia"], [2008, ""]],
  Macedonia: [[0, ""], [1371, O], [1913, "Serbia"], [1918, YU], [1991, ""]],
  Albania: [[0, ""], [1479, O], [1912, ""]], Greece: [[0, ""], [1460, O], [1830, ""]], Bulgaria: [[0, ""], [1396, O], [1878, ""]],
  Romania: [[0, ""], [1859, ""]], Cyprus: [[0, ""], [1571, O], [1878, B], [1960, ""]], "N. Cyprus": [[0, ""], [1571, O], [1878, B], [1960, "Cyprus"], [1983, ""]],
  Malta: [[0, "Italy"], [1530, "Knights of Malta"], [1800, B], [1964, ""]], Vatican: [[0, "Italy"], [1929, ""]], Monaco: [[0, "Italy"], [1297, ""]], Andorra: [[0, "Spain"], [1278, ""]], Liechtenstein: [[0, "Germany"], [1719, ""]], Gibraltar: [[0, S], [1704, B]],
  // Caucasus, Central Asia and Siberia
  Georgia: [[0, ""], [1762, "Kartli-Kakheti"], [1801, R], [1922, U], [1991, ""]], Armenia: [[0, ""], [1502, "Persia"], [1828, R], [1922, U], [1991, ""]],
  Azerbaijan: [[0, ""], [1502, "Persia"], [1813, R], [1922, U], [1991, ""]],
  Kazakhstan: [[0, ST], [1465, "Kazakh Khanate"], [1847, R], [1922, U], [1991, ""]],
  Uzbekistan: [[0, ST], [1500, "Emirate of Bukhara"], [1868, R], [1922, U], [1991, ""]],
  Turkmenistan: [[0, ST], [1881, R], [1922, U], [1991, ""]], Kyrgyzstan: [[0, ST], [1709, "Khanate of Kokand"], [1876, R], [1922, U], [1991, ""]],
  Tajikistan: [[0, ST], [1500, "Emirate of Bukhara"], [1868, R], [1922, U], [1991, ""]],
  Russia: [[0, SI], [1547, R], [1922, U], [1991, ""]], Mongolia: [[0, ST], [1206, "Mongol Empire"], [1691, Q], [1911, ""]],
  // Middle East
  Turkey: [[0, ""], [1299, O], [1923, ""]], Syria: [[0, ""], [1516, O], [1920, F], [1946, ""]], Lebanon: [[0, ""], [1516, O], [1920, F], [1943, ""]],
  Israel: [[0, ""], [1516, O], [1920, B], [1948, ""]], Palestine: [[0, ""], [1516, O], [1920, B], [1948, "Jordan"], [1967, "Israel"], [1994, ""]],
  Jordan: [[0, ""], [1516, O], [1920, B], [1946, ""]], Iraq: [[0, ""], [1534, O], [1920, B], [1932, ""]],
  Iran: [[0, "Persia"], [1935, ""]], Afghanistan: [[0, ""], [1747, "Durrani Empire"], [1823, ""]],
  "Saudi Arabia": [[0, AR], [1744, "Emirate of Diriyah"], [1818, AR], [1824, "Emirate of Nejd"], [1932, ""]],
  Yemen: [[0, ""], [1849, O], [1918, ""]], Oman: [[0, ""], [1856, "Muscat and Oman"], [1970, ""]],
  Kuwait: [[0, AR], [1752, ""], [1899, B], [1961, ""]], Qatar: [[0, AR], [1916, B], [1971, ""]],
  Bahrain: [[0, AR], [1861, B], [1971, ""]], "United Arab Emirates": [[0, AR], [1820, B], [1971, ""]],
  // South, East and Southeast Asia
  India: [[0, ""], [1674, "Maratha Empire"], [1818, B], [1947, ""]], Pakistan: [[0, ""], [1747, "Durrani Empire"], [1849, B], [1947, ""]],
  Bangladesh: [[0, ""], [1757, B], [1947, "Pakistan"], [1971, ""]], "Sri Lanka": [[0, ""], [1658, N], [1796, B], [1948, ""]],
  Nepal: [[0, ""], [1768, ""]], Bhutan: [[0, ""]], Myanmar: [[0, ""], [1752, "Burma"], [1885, B], [1948, ""]],
  Thailand: [[0, "Siam"], [1939, ""]], Laos: [[0, ""], [1779, "Siam"], [1893, F], [1953, ""]], Cambodia: [[0, ""], [1863, F], [1953, ""]],
  Vietnam: [[0, "Dai Viet"], [1802, "Vietnam"], [1885, F], [1945, ""]],
  Malaysia: [[0, "Malay Sultanates"], [1824, B], [1957, ""]], Singapore: [[0, "Malay Sultanates"], [1819, B], [1963, "Malaysia"], [1965, ""]], Brunei: [[0, "Brunei Sultanate"], [1888, B], [1984, ""]],
  Indonesia: [[0, ""], [1800, N], [1945, ""]], "Timor-Leste": [[0, ""], [1702, P], [1976, "Indonesia"], [2002, ""]],
  Philippines: [[0, "Island Chiefdoms"], [1565, S], [1898, US], [1946, ""]],
  China: [[0, ""], [1644, Q], [1912, "Republic of China"], [1949, ""]], Taiwan: [[0, PI], [1683, Q], [1895, J], [1945, "Republic of China"], [1949, "Taiwan"]],
  "Hong Kong": [[0, "China"], [1842, B], [1997, "China"]], Macao: [[0, "China"], [1557, P], [1999, "China"]],
  Japan: [[0, ""], [1603, "Tokugawa Japan"], [1868, J], [1945, ""]],
  "North Korea": [[0, "Korea"], [1392, "Joseon"], [1897, "Korean Empire"], [1910, J], [1945, ""]],
  "South Korea": [[0, "Korea"], [1392, "Joseon"], [1897, "Korean Empire"], [1910, J], [1945, ""]],
  // Oceania
  Australia: [[0, AU], [1830, B], [1901, ""]], "New Zealand": [[0, MO], [1840, B], [1907, ""]],
  "Papua New Guinea": [[0, PP], [1884, G], [1914, "Australia"], [1975, ""]], Fiji: colony(PI, B, 1874, 1970),
  "Solomon Is.": colony(PI, B, 1893, 1978), Vanuatu: colony(PI, F, 1906, 1980), "New Caledonia": [[0, PI], [1853, F]],
  "Fr. Polynesia": [[0, PI], [1842, F]], Samoa: [[0, PI], [1900, G], [1914, "New Zealand"], [1962, ""]], Tonga: [[0, ""]],
  Micronesia: [[0, PI], [1899, G], [1914, J], [1945, US], [1986, ""]], "Marshall Is.": [[0, PI], [1885, G], [1914, J], [1945, US], [1986, ""]],
  Palau: [[0, PI], [1899, G], [1914, J], [1945, US], [1994, ""]], Guam: [[0, PI], [1668, S], [1898, US]],
  "N. Mariana Is.": [[0, PI], [1668, S], [1899, G], [1914, J], [1945, US]], Kiribati: colony(PI, B, 1892, 1979),
  Nauru: [[0, PI], [1888, G], [1914, "Australia"], [1968, ""]],
  // North Africa
  Egypt: [[0, ""], [1517, O], [1882, B], [1922, ""]], Libya: [[0, ""], [1551, O], [1912, I], [1951, ""]],
  Tunisia: [[0, ""], [1574, O], [1881, F], [1956, ""]], Algeria: [[0, ""], [1516, O], [1830, F], [1962, ""]],
  Morocco: [[0, ""], [1912, F], [1956, ""]], "W. Sahara": [[0, SH], [1884, S], [1976, "Morocco"]],
  Mauritania: colony(SH, F, 1903, 1960), Sudan: [[0, "Makuria"], [1504, "Funj Sultanate"], [1820, O], [1899, B], [1956, ""]],
  "S. Sudan": [[0, EA], [1899, B], [1956, "Sudan"], [2011, ""]],
  // West Africa
  Senegal: colony(WA, F, 1850, 1960), Gambia: colony(WA, B, 1816, 1965), "Guinea-Bissau": colony(WA, P, 1879, 1974),
  Guinea: colony(WA, F, 1891, 1958), "Sierra Leone": colony(WA, B, 1808, 1961), Liberia: [[0, WA], [1847, ""]],
  "Côte d'Ivoire": colony(WA, F, 1893, 1960), Ghana: [[0, WA], [1701, "Ashanti Empire"], [1902, B], [1957, ""]],
  Togo: [[0, WA], [1884, G], [1916, F], [1960, ""]], Benin: [[0, WA], [1600, "Dahomey"], [1894, F], [1960, ""]],
  Nigeria: [[0, WA], [1600, "Oyo Empire"], [1804, "Sokoto Caliphate"], [1900, B], [1960, ""]],
  Mali: [[0, WA], [1235, "Mali Empire"], [1600, "Bambara Empire"], [1892, F], [1960, ""]],
  "Burkina Faso": colony(WA, F, 1896, 1960), Niger: colony(SH, F, 1900, 1960), Chad: [[0, SH], [1380, "Bornu Empire"], [1900, F], [1960, ""]],
  "Cabo Verde": colony(WA, P, 1462, 1975),
  // Central Africa
  Cameroon: [[0, CF], [1884, G], [1916, F], [1960, ""]], "Central African Rep.": colony(CF, F, 1903, 1960),
  Gabon: colony(CF, F, 1886, 1960), Congo: colony(CF, F, 1880, 1960), "Eq. Guinea": colony(CF, S, 1778, 1968),
  "São Tomé and Principe": colony(CF, P, 1470, 1975), "Dem. Rep. Congo": [[0, CF], [1885, BE], [1960, ""]],
  Rwanda: [[0, ""], [1897, G], [1916, BE], [1962, ""]], Burundi: [[0, ""], [1897, G], [1916, BE], [1962, ""]],
  Angola: [[0, CF], [1575, P], [1975, ""]],
  // East Africa
  Ethiopia: [[0, ""], [1936, I], [1941, ""]], Eritrea: [[0, "Ethiopia"], [1890, I], [1941, B], [1952, "Ethiopia"], [1993, ""]],
  Djibouti: colony(EA, F, 1884, 1977), Somalia: colony(EA, I, 1889, 1960), Somaliland: [[0, EA], [1884, B], [1960, "Somalia"]],
  Kenya: colony(EA, B, 1895, 1963), Uganda: [[0, "Buganda"], [1894, B], [1962, ""]],
  Tanzania: [[0, EA], [1885, G], [1916, B], [1961, ""]], Mozambique: colony(EA, P, 1505, 1975),
  Malawi: colony(EA, B, 1891, 1964), Zambia: colony(SA, B, 1889, 1964), Madagascar: [[0, MG], [1787, "Merina Kingdom"], [1896, F], [1960, ""]],
  Comoros: colony(EA, F, 1886, 1975), Seychelles: [[0, EA], [1756, F], [1814, B], [1976, ""]], Mauritius: [[0, EA], [1638, N], [1715, F], [1810, B], [1968, ""]],
  // Southern Africa
  Zimbabwe: [[0, SA], [1888, B], [1965, "Rhodesia"], [1980, ""]], Botswana: colony(SA, B, 1885, 1966),
  Namibia: [[0, SA], [1884, G], [1915, "South Africa"], [1990, ""]], "South Africa": [[0, SA], [1652, N], [1806, B], [1910, ""]],
  Lesotho: colony(SA, B, 1868, 1966), eSwatini: colony(SA, B, 1903, 1968),
  // Sovereign homelands, so colonies and the mother country share one empire
  "United Kingdom": [[0, "England"], [1707, B], [1997, ""]], France: [[0, ""], [1830, F], [1977, ""]],
  Spain: [[0, ""], [1492, S], [1976, ""]], Portugal: [[0, ""], [1415, P], [1975, ""]], Netherlands: [[0, ""], [1800, N], [1975, ""]],
  Belgium: [[0, ""], [1885, BE], [1962, ""]], Denmark: [[0, ""], [1721, DK], [1979, ""]], Italy: [[0, "Italian States"], [1861, ""], [1890, I], [1947, ""]],
  Germany: [[0, "Holy Roman Empire"], [1871, G], [1919, ""]],
  // Small territories and microstates
  "U.S. Virgin Is.": [[0, DK], [1917, US]], "American Samoa": [[0, PI], [1900, US]], Åland: [[0, "Sweden"], [1809, R], [1917, "Finland"]],
  "Br. Indian Ocean Ter.": [[0, F], [1814, B], [1997, "United Kingdom"]], "Saint Helena": [[0, WA], [1659, B], [1997, "United Kingdom"]],
  "Pitcairn Is.": [[0, PI], [1838, B], [1997, "United Kingdom"]], Anguilla: [[0, CA], [1650, B], [1997, "United Kingdom"]],
  "Cayman Is.": [[0, CA], [1670, B], [1997, "United Kingdom"]], "British Virgin Is.": [[0, CA], [1672, B], [1997, "United Kingdom"]],
  "Turks and Caicos Is.": [[0, CA], [1799, B], [1997, "United Kingdom"]], Montserrat: [[0, CA], [1632, B], [1997, "United Kingdom"]],
  Jersey: [[0, "England"], [1707, B], [1997, "United Kingdom"]], Guernsey: [[0, "England"], [1707, B], [1997, "United Kingdom"]],
  "Isle of Man": [[0, "Norway"], [1266, "Scotland"], [1399, "England"], [1707, B], [1997, "United Kingdom"]],
  "St. Vin. and Gren.": colony(CA, B, 1763, 1979), "Saint Lucia": colony(CA, B, 1814, 1979), "St. Kitts and Nevis": colony(CA, B, 1713, 1983),
  Grenada: colony(CA, B, 1763, 1974), Dominica: colony(CA, B, 1763, 1978), "Antigua and Barb.": colony(CA, B, 1632, 1981),
  Niue: [[0, PI], [1901, "New Zealand"]], "Cook Is.": [[0, PI], [1901, "New Zealand"]],
  Aruba: [[0, CA], [1636, N], [1975, "Netherlands"]], "Curaçao": [[0, CA], [1634, N], [1975, "Netherlands"]], "Sint Maarten": [[0, CA], [1648, N], [1975, "Netherlands"]],
  "St. Pierre and Miquelon": [[0, NA], [1763, F], [1977, "France"]], "Wallis and Futuna Is.": [[0, PI], [1888, F], [1977, "France"]],
  "St-Martin": [[0, CA], [1648, F], [1977, "France"]], "St-Barthélemy": [[0, CA], [1648, F], [1784, "Sweden"], [1878, F], [1977, "France"]],
  "Faeroe Is.": [[0, "Norway"], [1397, DK]], "Indian Ocean Ter.": [[0, PI], [1888, B], [1958, "Australia"]], "Norfolk Island": [[0, PI], [1788, B], [1914, "Australia"]],
  "Ashmore and Cartier Is.": [[0, AU], [1878, B], [1933, "Australia"]], "Siachen Glacier": [[0, "India"]], Maldives: [[0, ""], [1887, B], [1965, ""]],
};

/** Alternative names primaries use for the same owner; tried in order. */
const ALIASES: Record<string, string[]> = {
  [B]: ["UK", "United Kingdom", "Britain", "England"], [F]: ["France"], [P]: ["Portugal"], [S]: ["Spain"], [N]: ["Netherlands", "Dutch Republic"],
  [I]: ["Italy", "Italian East Africa"], [G]: ["Germany"], [BE]: ["Belgium", "Belgian Congo"], [J]: ["Japan", "Empire of Japan"],
  [US]: ["USA", "United States of America"], "United States of America": [US, "USA"], "United Kingdom": ["UK", B], France: [F], Spain: [S], Portugal: [P], Netherlands: [N], Belgium: [BE], Denmark: [DK], Italy: [I], Germany: [G], England: [B], [U]: ["Soviet Union"], [DK]: ["Denmark", "Denmark-Norway"], [O]: ["Ottoman Turkey"],
  [R]: ["Russia"], [Q]: ["China"], "Republic of China": ["China", "Nationalist China"], "South Africa": ["Union of South Africa", B],
  Australia: [B], "New Zealand": [B], Rhodesia: [B], Persia: ["Iran"], Siam: ["Thailand"], Burma: ["Myanmar"],
  Ethiopia: ["Abyssinia"], "Habsburg Monarchy": ["Austria-Hungary"], "Austria-Hungary": ["Habsburg Monarchy"], [YU]: ["Serbia"], Israel: [], Jordan: ["Transjordan"],
};

export function periodLabel(modern: string, year: number): string {
  const t = PERIOD_STATES[modern];
  if (!t) return modern;
  let label = t[0][1];
  for (const [from, l] of t) if (from <= year) label = l;
  return label || modern;
}

const TRIBE_COLOR = "#c9c2a8";
/**
 * Add every atlas country the primary list does not cover, using the period-correct
 * owner for the scenario year: merged into a matching primary empire, a period state,
 * or a regional tribes group.
 */
export function completeForYear(primary: HistoricCountry[], year: number, bounds?: LonLatBox): HistoricCountry[] {
  // Regional maps only add countries that actually appear inside their bounds.
  const onMap = (src: string) => !bounds || countryOnMap(src, bounds);
  if (year >= 2000) {
    const covered = new Set(primary.flatMap((c) => c.sources));
    return [...primary, ...COUNTRIES_WORLD.filter((c) => !covered.has(c.sources[0]) && onMap(c.sources[0]))];
  }
  const out = primary.map((c) => ({ ...c, sources: [...c.sources] }));
  const covered = new Set(out.flatMap((c) => c.sources));
  const find = (label: string) => {
    for (const name of [label, ...(ALIASES[label] ?? [])]) {
      const hit = out.find((c) => c.name === name);
      if (hit) return hit;
    }
    // A label naming another atlas country joins whichever primary realm holds it.
    return out.find((c) => c.sources.includes(label) && label !== c.name && primary.includes(primary.find((p) => p.name === c.name)!));
  };
  for (const m of COUNTRIES_WORLD) {
    const src = m.sources[0];
    if (covered.has(src) || !onMap(src)) continue;
    const label = periodLabel(src, year);
    const hit = find(label);
    if (hit) { hit.sources.push(src); continue; }
    const modern = label === src ? m.color : label.endsWith("Tribes") ? TRIBE_COLOR : m.color;
    out.push({ name: label, color: modern, sources: [src], faction: label });
  }
  return out;
}
