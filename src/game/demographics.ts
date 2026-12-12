// Pure population and casualty accounting. Army units are thousands; civilian units are millions.
import { capOf, isAtWar, isFriendly, type GameState } from "./state";
import type { Terrain } from "./terrain";
import { POPULATION_SERIES, POPULATION_YEARS } from "./demographics.data";
import { distanceScale } from "./mapSize";
import { POPULATION_2026 } from "./population2026.data";
import { STATE_POPULATION_2025 } from "./administrativePopulation.data";
import { BIOME_NAMES, BIOME_CAPACITY, biomeAt, biomeGrid, extremeBiome } from './biomes';
import { fallbackTowns } from './fallbackCities';
import { projectLocation } from './projection';
import { territoryPopulationWeights } from './populationGeography';
export { BIOME_NAMES, BIOME_CAPACITY, biomeAt } from './biomes';
export interface Demography {
  biome: Uint8Array;
  people: Float64Array;
  baseline: Float64Array;
  revision: number;
  roads?: Float32Array;
  urban?: Float32Array;
  movements?: { from: number; to: number; amount: number; tick: number }[];
  devastation?: Map<number, { start: number; until: number; origin: number; attacker: GameState["empires"][number] }>;
  impactRevision?: number;
}
const aliases: Record<string, string> = {
  "Bosnia": "Bosnia and Herzegovina", "Bosnia and Herz.": "Bosnia and Herzegovina", "Dominican Rep.": "Dominican Republic",
  "Côte d’Ivoire": "Cote d’Ivoire", "Côte d'Ivoire": "Cote d’Ivoire", "Cabo Verde": "Cape Verde",
  "Dem. Rep. Congo": "Democratic Republic of Congo", "Central African Rep.": "Central African Republic", "S. Sudan": "South Sudan",
  "eSwatini": "Eswatini", "Macedonia": "North Macedonia", "Eq. Guinea": "Equatorial Guinea", "São Tomé and Príncipe": "Sao Tome and Principe",
  "São Tomé and Principe": "Sao Tome and Principe", "Timor-Leste": "Timor-Leste", "Micronesia": "Micronesia (country)",
  "Marshall Is.": "Marshall Islands", "N. Mariana Is.": "Northern Mariana Islands", "U.S. Virgin Is.": "United States Virgin Islands",
  "Solomon Is.": "Solomon Islands", "St. Vin. and Gren.": "Saint Vincent and the Grenadines", "St. Kitts and Nevis": "Saint Kitts and Nevis",
  "Cook Is.": "Cook Islands", "Faeroe Is.": "Faeroe Islands", "Fr. Polynesia": "French Polynesia", "Falkland Is.": "Falkland Islands",
  "Cayman Is.": "Cayman Islands", "Turks and Caicos Is.": "Turks and Caicos Islands", "Antigua and Barb.": "Antigua and Barbuda",
  "St. Pierre and Miquelon": "Saint Pierre and Miquelon", "Wallis and Futuna Is.": "Wallis and Futuna", "St-Martin": "Saint Martin (French part)",
  "Upper Volta": "Burkina Faso", "Dahomey": "Benin", "Tanganyika": "Tanzania", "Muscat and Oman": "Oman", "Siam": "Thailand",
  "Dai Viet": "Vietnam", "Joseon": "South Korea", "Tokugawa Japan": "Japan", "Danish Realm": "Denmark",
  "German Empire": "Germany", "Free France": "France", "Belgian Congo": "Democratic Republic of Congo",
  "Republic of the Congo (Leopoldville)": "Democratic Republic of Congo", "Republic of the Congo (Brazzaville)": "Congo",
  UK: "United Kingdom", Britain: "United Kingdom", "Great Britain": "United Kingdom", USA: "United States",
  "United States of America": "United States", "Russian Federation": "Russia", "Qing Empire": "China",
  "Qing China": "China", "Ottoman Empire": "Turkey", "Persia": "Iran", "Republic of China": "China",
  "PR China": "China", "North Korea": "North Korea", "South Korea": "South Korea",
  "Czechia": "Czechia", "Czech Republic": "Czechia", "Ivory Coast": "Cote d'Ivoire",
  "DR Congo": "Democratic Republic of Congo", "Congo (Kinshasa)": "Democratic Republic of Congo",
  "Congo (Brazzaville)": "Congo", "Eswatini": "Eswatini", "Swaziland": "Eswatini",
  "Myanmar": "Myanmar", "Burma": "Myanmar", "East Timor": "Timor-Leste",
};
// Historical sovereign totals, not modern-boundary totals. Rounded census/reconstruction estimates.
// References: national censuses (US 1800/1860, USSR 1939, German 1939),
// https://en.wikipedia.org/wiki/List_of_countries_by_population_in_1939 and McEvedy & Jones, Atlas of World Population History.
const realms: Record<string, [number, number][]> = {
  "British Empire": [[1750, 40], [1790, 80], [1812, 100], [1914, 420], [1939, 531], [1960, 130]],
  "French Empire": [[1790, 35], [1914, 95], [1939, 110], [1960, 75]],
  "Spanish Empire": [[1750, 25], [1790, 30], [1812, 32], [1914, 21], [1939, 26], [1961, 31]],
  "Portuguese Empire": [[1750, 10], [1790, 12], [1914, 20], [1939, 25], [1960, 28]],
  "Dutch Empire": [[1812, 10], [1914, 55], [1949, 85]], "Belgian Empire": [[1914, 18], [1939, 22], [1960, 24]],
  "Italian Empire": [[1914, 39]], "Italian East Africa": [[1939, 12]],
  "West Germany": [[1949, 50], [1960, 55.4], [1961, 56]], "East Germany": [[1949, 18.8], [1960, 17.2], [1961, 17.1]],
  "North Vietnam": [[1968, 20]], "South Vietnam": [[1968, 17.4]],
  "England": [[1259, 3.5], [1805, 9], [2026, 58.6]], "Scotland": [[1259, 0.5], [1805, 1.7], [2026, 5.55]],
  "Wales": [[1259, 0.3], [1805, 0.6], [2026, 3.2]], "Northern Ireland": [[2026, 1.93]],
  "Wei": [[220, 4.4]], "Shu Han": [[220, 0.94]], "Eastern Wu": [[220, 2.3]],
  "Byzantine Empire": [[750, 7], [800, 8], [1259, 3]], "Frankish Kingdom": [[750, 10]], "Frankish Empire": [[800, 15]],
  "Abbasid Caliphate": [[800, 30]], "Song China": [[1259, 100]], "Holy Roman Empire": [[1259, 15]],
  "Prussia": [[1805, 10]], "Bavaria": [[1805, 3.2]], "Saxony": [[1805, 1.3]], "Hanover": [[1805, 0.9]],
  "Habsburg Monarchy": [[1790, 23]], "Polish-Lithuanian Commonwealth": [[1790, 9]],
  "Dutch Republic": [[1790, 2], [1805, 2.2]], "Denmark-Norway": [[1790, 2.1], [1805, 2.3]],
  USSR: [[1939, 170], [1950, 180], [1960, 214], [1982, 270]],
  "Soviet Union": [[1939, 170], [1950, 180], [1960, 214], [1982, 270]],
  "Russian Empire": [[1805, 40], [1812, 42], [1914, 166]],
  "Austria-Hungary": [[1914, 51]], "Habsburg Empire": [[1805, 21]], "Austrian Empire": [[1805, 21]],
  "Qing Empire": [[1750, 225], [1790, 300], [1805, 330], [1812, 350]],
  "Ottoman Empire": [[1750, 25], [1805, 26], [1914, 24]],
  "Roman Empire": [[117, 60]], "Umayyad Caliphate": [[750, 62]], "Mongol Empire": [[1259, 100]],
  "Mali Empire": [[1325, 10]], "Union": [[1861, 22]], "Confederacy": [[1861, 9]],
  "United States": [[1805, 6], [1812, 7.5], [1939, 131]],
  Germany: [[1914, 65], [1939, 79]], France: [[1805, 29], [1914, 40], [1939, 41]],
  "United Kingdom": [[1805, 16], [1914, 45], [1939, 48]], Japan: [[1939, 71]], Poland: [[1939, 35]],
  Yugoslavia: [[1939, 15.5]], Czechoslovakia: [[1914, 13], [1939, 15.3]],
};
function interpolate(points: [number, number][], year: number): number {
  const first = points[0], last = points[points.length - 1];
  if (!first || !last) return 0;
  if (year <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const b = points[i], a = points[i - 1];
    if (a && b && year <= b[0]) return a[1] + (b[1] - a[1]) * (year - a[0]) / (b[0] - a[0]);
  }
  return last[1];
}
export function historicalPopulation(name: string, year: number): number | null {
  const key = aliases[name] ?? name;
  const realm = realms[name] ?? realms[key];
  if (year >= 2020 && STATE_POPULATION_2025[name] !== undefined) return STATE_POPULATION_2025[name] ?? null;
  // Country overrides apply only to their supported era, not to modern populations.
  if (realm && (name.includes("Empire") || name.includes("Caliphate") || ["USSR", "Soviet Union", "Union", "Confederacy", "Austria-Hungary", "Yugoslavia", "Czechoslovakia", "West Germany", "East Germany", "North Vietnam", "South Vietnam", "England", "Scotland", "Wales", "Northern Ireland"].includes(name) || realm.some(([y]) => y === year))) return interpolate(realm, year);
  if (name === "Baltics") return ["Estonia", "Latvia", "Lithuania"].reduce((total, n) => total + (historicalPopulation(n, year) ?? 0), 0);
  if (year >= 2026 && POPULATION_2026[key] !== undefined) return POPULATION_2026[key] ?? null;
  const series = POPULATION_SERIES[key];
  if (!series) return null;
  return interpolate(POPULATION_YEARS.flatMap((y, i) => series[i] === undefined ? [] : [[y, series[i]] as [number, number]]), year);
}
export function initializeDemography(s: GameState) {
  const n = s.owner.length, biome = biomeGrid(s.t), people = new Float64Array(n);
  const weights = new Float64Array(s.empires.length), counts = s.empires.map(() => new Float64Array(BIOME_NAMES.length));
  const year = Number(s.sc.startDate?.split("-")[0] ?? 2026);
  // Settlement pull: capitals/cities with radial falloff, era-scaled, plus road corridors between them.
  const urban = new Float32Array(n).fill(1), road = new Float32Array(n), W = s.t.w, H = s.t.h;
  const era = year < 1800 ? 0.5 : year < 1950 ? 1 : 1.35, R = Math.max(2, 3 * distanceScale(W, H));
  const gridScale = Math.max(0.2, Math.sqrt(n / 640000));
  const spacing = Math.max(6, Math.round(36 * gridScale));
  const hash = (v: number) => (((Math.imul(v, 2654435761) ^ (v >>> 15)) >>> 0) % 10000) / 10000;
  // Irregular settlement blobs: radius wobbles with angle so no city reads as a perfect circle.
  const splat = (cell: number, peak: number, rad: number) => {
    const cx = cell % W, cy = Math.floor(cell / W), r = Math.ceil(rad * 4), p1 = hash(cell) * 6.283, p2 = hash(cell + 7) * 6.283;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const ang = Math.atan2(dy, dx), wob = rad * (1 + 0.35 * Math.sin(3 * ang + p1) + 0.2 * Math.sin(5 * ang + p2));
      const i = y * W + x, v = 1 + (peak - 1) * Math.exp(-Math.hypot(dx, dy) / Math.max(0.5, wob));
      if (v > (urban[i] ?? 1)) urban[i] = v;
    }
  };
  // Meandering roads: a broad bend plus several deterministic wiggles, soft Gaussian shoulders, skipping water and high peaks.
  const sigma = (year < 1800 ? 0.7 : year < 1950 ? 1.2 : 1.8) * Math.max(1, gridScale), reach = Math.ceil(sigma * 2.5);
  const line = (a: number, b: number) => {
    const ax = a % W, ay = Math.floor(a / W), bx = b % W, by = Math.floor(b / W), len = Math.hypot(bx - ax, by - ay);
    if (len < 1) return;
    // Never draw artificial trunk routes across oceans between a homeland and its colonies.
    for (let k = 0; k <= Math.ceil(len); k++) {
      const t = k / Math.ceil(len), c = Math.round(ay + (by - ay) * t) * W + Math.round(ax + (bx - ax) * t);
      if (s.t.terrain[c] !== 1) return;
    }
    const seed = (a * 31 + b) | 0, nx = -(by - ay) / len, ny = (bx - ax) / len;
    const bend = (hash(seed) - 0.5) * 0.45 * len, waves = [0, 1, 2].map((k) => [(hash(seed + k * 13) - 0.5) * 0.09 * len / (k + 1), 2 + k * 2 + hash(seed + k * 29) * 2, hash(seed + k * 41) * 6.283] as const);
    const steps = Math.ceil(len * 1.5);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, env = Math.sin(Math.PI * t);
      let off = bend * env;
      for (const [amp, freq, ph] of waves) off += amp * env * Math.sin(Math.PI * t * freq + ph);
      const px = ax + (bx - ax) * t + nx * off, py = ay + (by - ay) * t + ny * off;
      const rx = Math.round(px), ry = Math.round(py);
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const x = rx + dx, y = ry + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x; if (s.t.terrain[i] !== 1 || (s.t.mountain?.[i] ?? 0) >= 140) continue;
        const v = Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (2 * sigma * sigma));
        if (v > (road[i] ?? 0)) road[i] = v;
      }
    }
  };
  s.capitalCities.forEach((cap, id) => {
    if (!cap || cap.cell < 0) return;
    splat(cap.cell, 1 + 13 * era, R * era);
    for (const city of s.importantCities[id] ?? []) { if (city.cell < 0) continue; splat(city.cell, 1 + 11 * era, R * 0.7 * era); line(cap.cell, city.cell); }
  });
  // Link every capital to its two nearest foreign capitals so trunk roads cross borders like real networks.
  const caps = s.capitalCities.filter((c): c is NonNullable<typeof c> => !!c && c.cell >= 0);
  for (const c of caps) caps.map((o) => [Math.hypot(o.cell % W - c.cell % W, Math.floor(o.cell / W) - Math.floor(c.cell / W)), o.cell] as const).filter(([d]) => d > 0).sort((x, y) => x[0] - y[0]).slice(0, 2).forEach(([d, o]) => { if (d < 40 * distanceScale(W, H)) line(c.cell, o); });
  for (const town of s.towns ?? []) if (town.cell >= 0) splat(town.cell, 1 + 3 * era, R * 0.4);
  // Demographic hubs are not fortified combat cities. Each geographic tile gets its own
  // settlement, including remote colonial provinces; resolution increases footprints, not separation.
  const hubs = new Map<number, number>(), eligible = (c: number) => s.t.terrain[c] === 1 && s.owner[c] >= 0 && !s.t.bridge?.[c] && (!s.t.playable || Boolean(s.t.playable[c]));
  const tilesAcross = Math.ceil(W / spacing), tile = (c: number) => Math.floor(c / W / spacing) * tilesAcross + Math.floor(c % W / spacing);
  if (s.t.geoBounds && !s.t.geoUsa && !s.sc.custom && !s.sc.randomNames) {
    for (const town of fallbackTowns()) {
      const [x, y] = projectLocation(town.lon, town.lat, W, H, s.t.geoBounds);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const c = Math.floor(y) * W + Math.floor(x), key = tile(c);
      if (!eligible(c) || hubs.has(key)) continue;
      hubs.set(key, c); splat(c, 1 + 8 * era, R * 0.85);
    }
  }
  // Fill gaps with irregular lowland market towns, rather than inventing more named cities.
  const candidates = new Map<number, { cell: number; score: number }>();
  for (let c = 0; c < n; c++) {
    if (!eligible(c)) continue;
    const key = tile(c); if (hubs.has(key)) continue;
    const fertility = BIOME_CAPACITY[biome[c] ?? 0] ?? 1;
    if (fertility < 0.2) continue;
    const score = fertility * Math.max(0.02, 1 - (s.t.mountain?.[c] ?? 0) / 160) * (0.35 + hash(c) * 0.65);
    if (score > (candidates.get(key)?.score ?? -1)) candidates.set(key, { cell: c, score });
  }
  for (const [key, candidate] of candidates) {
    hubs.set(key, candidate.cell); splat(candidate.cell, 1 + 3.5 * era, R * 0.7);
  }
  // Bounded local mesh: inspect adjacent tiles only, not every settlement in the world.
  for (const [key, c] of hubs) {
    const tx = key % tilesAcross, ty = Math.floor(key / tilesAcross), nearby: number[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (tx + dx < 0 || tx + dx >= tilesAcross || ty + dy < 0) continue;
      const other = hubs.get((ty + dy) * tilesAcross + tx + dx);
      if (other !== undefined && other > c) nearby.push(other);
    }
    nearby.sort((a, b) => Math.hypot(a % W - c % W, Math.floor(a / W) - Math.floor(c / W)) - Math.hypot(b % W - c % W, Math.floor(b / W) - Math.floor(c / W)));
    for (const other of nearby.slice(0, 2)) line(c, other);
  }
  for (let c = 0; c < n; c++) {
    if (s.t.terrain[c] !== 1 || s.t.bridge?.[c] || (s.t.playable && !s.t.playable[c])) continue;
    const id = s.owner[c], b = biome[c] ?? 0;
    if (id < 0 || !s.empires[id]) continue;
    const relief = Math.max(0.02, 1 - ((s.t.mountain?.[c] ?? 0) / 160) ** 2);
    const x = c % W / gridScale, y = Math.floor(c / W) / gridScale;
    const rural = 1 + 0.22 * Math.sin(x / 17 + 1.7 * Math.sin(y / 31)) + 0.18 * Math.sin(y / 13 + Math.sin(x / 27));
    urban[c] *= rural;
    const weight = (BIOME_CAPACITY[b] ?? 1) * (urban[c] ?? 1) * (1 + (0.4 + 0.6 * era) * (road[c] ?? 0)) * relief;
    people[c] = weight;
    if (id >= 0 && weights[id] !== undefined) { weights[id] += weight; const bins = counts[id]; if (bins) bins[b] = (bins[b] ?? 0) + 1; }
  }
  const estimateWeights = new Float64Array(weights);
  if (!s.sc.custom && !s.sc.randomNames && year >= 1750) {
    territoryPopulationWeights(s.t, s.owner, people, year, historicalPopulation);
    weights.fill(0);
    for (let c = 0; c < n; c++) { const id = s.owner[c]; if (id >= 0 && weights[id] !== undefined) weights[id] += people[c] ?? 0; }
  }
  // Countries without a sourced figure get the same people-per-weight as their sourced neighbours;
  // fully fictional maps spread the era's world population over their land.
  let knownPop = 0, knownWeight = 0, allWeight = 0;
  for (const e of s.empires) {
    if (e.cells <= 0) continue;
    allWeight += estimateWeights[e.id] ?? 0;
    const known = s.sc.custom || s.sc.randomNames ? null : historicalPopulation(e.flagIdentity ?? e.name, year);
    if (known !== null) { knownPop += known; knownWeight += estimateWeights[e.id] ?? 0; }
  }
  const estimateRate = knownWeight > 0 ? knownPop / knownWeight : allWeight > 0 ? worldPopulation(year) * Math.min(1, s.t.landCount / n / 0.29) / allWeight : 0;
  for (const e of s.empires) {
    const historic = s.sc.custom || s.sc.randomNames ? null : historicalPopulation(e.flagIdentity ?? e.name, year);
    e.population = e.cells > 0 ? historic ?? (estimateWeights[e.id] ?? 0) * estimateRate : 0;
    e.populationSource = historic === null ? "Biome-based estimate" : STATE_POPULATION_2025[e.name] !== undefined ? "2025 census estimate" : year >= 2026 ? "2026 population estimate" : `${year} historical estimate`;
    e.militaryCasualties = 0; e.killsInflicted = 0; e.civilianLosses = 0;
    const bins = counts[e.id];
    e.homeBiome = bins ? bins.reduce((best, v, i) => v > (bins[best] ?? 0) ? i : best, 0) : 0;
    const capital = s.capital[e.id];
    if (capital >= 0 && s.owner[capital] === e.id) e.homeBiome = biome[capital] ?? e.homeBiome;
    if (s.sc.map.source || s.sc.custom || s.sc.randomNames) e.populationCap = true;
  }
  // Populations stay real; armies keep their established scale through one shared divisor.
  const world = s.empires.reduce((total, e) => total+(e.population ?? 0),0);
  const popScale = Math.max(1, world / MILITARY_POPULATION_BASE);
  for (const e of s.empires) {
    e.popScale = popScale;
    if (e.populationCap) e.troops = Math.min(e.troops, capOf(e), 25 + (e.population ?? 0) / popScale * 20);
  }
  for (let c = 0; c < n; c++) {
    const id = s.owner[c], e = s.empires[id];
    people[c] *= e ? (e.population ?? 0) / Math.max(0.000001, weights[id] ?? 0) : 0;
  }
  s.demography = { biome, people, baseline: new Float64Array(people), revision: 0, roads: road, urban, movements: [] };
}

