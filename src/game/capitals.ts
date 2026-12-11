import { CAPITAL_LOCATIONS, type CapitalLocation } from "./capitals.data";
import { projectLocation, type MapBounds } from "./projection";

const city = (name: string, lon: number, lat: number): CapitalLocation => ({ name, lon, lat });
const aliases: Record<string, string> = {
  "USA": "United States", "United States of America": "United States", "UK": "United Kingdom",
  "USSR": "Russia", "DR Congo": "Democratic Republic of the Congo", "Dem. Rep. Congo": "Democratic Republic of the Congo",
  "Congo": "Republic of the Congo", "Czechia": "Czech Republic", "Bosnia": "Bosnia and Herzegovina", "Bosnia and Herz.": "Bosnia and Herzegovina",
  "Macedonia": "North Macedonia", "N. Cyprus": "Northern Cyprus", "S. Sudan": "South Sudan", "Eq. Guinea": "Equatorial Guinea",
  "W. Sahara": "Western Sahara", "eSwatini": "Swaziland", "Eswatini": "Swaziland", "Cabo Verde": "Cape Verde", "Timor-Leste": "East Timor",
  "São Tomé and Principe": "Sao Tome and Principe", "São Tomé and Príncipe": "Sao Tome and Principe",
  "Côte d'Ivoire": "Ivory Coast", "Brunei": "Brunei Darussalam", "Faeroe Is.": "Faroe Islands",
};
const historical: Record<string, CapitalLocation> = {
  "USSR": city("Moscow", 37.6173, 55.7558), "North Vietnam": city("Hanoi", 105.8342, 21.0278),
  "South Vietnam": city("Saigon", 106.6297, 10.8231), "Burma": city("Rangoon", 96.1561, 16.8661),
  "West Germany": city("Bonn", 7.0982, 50.7374), "East Germany": city("East Berlin", 13.412, 52.522),
  "Czechoslovakia": city("Prague", 14.4378, 50.0755), "Yugoslavia": city("Belgrade", 20.4489, 44.7866),
  "British Empire": city("London", -0.1276, 51.5072), "French Empire": city("Paris", 2.3522, 48.8566),
  "German Empire": city("Berlin", 13.405, 52.52), "Italian Empire": city("Rome", 12.4964, 41.9028),
  "Portuguese Empire": city("Lisbon", -9.1393, 38.7223), "Spanish Empire": city("Madrid", -3.7038, 40.4168),
  "Belgian Congo": city("Léopoldville", 15.2663, -4.325), "Italian East Africa": city("Addis Ababa", 38.7578, 8.9806),
  "Ottoman Empire": city("Constantinople", 28.9784, 41.0082), "Persia": city("Tehran", 51.389, 35.6892),
  "Union": city("Washington", -77.0369, 38.9072), "Confederacy": city("Richmond", -77.436, 37.5407),
  "Wei": city("Luoyang", 112.454, 34.62), "Shu Han": city("Chengdu", 104.066, 30.572), "Eastern Wu": city("Wuchang", 114.88, 30.4),
  "Baltics": city("Riga", 24.105, 56.949),
  "Austria-Hungary": city("Vienna", 16.3738, 48.2082), "Russian Empire": city("Saint Petersburg", 30.3351, 59.9343),
  "Belgian Empire": city("Brussels", 4.3517, 50.8503), "Dutch Empire": city("Amsterdam", 4.8952, 52.3702),
  "Republic of China": city("Beijing", 116.4074, 39.9042), "Tibet": city("Lhasa", 91.1175, 29.65),
  "Mongol Empire": city("Karakorum", 102.82, 47.2), "Song China": city("Lin'an", 120.155, 30.274),
  "Mamluk Sultanate": city("Cairo", 31.2357, 30.0444), "Delhi Sultanate": city("Delhi", 77.209, 28.6139),
  "Kingdom of Hungary": city("Buda", 19.04, 47.497), "Holy Roman Empire": city("Aachen", 6.0839, 50.7753),
  "England": city("London", -0.1276, 51.5072), "Scotland": city("Scone", -3.435, 56.42), "Wales": city("Aberffraw", -4.46, 53.19),
  "Castile": city("Burgos", -3.6969, 42.3439), "Aragon": city("Zaragoza", -0.8891, 41.6488), "Granada": city("Granada", -3.5986, 37.1773),
  "Latin Empire": city("Constantinople", 28.9784, 41.0082), "Nicaea": city("Nicaea", 29.7211, 40.4286),
  "Sultanate of Rum": city("Konya", 32.4846, 37.8746), "Novgorod": city("Novgorod", 31.2755, 58.5215),
  "Dali": city("Dali", 100.225, 25.6065), "Dai Viet": city("Thang Long", 105.8342, 21.0278),
  "Khmer Empire": city("Angkor", 103.867, 13.412), "Pagan": city("Bagan", 94.8585, 21.1717),
  "Mali Empire": city("Niani", -8.43, 11.38), "Marinid Sultanate": city("Fez", -5.0078, 34.0331),
  "Zayyanid Kingdom": city("Tlemcen", -1.315, 34.878), "Hafsid Sultanate": city("Tunis", 10.1815, 36.8065),
  "Abyssinia": city("Lalibela", 39.047, 12.031), "Kanem Empire": city("Njimi", 15.5, 14.7),
  "Nejd": city("Riyadh", 46.6753, 24.7136), "Hejaz": city("Mecca", 39.8579, 21.3891),
  "Crusader States": city("Acre", 35.0828, 32.9281),
};

