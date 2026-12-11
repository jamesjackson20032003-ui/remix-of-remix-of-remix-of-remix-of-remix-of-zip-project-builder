// Historical ownership is deliberately an editable table over modern vector borders.
// Interwar borders come from a historical 1938 boundary dataset, simplified to fit
// the map resolution (~10px per degree): Poland's pre-invasion outline and East Prussia.
export type Faction = "Axis" | "Allies" | "Soviets" | "Neutral";
export interface Country1939 {
  name: string;
  faction: Faction;
  color: string;
  sources: string[];
}

export const EUROPE_BOUNDS = { west: -12, east: 42, south: 30, north: 66 };
export const OWNERSHIP_CUTOFFS = { polandGermanStrip: 16, memelWest: 22, memelSouth: 55.2 };

export const COUNTRIES_1939: Country1939[] = [
  { name: "Germany", faction: "Axis", color: "#686d70", sources: ["Germany", "Austria", "Czechia"] },
  { name: "Italy", faction: "Axis", color: "#3f8a55", sources: ["Italy", "Albania", "Libya", "Vatican", "San Marino"] },
  { name: "Hungary", faction: "Axis", color: "#8b6b42", sources: ["Hungary"] },
  { name: "Romania", faction: "Axis", color: "#d1a83c", sources: ["Romania", "Moldova"] },
  { name: "Bulgaria", faction: "Axis", color: "#66905a", sources: ["Bulgaria"] },
  { name: "Slovakia", faction: "Axis", color: "#8e8172", sources: ["Slovakia"] },
  { name: "UK", faction: "Allies", color: "#b84040", sources: ["United Kingdom", "Egypt", "Palestine", "Israel", "Jordan", "Cyprus", "N. Cyprus", "Malta", "Kuwait"] },
  { name: "France", faction: "Allies", color: "#3e69a4", sources: ["France", "Morocco", "Algeria", "Tunisia", "Syria", "Lebanon", "Monaco", "Andorra"] },
  { name: "Poland", faction: "Allies", color: "#d8d4c9", sources: ["Poland"] },
  { name: "Yugoslavia", faction: "Allies", color: "#587f9b", sources: ["Serbia", "Croatia", "Bosnia and Herz.", "Slovenia", "Montenegro", "Macedonia", "Kosovo"] },
  { name: "Greece", faction: "Allies", color: "#6e8eb1", sources: ["Greece"] },
  { name: "Belgium", faction: "Allies", color: "#c8a43e", sources: ["Belgium"] },
  { name: "Netherlands", faction: "Allies", color: "#d47a37", sources: ["Netherlands"] },
  { name: "USSR", faction: "Soviets", color: "#a63d3d", sources: ["Russia", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Turkmenistan", "Uzbekistan"] },
  { name: "Baltics", faction: "Neutral", color: "#879a64", sources: ["Estonia", "Latvia", "Lithuania"] },
  { name: "Ireland", faction: "Neutral", color: "#568266", sources: ["Ireland"] },
  { name: "Spain", faction: "Neutral", color: "#c59a45", sources: ["Spain", "W. Sahara"] },
  { name: "Portugal", faction: "Neutral", color: "#55785c", sources: ["Portugal"] },
  { name: "Switzerland", faction: "Neutral", color: "#c45c50", sources: ["Switzerland"] },
  { name: "Sweden", faction: "Neutral", color: "#d2b94b", sources: ["Sweden"] },
  { name: "Norway", faction: "Neutral", color: "#a54a45", sources: ["Norway"] },
  { name: "Finland", faction: "Neutral", color: "#c5ced0", sources: ["Finland", "Åland"] },
  { name: "Turkey", faction: "Neutral", color: "#a65444", sources: ["Turkey"] },
  { name: "Denmark", faction: "Neutral", color: "#b84c4c", sources: ["Denmark", "Iceland", "Faeroe Is."] },
  { name: "Iraq", faction: "Neutral", color: "#8e7651", sources: ["Iraq"] },
  { name: "Saudi Arabia", faction: "Neutral", color: "#66845a", sources: ["Saudi Arabia"] },
  { name: "Iran", faction: "Neutral", color: "#7f8d62", sources: ["Iran"] },
  { name: "Liechtenstein", faction: "Neutral", color: "#6c78a0", sources: ["Liechtenstein"] },
  { name: "Luxembourg", faction: "Neutral", color: "#65a3b5", sources: ["Luxembourg"] },
];

// Interwar Second Polish Republic (Riga border, 1921 — unchanged until Sept 1939):
// Kresy in the east, the Corridor and Poznań in the west, Wilno taken from modern
// Lithuania, Galicia reaching the Zbruch in modern Ukraine. Danzig stays outside (Free City).
export const POLAND_1939: [number, number][] = [
  [22.25, 49.19], [21.59, 49.50], [21.10, 49.48], [20.90, 49.34], [20.70, 49.46],
  [20.40, 49.46], [20.15, 49.37], [20.04, 49.23], [19.78, 49.24], [19.76, 49.45],
  [19.61, 49.44], [19.49, 49.63], [18.99, 49.44], [18.80, 49.71], [18.54, 49.85],
  [18.55, 49.96], [18.27, 50.01], [18.82, 50.40], [18.55, 50.99], [17.83, 51.14],
  [17.56, 51.52], [16.58, 51.76], [16.11, 52.00], [15.84, 52.40], [15.96, 52.81],
  [17.29, 53.39], [17.49, 53.65], [17.18, 54.01], [17.43, 54.07], [17.65, 54.03],
  [17.61, 54.22], [17.98, 54.48], [18.06, 54.83], [18.36, 54.82], [18.56, 54.54],
  [18.56, 54.46], [18.23, 54.20], [18.83, 54.13], [18.89, 53.93], [18.77, 53.63],
  [19.12, 53.60], [19.29, 53.49], [19.81, 53.58], [20.14, 53.27], [20.47, 53.25],
  [22.21, 53.59], [22.78, 53.89], [22.51, 54.20], [22.70, 54.41], [22.99, 54.42],
  [23.31, 54.31], [23.57, 53.90], [23.88, 53.92], [24.00, 54.03], [24.23, 54.07],
  [24.64, 54.31], [24.79, 54.50], [24.73, 54.58], [24.95, 54.81], [24.86, 54.86],
  [25.03, 55.02], [25.73, 55.09], [26.34, 55.58], [26.41, 55.77], [26.70, 55.92],
  [27.49, 55.79], [27.92, 55.81], [28.31, 55.54], [28.30, 55.21], [28.18, 55.00],
  [27.45, 54.57], [27.49, 54.35], [26.94, 53.80], [26.81, 53.06], [27.17, 52.57],
  [27.61, 52.58], [27.54, 52.26], [27.59, 52.00], [27.52, 51.95], [27.56, 51.81],
  [27.43, 51.20], [27.21, 50.61], [26.31, 50.20], [26.20, 49.02], [26.37, 48.54],
  [26.05, 48.65], [25.92, 48.59], [25.81, 48.66], [25.59, 48.62], [25.53, 48.39],
  [25.23, 48.30], [25.06, 48.15], [24.96, 47.80], [24.04, 47.95], [24.57, 48.00],
  [24.36, 48.35], [23.78, 48.51], [23.64, 48.48], [23.64, 48.61], [23.33, 48.79],
  [22.76, 49.01], [22.53, 49.01],
];

// East Prussia: German exclave in 1939 (modern Kaliningrad + northern Poland).
// Checked before POLAND_1939 so it wins where the coarse rings overlap.
export const EAST_PRUSSIA_1939: [number, number][] = [
  [22.33, 55.05], [22.55, 55.06], [22.79, 54.90], [22.82, 54.79], [22.66, 54.57],
  [22.70, 54.41], [22.51, 54.20], [22.78, 53.89], [22.21, 53.59], [20.33, 53.24],
  [20.14, 53.27], [19.81, 53.58], [19.29, 53.49], [19.12, 53.60], [18.77, 53.63],
  [18.89, 53.93], [19.23, 54.22], [20.33, 54.56], [20.01, 54.55], [19.94, 54.61],
  [19.83, 54.53], [19.94, 54.85], [21.14, 54.85], [21.19, 54.96], [21.11, 55.09],
  [21.22, 55.11], [21.16, 55.22], [21.38, 55.28], [21.44, 55.19], [22.03, 55.03],
];

// Bounding boxes let the per-pixel ownership pass skip the ring test for almost every pixel.
const polyBoxes = new WeakMap<[number, number][], [number, number, number, number]>();
function pointInPolygon(lon: number, lat: number, poly: [number, number][]): boolean {
  let box = polyBoxes.get(poly);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of poly) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    polyBoxes.set(poly, box);
  }
  if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const ownerIndexCache = new Map<string, number>();
export function countryOwner1939(source: string, lon: number, lat: number): number {
  // Called once per map pixel: memoise the name lookups (the table is static).
  const idx = (name: string) => {
    let v = ownerIndexCache.get(name);
    if (v === undefined) { v = COUNTRIES_1939.findIndex((c) => c.name === name); ownerIndexCache.set(name, v); }
    return v;
  };
  // Historical interwar borders take precedence over modern vector sources.
  if (pointInPolygon(lon, lat, EAST_PRUSSIA_1939)) return idx("Germany");
  if (pointInPolygon(lon, lat, POLAND_1939)) return idx("Poland");
  // Memelland, annexed by Germany in March 1939 (approximation).
  if (source === "Lithuania" && lat >= OWNERSHIP_CUTOFFS.memelSouth && lon <= OWNERSHIP_CUTOFFS.memelWest) return idx("Germany");
  // Modern-Poland pixels west of the 1939 border are German (Pomerania, Silesia).
  if (source === "Poland" && lon < OWNERSHIP_CUTOFFS.polandGermanStrip) return idx("Germany");
  // Remaining modern Ukraine/Belarus is Soviet; the Polish west is inside the polygon.
  if (source === "Ukraine" || source === "Belarus") return idx("USSR");
  const key = `\u0000${source}`;
  let v = ownerIndexCache.get(key);
  if (v === undefined) { v = idx(COUNTRIES_1939.find((c) => c.sources.includes(source))?.name ?? ""); ownerIndexCache.set(key, v); }
  return v;
}