/** Builds a per-cell troop concentration field (in millions) from divisions, garrisons, guards and leader legions. */
export function buildTroopField(s: GameState, out?: Float32Array): Float32Array {
  const n = s.owner.length;
  const field = out && out.length === n ? out : new Float32Array(n);
  field.fill(0);
  const w = s.t.w, h = s.t.h;
  const splat = (cell: number, troopsK: number) => {
    if (cell < 0 || cell >= n || troopsK <= 0) return;
    const millions = troopsK / 1000;
    const cx = cell % w, cy = (cell / w) | 0;
    const r = 2;
    for (let dy = -r; dy <= r; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        if (nx < 0 || nx >= w) continue;
        const dist2 = dx * dx + dy * dy;
        if (dist2 > r * r + 1) continue;
        const nc = ny * w + nx;
        if (s.t.terrain[nc] !== 1) continue;
        const weight = dist2 === 0 ? 0.42 : dist2 === 1 ? 0.12 : 0.04;
        field[nc] = (field[nc] ?? 0) + millions * weight;
      }
    }
  };
  if (s.tokens) {
    for (const div of s.tokens.divisions) if (!div.ferry && div.strength > 0) splat(div.cell, div.strength);
    for (const g of s.tokens.garrisons) if (g.strength > 0) splat(g.cell, g.strength);
    if (s.tokens.guards) for (const g of s.tokens.guards) if (g.strength > 0) splat(g.cell, g.strength);
  }
  if (s.leaders) {
    for (const r of s.leaders.rulers) if (r && r.cell >= 0 && r.legion.strength > 0) splat(r.cell, r.legion.strength);
    for (const m of s.leaders.marshals) if (m.cell >= 0 && m.legion.strength > 0) splat(m.cell, m.legion.strength);
  }
  return field;
}
export function transferPopulation(s: GameState, c: number, from: number, to: number) {
  const amount = s.demography?.people[c] ?? 0;
  const a = s.empires[from], b = s.empires[to];
  if (a) a.population = Math.max(0, (a.population ?? 0) - amount);
  if (b) b.population = (b.population ?? 0) + amount;
}
export function recordMilitaryLoss(s: GameState, victim: number, loss: number, killer = -1) {
  if (!Number.isFinite(loss) || loss <= 0) return;
  const e = s.empires[victim];
  if (!e) return;
  e.militaryCasualties = (e.militaryCasualties ?? 0) + loss;
  const foe = s.empires[killer];
  if (foe && killer !== victim) foe.killsInflicted = (foe.killsInflicted ?? 0) + loss;
}
export function civilianDeaths(s: GameState, c: number, fraction: number): number {
  const d = s.demography;
  if (!d || !Number.isFinite(fraction)) return 0;
  const loss = (d.people[c] ?? 0) * Math.min(1, Math.max(0, fraction));
  if (loss <= 0) return 0;
  d.people[c] = Math.max(0, (d.people[c] ?? 0) - loss); d.revision++;
  const e = s.empires[s.owner[c]];
  if (e) { e.population = Math.max(0, (e.population ?? 0) - loss); e.civilianLosses = (e.civilianLosses ?? 0) + loss; }
  return loss;
}
/** Land-only movement: political borders are accounting boundaries, never physical barriers. */
function civilianLand(s: GameState, c: number) {
  return c >= 0 && c < s.owner.length && s.t.terrain[c] === 1 && !s.t.bridge?.[c] && (!s.t.playable || Boolean(s.t.playable[c]));
}
const NEIGHBOUR_SCRATCH = new Int32Array(8);
function neighbours(s: GameState, c: number) {
  const w = s.t.w, x = c % w, y = Math.floor(c / w);
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= s.t.h) continue;
    const nb = c + dx + dy * w;
    if (!civilianLand(s, nb)) continue;
    // No diagonal jumps across a water channel or blocked corner.
    if (dx && dy && (!civilianLand(s, c + dx) || !civilianLand(s, c + dy * w))) continue;
    NEIGHBOUR_SCRATCH[count++] = nb;
  }
  return count;
}
export function moveCivilians(s: GameState, from: number, to: number, amount: number) {
  const d = s.demography;
  if (!d || amount <= 0 || !civilianLand(s, to)) return;
  amount = Math.min(amount, d.people[from] ?? 0);
  d.people[from] = Math.max(0, (d.people[from] ?? 0) - amount);
  d.people[to] = (d.people[to] ?? 0) + amount;
  if (s.owner[from] !== s.owner[to]) {
    const a = s.empires[s.owner[from]], b = s.empires[s.owner[to]];
    if (a) a.population = Math.max(0, (a.population ?? 0) - amount);
    if (b) b.population = (b.population ?? 0) + amount;
  }
  const motions = d.movements ?? (d.movements = []);
  motions.push({ from, to, amount, tick: s.tick });
  // Trim in batches: a splice per refugee hop was the top cost of a wartime day.
  if (motions.length > 640) motions.splice(0, motions.length - 320);
}
/** Local road-biased flight, one connected land cell at a time, including foreign sanctuary. */
export function displacePopulation(s: GameState, center: number, radius: number, share: number, threatOwner = -1, sources?: ReadonlySet<number>, origin = center): number {
  const d = s.demography;
  if (!d || !Number.isFinite(share) || share <= 0 || center < 0 || center >= s.owner.length) return 0;
  const w = s.t.w, h = s.t.h, cx = center % w, cy = Math.floor(center / w), r = Math.max(0, Math.round(radius));
  const ox = origin % w, oy = Math.floor(origin / w);
  const transfers: { from: number; to: number; amount: number }[] = [];
  for (let y = Math.max(0, cy-r); y <= Math.min(h-1, cy+r); y++) for (let x = Math.max(0, cx-r); x <= Math.min(w-1, cx+r); x++) {
    const c = y*w+x, pop = d.people[c] ?? 0;
    if (pop <= 0) continue;
    const dist = Math.hypot(x-ox,y-oy);
    if (!civilianLand(s,c) || (r > 0 && Math.hypot(x-cx,y-cy) > r) || pop <= 0 || (sources && !sources.has(s.owner[c])) || (threatOwner >= 0 && s.owner[c] === threatOwner)) continue;
    let target = -1, best = -Infinity;
    const cap = s.capital[s.owner[c]] ?? -1, cpx = cap % w, cpy = Math.floor(cap / w);
    const capDist = cap >= 0 && s.owner[cap] === s.owner[c] ? Math.hypot(x-cpx,y-cpy) : -1;
    const neighbourCount = neighbours(s, c);
    for (let j = 0; j < neighbourCount; j++) {
      const nb = NEIGHBOUR_SCRATCH[j];
      if (nb === undefined) continue;
      const owner = s.owner[nb];
      if ((threatOwner >= 0 && owner === threatOwner) || (owner >= 0 && isAtWar(s, owner, s.owner[c]) && owner !== s.owner[c])) continue;
      if (sources && owner !== s.owner[c] && !isFriendly(s, s.owner[c], owner)) continue;
      // Refugees flee away from the threat and inward toward their own capital.
      const inward = capDist > 1 && owner === s.owner[c] ? capDist - Math.hypot(nb%w-cpx,Math.floor(nb/w)-cpy) : 0;
      const away = Math.hypot(nb%w-ox,Math.floor(nb/w)-oy)-dist;
      if (away <= 0 && (away < -0.5 || inward <= 0)) continue;
      const score = away*4 + inward*5 + (d.roads?.[nb] ?? 0)*2 + Math.log1p(d.urban?.[nb] ?? 1)*0.4 - (s.t.mountain?.[nb] ?? 0)/80;
      if (score > best) { best = score; target = nb; }
    }
    if (target >= 0) transfers.push({from:c,to:target,amount:pop*Math.min(0.6,share*(r ? 1-dist/(r+1)*0.5 : 1))});
  }
  let moved = 0;
  for (const tr of transfers) { moveCivilians(s,tr.from,tr.to,tr.amount); moved += tr.amount; }
  if (moved > 0) d.revision++;
  return moved;
}
/** Bounded scans run every two ticks; threats push outwards, cities and winding roads attract. */
/** World population (millions) that the original army scale was balanced for; real totals divide down to it for troops only. */
export const MILITARY_POPULATION_BASE = 50;
const WORLD_SERIES: [number, number][] = [[-1000, 50], [0, 190], [1000, 270], [1500, 450], [1800, 980], [1900, 1650], [1950, 2500], [2000, 6100], [2026, 8200]];
export const worldPopulation = (year: number) => interpolate(WORLD_SERIES, year);
/** Persistent damage is geographic, survives conquest, and never restores baseline residents. */
export function devastationAt(s: GameState, c: number): number {
  const scar = s.demography?.devastation?.get(c);
  return scar ? Math.max(0, Math.min(1, (scar.until - s.tick) / Math.max(1, scar.until - scar.start))) : 0;
}
/** Per-2-tick growth rate per biome, from 0 (ice, rock) to highest (fertile grassland/forest). */
export const BIOME_GROWTH = BIOME_CAPACITY.map(v => v < 0.01 ? 0 : 0.00012*v/1.5);
export function tickPopulationFlow(s: GameState) {
  const d = s.demography;
  if (!d || s.phase !== "play") return;
  const n = s.owner.length;
  d.movements = (d.movements ?? []).filter(m => s.tick-m.tick <= 20);
  let recovering = false;
  const scars = d.devastation;
  if (scars?.size) {
    // Rotate a bounded batch through insertion order; serialized Map order preserves determinism.
    // Do not walk every scar just to choose eighty of them in a devastated world.
    const limit = Math.min(80, scars.size), sources = new Set<number>();
    let visited = 0;
    for (const [c, scar] of scars) {
      if (visited++ >= limit) break;
      scars.delete(c);
      if (scar.until <= s.tick) { scars.delete(c); recovering = true; continue; }
      scars.set(c, scar);
      recovering = true;
      sources.clear(); sources.add(s.owner[c]);
      if (devastationAt(s, c) > 0.3) displacePopulation(s, c, 0, 0.12, scar.attacker.id, sources, scar.origin);
    }
  }
  if (s.flow.ready && s.flow.count > 0 && s.wars.size > 0) {
    const stride = Math.max(1,Math.ceil(s.flow.count/80)), start = Math.floor(s.tick/2)%stride;
    for (let k=start;k<s.flow.count;k+=stride) {
      const c = s.flow.border[k];
      if (c === undefined || s.owner[c] < 0) continue;
      const count = neighbours(s, c);
      let foe: number | undefined;
      for (let j = 0; j < count; j++) {
        const nb = NEIGHBOUR_SCRATCH[j];
        if (nb !== undefined && s.owner[nb]>=0 && s.owner[nb]!==s.owner[c] && isAtWar(s,s.owner[c],s.owner[nb])) { foe = nb; break; }
      }
      if (foe !== undefined) displacePopulation(s,foe,2,0.025,s.owner[foe]);
    }
  }
  if (s.tokens && s.wars.size > 0) {
    for (let j = 0; j < Math.min(80, s.tokens.divisions.length); j++) {
      const div = s.tokens.divisions[j];
      if (div?.fighting && !div.ferry && div.cell>=0) displacePopulation(s,div.cell,2,0.035);
    }
  }
  const stride = Math.max(1,Math.ceil(n/240)), offset = (s.tick*13)%stride;
  let changed = recovering;
  const capacity = (c: number) => (BIOME_CAPACITY[d.biome[c] ?? 0] ?? 1)*(d.urban?.[c] ?? 1)*(1+3*(d.roads?.[c] ?? 0))*Math.max(0.02,1-((s.t.mountain?.[c] ?? 0)/160)**2)*(1-devastationAt(s,c))**3;
  // Biome-driven natural growth; devastated cells regrow slowly over months.
  for (let c=offset;c<n;c+=stride) {
    if (!civilianLand(s,c) || (d.people[c] ?? 0)<=0) continue;
    const g = (d.people[c] ?? 0)*(BIOME_GROWTH[d.biome[c] ?? 0] ?? 0)*stride*(1-devastationAt(s,c))**3;
    if (g > 0) {
      d.people[c] = (d.people[c] ?? 0)+g;
      const e = s.empires[s.owner[c]]; if (e) e.population = (e.population ?? 0)+g;
      changed = true;
    }
    const count = neighbours(s,c);
    const nb = count > 0 ? NEIGHBOUR_SCRATCH[(Math.imul(c+1,31)+s.tick)%count] : undefined;
    if (nb === undefined) continue;
    if (s.owner[nb]>=0 && s.owner[c]>=0 && isAtWar(s,s.owner[c],s.owner[nb])) continue;
    const pop = d.people[c] ?? 0, other = d.people[nb] ?? 0, ca=capacity(c), cb=capacity(nb);
    if (ca+cb<=0) continue;
    let delta = (pop-(pop+other)*ca/(ca+cb))*0.025;
    const destination = delta>0 ? nb : c;
    delta *= (1-devastationAt(s,destination))**3;
    if (Math.abs(delta)>1e-9) { if (delta>0) moveCivilians(s,c,nb,delta); else moveCivilians(s,nb,c,-delta); changed=true; }
  }
  if (changed) d.revision++;
}
export function biomeCombat(s: GameState, attacker: number, defender: number, c: number) {
  const local = s.demography?.biome[c], a = s.empires[attacker], b = s.empires[defender];
  if (local === undefined || a?.homeBiome === undefined || defender < 0) return { attack: 1, defense: 1, attrition: 1, defenderLoss: 1 };
  const unfamiliar = a.homeBiome !== local;
  const extreme = unfamiliar && extremeBiome(local);
  const home = b?.homeBiome === local;
  return { attack: unfamiliar ? extreme ? 0.7 : 0.85 : 1.1, defense: home ? 1.2 : 1, attrition: unfamiliar ? extreme ? 1.4 : 1.25 : 1, defenderLoss: home ? 0.85 : 1 };
}
export const formatTroops = (n: number) => `${Math.max(0, n).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
/** Takes millions of people; steps through plain numbers, k, M and B with about three significant digits. */
export function formatPopulation(n: number): string {
  const people = Math.round(Math.max(0, Number.isFinite(n) ? n : 0) * 1e6);
  if (people < 1000) return String(people);
  const [unit, suffix] = people < 999500 ? [1e3, "k"] : people < 999500000 ? [1e6, "M"] : [1e9, "B"];
  const v = people / unit;
  return `${Number(v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0))}${suffix}`;
}