export function capitalLocation(name: string, source?: string): CapitalLocation | undefined {
  if (source === "colonialWorld" && name === "Brazil") return city("Rio de Janeiro", -43.1729, -22.9068);
  if (source === "colonialWorld" && name === "Mongolia") return city("Urga", 106.9057, 47.8864);
  if (source === "colonialWorld" && name === "Yemen") return city("Sana'a", 44.2075, 15.3694);
  if (source === "mongolEurasia" && name === "France") return city("Paris", 2.3522, 48.8566);
  if (historical[name]) return historical[name];
  if ((source === "atlantic1939" || source === "europe1939") && name === "Lithuania") return city("Kaunas", 23.9036, 54.8985);
  if (source === "vietnam1968" && name === "Pakistan") return city("Islamabad", 73.0479, 33.6844);
  if ((source === "pacific1941" || source === "vietnam1968") && name === "China") return city(source === "pacific1941" ? "Chongqing" : "Beijing", source === "pacific1941" ? 106.5516 : 116.4074, source === "pacific1941" ? 29.563 : 39.9042);
  if (name === "Netherlands") return city("Amsterdam", 4.8952, 52.3702);
  if (name === "Palestine") return city("Ramallah", 35.2034, 31.9038);
  return CAPITAL_LOCATIONS[name] ?? CAPITAL_LOCATIONS[aliases[name] ?? ""];
}

export interface CapitalCity { cell: number; name: string; x: number; y: number }

const SECOND_CITY_NAMES: Record<string, string> = {
  "United States": "New York", USA: "New York", "United Kingdom": "Birmingham", UK: "Birmingham",
  France: "Lyon", Germany: "Hamburg", "German Empire": "Hamburg", Italy: "Milan", "Italian Empire": "Milan",
  Spain: "Barcelona", "Spanish Empire": "Barcelona", Portugal: "Porto", "Portuguese Empire": "Porto",
  Russia: "Saint Petersburg", USSR: "Leningrad", China: "Shanghai", India: "Mumbai", Japan: "Osaka",
  Canada: "Toronto", Mexico: "Guadalajara", Brazil: "São Paulo", Argentina: "Córdoba", Australia: "Sydney",
  Turkey: "Istanbul", "Ottoman Empire": "Ankara", Iran: "Mashhad", Persia: "Tabriz", Egypt: "Alexandria",
  Poland: "Kraków", Ukraine: "Kharkiv", Sweden: "Gothenburg", Norway: "Bergen", Finland: "Tampere",
  Denmark: "Aarhus", Netherlands: "Rotterdam", Belgium: "Antwerp", Austria: "Graz", Greece: "Thessaloniki",
  Romania: "Cluj", Hungary: "Debrecen", Yugoslavia: "Zagreb", Czechoslovakia: "Brno", Switzerland: "Zürich",
  "North Korea": "Hamhung", "South Korea": "Busan", "North Vietnam": "Haiphong", "South Vietnam": "Da Nang",
  Wei: "Ye", "Shu Han": "Hanzhong", "Eastern Wu": "Jianye", Union: "New York", Confederacy: "Atlanta",
  "British Empire": "Manchester", "French Empire": "Marseille", "Belgian Congo": "Élisabethville",
  "Russian Empire": "Moscow", "Austria-Hungary": "Budapest", "Belgian Empire": "Antwerp", "Dutch Empire": "Rotterdam",
  "West Germany": "Hamburg", "East Germany": "Leipzig", "Republic of China": "Shanghai",
  "Mongol Empire": "Bukhara", "Song China": "Jiankang", "Mamluk Sultanate": "Alexandria", "Delhi Sultanate": "Lahore",
  "Kingdom of Hungary": "Zagreb", "England": "York", "Castile": "Toledo", "Holy Roman Empire": "Nuremberg",
  "Mali Empire": "Timbuktu", "Marinid Sultanate": "Marrakesh", "Dai Viet": "Hai Duong", "Pagan": "Sagaing",
  "Syria": "Aleppo", "Lebanon": "Tripoli", "Israel": "Tel Aviv", "Palestine": "Gaza", "Jordan": "Irbid",
  "Iraq": "Basra", "Saudi Arabia": "Jeddah", "Kuwait": "Al Jahra", "Bahrain": "Muharraq", "Qatar": "Al Khor",
  "United Arab Emirates": "Dubai", "Oman": "Salalah", "Yemen": "Taiz", "Cyprus": "Limassol", "Northern Cyprus": "Kyrenia",
};

/** Real coordinates (lon, lat) for named secondary cities. */
const SECOND_CITY_COORDS: Record<string, [number, number]> = {
  "New York": [-74.006, 40.7128], Birmingham: [-1.8904, 52.4862], Lyon: [4.8357, 45.764], Hamburg: [9.9937, 53.5511],
  Milan: [9.19, 45.4642], Barcelona: [2.1734, 41.3851], Porto: [-8.6291, 41.1579], "Saint Petersburg": [30.3351, 59.9343],
  Leningrad: [30.3351, 59.9343], Shanghai: [121.4737, 31.2304], Mumbai: [72.8777, 19.076], Osaka: [135.5023, 34.6937],
  Toronto: [-79.3832, 43.6532], Guadalajara: [-103.3496, 20.6597], "São Paulo": [-46.6333, -23.5505], "Córdoba": [-64.1888, -31.4201],
  Sydney: [151.2093, -33.8688], Istanbul: [28.9784, 41.0082], Ankara: [32.8597, 39.9334], Mashhad: [59.6168, 36.2605],
  Tabriz: [46.2919, 38.08], Alexandria: [29.9187, 31.2001], "Kraków": [19.945, 50.0647], Kharkiv: [36.2304, 49.9935],
  Gothenburg: [11.9746, 57.7089], Bergen: [5.3221, 60.3913], Tampere: [23.761, 61.4978], Aarhus: [10.2039, 56.1629],
  Rotterdam: [4.4777, 51.9244], Antwerp: [4.4025, 51.2194], Graz: [15.4395, 47.0707], Thessaloniki: [22.9444, 40.6401],
  Cluj: [23.6236, 46.7712], Debrecen: [21.6273, 47.5316], Zagreb: [15.9819, 45.815], Brno: [16.6068, 49.1951],
  "Zürich": [8.5417, 47.3769], Hamhung: [127.5364, 39.9183], Busan: [129.0756, 35.1796], Haiphong: [106.6881, 20.8449],
  "Da Nang": [108.2022, 16.0544], Ye: [114.6, 36.3], Hanzhong: [107.03, 33.07], Jianye: [118.7969, 32.0603],
  Atlanta: [-84.388, 33.749], Manchester: [-2.2426, 53.4808], Marseille: [5.3698, 43.2965], "Élisabethville": [27.4794, -11.6609],
  Moscow: [37.6173, 55.7558], Budapest: [19.04, 47.497], Leipzig: [12.3731, 51.3397], Bukhara: [64.43, 39.77],
  Jiankang: [118.7969, 32.0603], Lahore: [74.3587, 31.5204], York: [-1.0827, 53.9614], Toledo: [-4.0273, 39.8628],
  Nuremberg: [11.0767, 49.4521], Timbuktu: [-3.0074, 16.7666], Marrakesh: [-7.9811, 31.6295], "Hai Duong": [106.333, 20.938],
  Sagaing: [95.9797, 21.8787], Aleppo: [37.1343, 36.2021], Tripoli: [35.8497, 34.4367], "Tel Aviv": [34.7818, 32.0853],
  Gaza: [34.4668, 31.5017], Irbid: [35.85, 32.5556], Basra: [47.7804, 30.5085], Jeddah: [39.1925, 21.4858],
  "Al Jahra": [47.6581, 29.3375], Muharraq: [50.6119, 26.2572], "Al Khor": [51.4969, 25.6839], Dubai: [55.2708, 25.2048],
  Salalah: [54.0924, 17.0194], Taiz: [44.01, 13.5789], Limassol: [33.0413, 34.6786], Kyrenia: [33.3167, 35.3417],
};

export type Projector = (lon: number, lat: number) => [number, number];
const toProjector = (w: number, h: number, p: MapBounds | Projector): Projector =>
  typeof p === "function" ? p : (lon, lat) => projectLocation(lon, lat, w, h, p);

/** Nearest cell owned by `id` to (x, y) within a radius, skipping `exclude`. */
function snap(w: number, h: number, owner: Int16Array, id: number, x: number, y: number, radius: number, exclude = -1): number {
  if (x < -radius || y < -radius || x >= w + radius || y >= h + radius) return -1;
  let cell = -1, best = Infinity;
  for (let cy = Math.max(0, Math.floor(y) - radius); cy < Math.min(h, Math.floor(y) + radius + 1); cy++)
    for (let cx = Math.max(0, Math.floor(x) - radius); cx < Math.min(w, Math.floor(x) + radius + 1); cx++) {
      const c = cy * w + cx;
      const d = (cx + 0.5 - x) ** 2 + (cy + 0.5 - y) ** 2;
      if (owner[c] === id && c !== exclude && d < best) { cell = c; best = d; }
    }
  return cell;
}

function ownedCells(owner: Int16Array, count: number) {
  const cells = Array.from({ length: count }, () => [] as number[]);
  for (let c = 0; c < owner.length; c++) if (owner[c] >= 0 && cells[owner[c]]) cells[owner[c]].push(c);
  return cells;
}

/** Most central cell of a country (closest to its centroid). */
function centralCell(w: number, country: number[]): number {
  const cx = country.reduce((s, c) => s + c % w, 0) / country.length;
  const cy = country.reduce((s, c) => s + Math.floor(c / w), 0) / country.length;
  let best = country[0], bd = Infinity;
  for (const c of country) { const d = (c % w - cx) ** 2 + (Math.floor(c / w) - cy) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}

/** Cell far from the capital but still inside the country's core. */
function distantCell(w: number, country: number[], cap: number): number {
  const cx = country.reduce((s, c) => s + c % w + 0.5, 0) / country.length;
  const cy = country.reduce((s, c) => s + Math.floor(c / w) + 0.5, 0) / country.length;
  let best = country[0], bestScore = -Infinity;
  for (const c of country) {
    if (c === cap && country.length > 1) continue;
    const x = c % w + 0.5, y = Math.floor(c / w) + 0.5;
    const score = Math.hypot(x - (cap % w + 0.5), y - (Math.floor(cap / w) + 0.5)) * 0.55 - Math.hypot(x - cx, y - cy);
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

const at = (w: number, cell: number, name: string): CapitalCity => ({ cell, name, x: cell % w + 0.5, y: Math.floor(cell / w) + 0.5 });

/** Up to this many major cities per country besides its capital. */
export const MAJOR_CITY_COUNT = 2;
/** Major cities sit at least this many cells from the capital and from each other. */
const CITY_GAP = 3;

type Candidates = CapitalLocation | CapitalLocation[] | undefined;
const asList = (c: Candidates): CapitalLocation[] => (c ? (Array.isArray(c) ? c : [c]) : []);

/** Real towns (list order = preference) grouped by the realm whose land they lie on; towns may sit just offshore. */
function townsByOwner(w: number, h: number, owner: Int16Array, project: Projector | undefined, towns: CapitalLocation[] | undefined) {
  const by = new Map<number, CapitalCity[]>();
  const all: CapitalCity[] = [];
  if (!project || !towns) return { by, all };
  for (const town of towns) {
    const [x, y] = project(town.lon, town.lat);
    if (!(x >= 0 && y >= 0 && x < w && y < h)) {
      // Off-map towns can still name an edge sliver of the same country.
      if (x > -NAME_RADIUS && y > -NAME_RADIUS && x < w + NAME_RADIUS && y < h + NAME_RADIUS) all.push({ cell: -1, name: town.name, x, y });
      continue;
    }
    const cell = Math.floor(y) * w + Math.floor(x);
    const placed = at(w, cell, town.name);
    all.push(placed);
    const id = owner[cell];
    if (id < 0) continue;
    const list = by.get(id);
    if (list) list.push(placed); else by.set(id, [placed]);
  }
  return { by, all };
}

/** Cells within which an unowned, offshore or off-map town may name a placeholder city. */
const NAME_RADIUS = 15;

/** Name of the nearest real town within a few cells of `cell`, for cells that need a placeholder. */
function nearestTownName(w: number, owner: Int16Array, id: number, cell: number, towns: CapitalCity[], taken: Set<string>): string | undefined {
  const x = cell % w + 0.5, y = Math.floor(cell / w) + 0.5;
  let best: string | undefined, bd = NAME_RADIUS ** 2;
  for (const t of towns) {
    if (t.cell >= 0 && owner[t.cell] >= 0 && owner[t.cell] !== id) continue; // never borrow a neighbour's town
    const d = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d < bd && !taken.has(t.name)) { bd = d; best = t.name; }
  }
  return best;
}

/** Every country with land gets major cities besides its capital: its real ranked cities that lie on its land
 * (up to MAJOR_CITY_COUNT), otherwise one placeholder city on a distant inland cell. */
export function placeImportantCities(w: number, h: number, owner: Int16Array, names: string[], capitals: (CapitalCity | undefined)[], projection?: MapBounds | Projector, lookup?: (name: string) => Candidates, towns?: CapitalLocation[]): CapitalCity[][] {
  const cells = ownedCells(owner, names.length);
  const project = projection ? toProjector(w, h, projection) : undefined;
  const real = townsByOwner(w, h, owner, project, towns);
  return names.map((name, id) => {
    const country = cells[id];
    if (!country.length) return [];
    const cap = capitals[id]?.cell ?? country[0];
    const legacy = SECOND_CITY_NAMES[name] && SECOND_CITY_COORDS[SECOND_CITY_NAMES[name]]
      ? { name: SECOND_CITY_NAMES[name], lon: SECOND_CITY_COORDS[SECOND_CITY_NAMES[name]][0], lat: SECOND_CITY_COORDS[SECOND_CITY_NAMES[name]][1] } : undefined;
    // Curated ranked cities snap tightly (backups exist); the single hand-made fallback may snap further.
    const candidates: [CapitalLocation, number][] = [...(lookup ? asList(lookup(name)) : []).map((c): [CapitalLocation, number] => [c, 4]), ...(legacy ? [[legacy, 6] as [CapitalLocation, number]] : [])];
    const chosen: CapitalCity[] = [];
    const far = (cell: number) => [cap, ...chosen.map((c) => c.cell)].every((o) =>
      Math.max(Math.abs(o % w - cell % w), Math.abs(Math.floor(o / w) - Math.floor(cell / w))) >= CITY_GAP);
    if (project) for (const [city, radius] of candidates) {
      if (chosen.length >= MAJOR_CITY_COUNT) break;
      if (city.name === capitals[id]?.name || chosen.some((c) => c.name === city.name)) continue;
      const [x, y] = project(city.lon, city.lat);
      const cell = snap(w, h, owner, id, x, y, radius, cap);
      if (cell >= 0 && far(cell)) chosen.push(at(w, cell, city.name));
    }
    // Backup: the realm's own real towns, largest first.
    for (const town of real.by.get(id) ?? []) {
      if (chosen.length >= MAJOR_CITY_COUNT) break;
      if (town.cell === cap || town.name === capitals[id]?.name || chosen.some((c) => c.name === town.name)) continue;
      if (far(town.cell)) chosen.push(town);
    }
    // Tiny realms: a real town closer than the usual gap still beats a placeholder.
    if (!chosen.length) chosen.push(...(real.by.get(id) ?? []).filter((t) => t.cell !== cap && t.name !== capitals[id]?.name).slice(0, 1));
    if (chosen.length || country.length < 2) return chosen;
    const cell = distantCell(w, country, cap);
    const label = !project && SECOND_CITY_NAMES[name] ? SECOND_CITY_NAMES[name]
      : nearestTownName(w, owner, id, cell, real.all, new Set([capitals[id]?.name ?? ""])) ?? `${name} city`;
    return [at(w, cell, label)];
  });
}

/** Every country with land gets one capital: the first candidate that lies on its land, otherwise a central placeholder. */
export function placeCapitals(w: number, h: number, projection: MapBounds | Projector, owner: Int16Array, names: string[], source: string, lookup: (name: string) => Candidates = (n) => capitalLocation(n, source), towns?: CapitalLocation[]): (CapitalCity | undefined)[] {
  const project = toProjector(w, h, projection);
  const cells = ownedCells(owner, names.length);
  const real = townsByOwner(w, h, owner, project, towns);
  return names.map((name, id) => {
    const country = cells[id];
    if (!country.length) return undefined;
    for (const location of asList(lookup(name))) {
      const [x, y] = project(location.lon, location.lat);
      const cell = snap(w, h, owner, id, x, y, 12);
      if (cell >= 0) return { cell, name: location.name, x, y };
    }
    // Off-map or unknown capital: the largest real town on the realm's land, else a named central cell.
    const town = real.by.get(id)?.[0];
    if (town) return town;
    const cell = centralCell(w, country);
    return at(w, cell, nearestTownName(w, owner, id, cell, real.all, new Set()) ?? `${name} capital`);
  });
}
