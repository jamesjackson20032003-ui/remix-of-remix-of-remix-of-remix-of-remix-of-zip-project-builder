// World randomizer: fills a country-less studio canvas with procedurally grown countries.
// Pure and deterministic — the same base map, preset and seed always give the same world.
// Borders come from a terrain-weighted growth race, so they bend with noise and settle on rivers and ridges.
// It can also invent the geography first (mountain chains, rivers running to the sea) and then
// dresses the world: frontier forts, missile sites, rulers, marshals and flags.
import { fbm } from "./borderNoise";
import { flagLibrary } from "./flags";
import { NEUTRAL, SEA_CELL, type CustomCountry, type CustomFort, type CustomMapData, type CustomRiver, type CustomSite } from "./customMap";
import { PATTERNS, type FlagDesign } from "./flagDesign";
import type { CountryLeaders, LeaderTrait } from "./leaderTraits";
import type { CustomAlliance, CustomRelation } from "./customDiplomacy";

export type RandomPresetId = "powers" | "balkan" | "coldwar" | "feudal" | "wild";
export interface RandomPreset { id: RandomPresetId; label: string; blurb: string; count: [number, number]; majors: number; years: [number, number]; title: string }

export const RANDOM_PRESETS: RandomPreset[] = [
  { id: "powers", label: "Great Powers", blurb: "Three empires ringed by small buffer states", count: [9, 13], majors: 3, years: [1880, 1935], title: "Concert" },
  { id: "balkan", label: "Powder Keg", blurb: "Many small rival states, wars already burning", count: [18, 25], majors: 0, years: [1900, 1925], title: "Powder Keg" },
  { id: "coldwar", label: "Cold War", blurb: "Two superpowers and their alliance blocs", count: [10, 14], majors: 2, years: [1948, 1985], title: "Standoff" },
  { id: "feudal", label: "Feudal Fractures", blurb: "Dozens of duchies, counties and free cities", count: [30, 40], majors: 0, years: [1100, 1450], title: "Fractures" },
  { id: "wild", label: "Wild Sandbox", blurb: "Anything goes: random sizes and rivalries", count: [5, 30], majors: 0, years: [1500, 2000], title: "Upheaval" },
];

export interface RandomWorld { map: CustomMapData; summary: string; briefing: string; wars: number; alliances: number; forts: number; silos: number; rivers: number }
export interface RandomOptions { count?: number; /** "invented" replaces the base map's rivers and mountains with new ones */ geography?: "real" | "invented"; /** "real" keeps the base map's country borders as frontiers */ borders?: "real" | "organic" }

export function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STARTS = ["Val", "Kar", "Dren", "Mor", "Tel", "Ost", "Bel", "Sar", "Vol", "Nor", "Ald", "Rav", "Lys", "Gor", "Tar", "Mer", "Zan", "Hal", "Er", "Cor", "Var", "Sil", "Bran", "Dal", "Kel", "Ur", "Am", "Ist", "Pel", "Thur", "Lom", "Vis", "Naz", "Og", "Fen"];
const MIDS = ["a", "e", "i", "o", "an", "en", "or", "ar", "ov", "in", "ad", "el", "", ""];
const ENDS = ["ia", "land", "mark", "stan", "ova", "ania", "heim", "gard", "ica", "ony", "aria", "esh", "or", "enia", "avia"];
const FEUDAL = ["Duchy of", "County of", "Free City of", "Kingdom of", "Bishopric of", "March of"];

function hex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}


const FIRST = ["Aldric", "Bruno", "Casimir", "Dmitri", "Edmund", "Felix", "Gustav", "Henrik", "Ivan", "Jozef", "Konrad", "Leopold", "Matthias", "Nikolai", "Otto", "Pavel", "Radu", "Stefan", "Tomas", "Viktor", "Anna", "Elena", "Ingrid", "Katarina", "Marta", "Sofia"];
const SURNAME = ["ov", "ski", "mann", "escu", "ic", "sen", "elli", "ard", "berg", "ez", "enko", "aud"];
const LEADER_TRAITS: LeaderTrait[] = ["blitz", "ironwall", "siege", "amphibious", "recruiter"];
const FLAG_INKS = ["#ffffff", "#141414", "#f5c542", "#b3261e", "#1f4e9c", "#1e7a46"];
const FLAG_PATTERNS = PATTERNS.filter((p) => p.colors >= 2 && p.colors <= 3);

/** Cells crossed by the map's rivers (thin lines between consecutive points). */
export function riverMask(m: Pick<CustomMapData, "w" | "h" | "rivers">): Uint8Array {
  const out = new Uint8Array(m.w * m.h);
  for (const r of m.rivers ?? []) for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1], b = r.points[i];
    if (!a || !b) continue;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))));
    for (let k = 0; k <= steps; k++) {
      const x = Math.floor(a[0] + ((b[0] - a[0]) * k) / steps), y = Math.floor(a[1] + ((b[1] - a[1]) * k) / steps);
      if (x >= 0 && y >= 0 && x < m.w && y < m.h) out[y * m.w + x] = 1;
    }
  }
  return out;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** Dijkstra spread from the seeds over a per-cell entry cost (Infinity = impassable). `from` points back toward the seed. */
function race(w: number, h: number, cost: Float32Array, seeds: number[], strength: number[] | null, dirs: 4 | 8) {
  const n = w * h, dist = new Float32Array(n).fill(Infinity), own = new Int16Array(n).fill(-1), from = new Int32Array(n).fill(-1);
  const hk: number[] = [], hv: number[] = [];
  const push = (key: number, v: number) => {
    let i = hk.length; hk.push(key); hv.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p]! <= key) break; hk[i] = hk[p]!; hv[i] = hv[p]!; i = p; }
    hk[i] = key; hv[i] = v;
  };
  const pop = () => {
    const top = hv[0]!, key = hk.pop()!, v = hv.pop()!, len = hk.length;
    if (len) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= len) break; if (c + 1 < len && hk[c + 1]! < hk[c]!) c++; if (hk[c]! >= key) break; hk[i] = hk[c]!; hv[i] = hv[c]!; i = c; }
      hk[i] = key; hv[i] = v;
    }
    return top;
  };
  seeds.forEach((c, i) => { dist[c] = 0; own[c] = strength ? i : 0; push(0, c); });
  while (hk.length) {
    const key = hk[0]!, c = pop();
    if (key > dist[c]!) continue;
    const o = own[c]!, x = c % w, y = (c / w) | 0, s = strength ? strength[o] ?? 1 : 1;
    for (let d = 0; d < dirs; d++) {
      const nx = x + DX[d]!, ny = y + DY[d]!;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx, cq = cost[q]!;
      if (!(cq < Infinity)) continue;
      const nd = Math.fround(key + (cq * (d < 4 ? 1 : 1.414)) / s);
      if (nd < dist[q]!) { dist[q] = nd; own[q] = o; from[q] = c; push(nd, q); }
    }
  }
  return { dist, own, from };
}

/** New relief and rivers: warped ridge noise makes mountain chains; rivers rise inland and wind down the cheapest valleys to the coast, joining on the way. */
function inventGeography(base: CustomMapData, land: number[], rnd: () => number): { mountains: Uint8Array; rivers: CustomRiver[] } {
  const { w, h } = base, n = w * h;
  const s = Math.max(8, Math.min(60, Math.sqrt(land.length) / 5)), a = rnd() * 900, b = rnd() * 900;
  const v = new Float32Array(n), mountains = new Uint8Array(n);
  for (const c of land) {
    const x = c % w, y = (c / w) | 0, ws = s * 0.8;
    const wx = x + (fbm(x / ws + b, y / ws + a) - 0.5) * s * 1.4, wy = y + (fbm(x / ws + a + 40, y / ws + b + 40) - 0.5) * s * 1.4;
    v[c] = (1 - Math.abs(2 * fbm(wx / s + a, wy / s + b) - 1)) ** 3 * Math.max(0.04, fbm(x / (s * 2.5) + b, y / (s * 2.5) + a) - 0.38) ** 1.5; // chains gather in a few highland belts
  }
  const sorted = Float32Array.from(land, (c) => v[c]!).sort();
  const hi = sorted[Math.floor(sorted.length * 0.94)] ?? 1, mid = sorted[Math.floor(sorted.length * 0.83)] ?? 1;
  for (const c of land) mountains[c] = v[c]! >= hi ? 255 : v[c]! >= mid ? 110 : 0;

  const sea = (c: number) => base.cells[c] === SEA_CELL;
  let mouths = land.filter((c) => { const x = c % w; return (x > 0 && sea(c - 1)) || (x < w - 1 && sea(c + 1)) || (c >= w && sea(c - w)) || (c + w < n && sea(c + w)); });
  if (!mouths.length) mouths = land.filter((c) => c % w === 0 || c % w === w - 1 || c < w || c >= n - w);
  const rivers: CustomRiver[] = [];
  if (!mouths.length) return { mountains, rivers };
  const cost = new Float32Array(n).fill(Infinity);
  for (const c of land) cost[c] = 0.5 + 6 * Math.min(1.5, v[c]! / hi) + 9 * fbm((c % w) / 4 + a, ((c / w) | 0) / 4 + b) ** 2 + rnd() * 2; // noise and jitter keep the course winding
  const flow = race(w, h, cost, mouths, null, 4); // 4-connected, so a river line has no diagonal gaps
  const mark = new Uint8Array(n), sources: number[] = [];
  const want = Math.max(2, Math.min(36, Math.round(Math.sqrt(land.length) / 8)));
  for (let tries = 0; tries < want * 3 && rivers.length < want; tries++) {
    let best = -1, bestS = 0;
    for (let t = 0; t < 14; t++) {
      const c = land[Math.floor(rnd() * land.length)]!, d = flow.dist[c]!;
      if (mark[c] || !(d < Infinity)) continue;
      let gap = Infinity;
      for (const o of sources) gap = Math.min(gap, Math.hypot(c % w - (o % w), ((c / w) | 0) - ((o / w) | 0)));
      const score = d * (mountains[c] ? 1.5 : 1) * Math.min(1, gap / s);
      if (score > bestS) { bestS = score; best = c; }
    }
    if (best < 0) continue;
    const path: number[] = [];
    for (let cur = best; cur >= 0 && path.length < 5000; cur = flow.from[cur]!) { path.push(cur); if (mark[cur]) break; }
    if (path.length < 10) continue;
    for (const c of path) mark[c] = 1;
    sources.push(best);
    const step = Math.max(6, Math.round(path.length / 8));
    rivers.push({
      id: rivers.length + 1,
      name: `${STARTS[Math.floor(rnd() * STARTS.length)]}${["a", "ava", "ine", "ach", "ora"][Math.floor(rnd() * 5)]}`,
      points: path.map((c) => [(c % w) + 0.5, ((c / w) | 0) + 0.5] as [number, number]),
      fords: path.filter((_c, i) => i % step === step >> 1),
    });
  }
  return { mountains, rivers };
}

export function randomizeMap(base: CustomMapData, presetId: RandomPresetId, seed: number, opts: RandomOptions = {}): RandomWorld {
  const preset = RANDOM_PRESETS.find((p) => p.id === presetId) ?? RANDOM_PRESETS[0]!;
  const rnd = rng32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
  const { w, h } = base, n = w * h;
  const land: number[] = [];
  for (let i = 0; i < n; i++) if (base.cells[i] !== SEA_CELL) land.push(i);
  const cells = new Int16Array(n).fill(SEA_CELL);
  for (const c of land) cells[c] = NEUTRAL;
  const count = Math.max(1, Math.min(opts.count ?? int(preset.count[0], preset.count[1]), Math.floor(land.length / 12), 200));
  if (!land.length) return { map: { ...base, cells, countries: [] }, summary: "No land to divide", briefing: "", wars: 0, alliances: 0, forts: 0, silos: 0, rivers: 0 };
  const geo = (opts.geography ?? "invented") === "invented" ? inventGeography(base, land, rnd) : null;
  const src: CustomMapData = geo ? { ...base, mountains: geo.mountains, rivers: geo.rivers } : base;
  const rivers = riverMask(src), mtn = src.mountains;

  // Capitals: spread out, in lowlands and off the rivers. Great powers are placed first so they sit far apart.
  const caps: number[] = [];
  const realB = opts.borders === "real" && base.countries.length > 0;
  if (realB) for (const c of base.countries.slice().sort(() => rnd() - 0.5).slice(0, count)) if (c.capital != null && base.cells[c.capital]! >= 0 && !caps.includes(c.capital)) caps.push(c.capital);
  for (let k = caps.length; k < count; k++) {
    let best = -1, bestD = -1;
    for (let t = 0; t < 30; t++) {
      const c = land[Math.floor(rnd() * land.length)]!;
      if (caps.includes(c) || rivers[c]) continue;
      const x = c % w, y = (c / w) | 0;
      let d = Infinity;
      for (const o of caps) d = Math.min(d, (x - (o % w)) ** 2 + (y - ((o / w) | 0)) ** 2);
      if ((mtn?.[c] ?? 0) >= 100) d *= 0.25;
      if (d > bestD) { bestD = d; best = c; }
    }
    if (best >= 0) caps.push(best);
  }
  // Size hierarchy: superpowers, regional powers, minor states and city-states.
  const majors = preset.majors || Math.round(caps.length / 40);
  const strength = caps.map((_c, i) => {
    if (i < majors) return 2.8 + rnd() * 0.7;
    if (caps.length < 15) return presetId === "wild" ? 0.5 + rnd() ** 2 * 1.8 : 0.7 + rnd() * 0.6;
    const t = rnd();
    return t < 0.18 ? 1.4 + rnd() * 0.4 : t < 0.7 ? 0.7 + rnd() * 0.3 : 0.25 + rnd() * 0.15;
  });

  // Growth race: every country spreads from its capital. Warped noise makes neighbours bulge into
  // each other, ridges slow the advance and rivers stall it, so frontiers settle on water and crests.
  const ox = rnd() * 500, oy = rnd() * 500, scale = Math.max(6, Math.sqrt(land.length / caps.length) / 3);
  const cost = new Float32Array(n).fill(7); // sea: slow to cross, so islands join the nearest shore
  for (const c of land) {
    const x = c % w, y = (c / w) | 0, m = mtn?.[c] ?? 0;
    const wx = x + (fbm(x / 19 + oy, y / 19 + ox) - 0.5) * 22, wy = y + (fbm(x / 19 + ox + 70, y / 19 + oy + 70) - 0.5) * 22;
    cost[c] = 0.4 + 11 * fbm(wx / scale + ox, wy / scale + oy) ** 2 + 5 * fbm(wx / 6 + oy, wy / 6 + ox) ** 2 + (m >= 200 ? 9 : m >= 100 ? 3 : 0) + (rivers[c] ? 30 : 0);
  }
  // Real borders: crossing a frontier of the base map is very costly, so countries keep real shapes
  // and extra countries split old ones internally.
  if (realB) for (const c of land) { const o = base.cells[c]; if ((c % w < w - 1 && base.cells[c + 1] !== o && base.cells[c + 1]! >= 0) || (c + w < n && base.cells[c + w] !== o && base.cells[c + w]! >= 0)) cost[c] += 400; }
  const { dist, own } = race(w, h, cost, caps, realB ? null : strength, 8);
  const byOwner: number[][] = caps.map(() => []), reach = caps.map(() => 0);
  for (const c of land) {
    const o = own[c]!;
    cells[c] = o;
    if (o < 0) continue;
    byOwner[o]!.push(c);
    if (dist[c]! > reach[o]!) reach[o] = dist[c]!;
  }

  // Identity: name, colours, flag, ruler and marshals.
  const used = new Set<string>(), hue0 = rnd() * 360;
  const year = int(preset.years[0], preset.years[1]);
  const person = () => `${pick(FIRST)} ${pick(STARTS)}${pick(SURNAME)}`;
  const traits = (k: number) => { const out = new Set<LeaderTrait>(); while (out.size < k) out.add(pick(LEADER_TRAITS)); return [...out]; };
  // Three in four countries take a real historical or revolutionary identity with its flag.
  const lib = flagLibrary().filter((f) => f.region !== "Designed" && !used.has(f.name)).slice();
  for (let i = lib.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [lib[i], lib[j]] = [lib[j]!, lib[i]!]; }
  const countries: CustomCountry[] = caps.map((cap, i) => {
    const real = rnd() < 0.75 ? lib.pop() : undefined;
    let stem = "";
    do { stem = pick(STARTS) + pick(MIDS) + pick(ENDS); } while (used.has(stem));
    used.add(stem);
    const major = i < majors, rank = presetId === "feudal" ? pick(FEUDAL) : "";
    const name = rank ? `${rank} ${stem}`
      : major ? `${stem}${presetId === "coldwar" ? " Union" : " Empire"}`
      : rnd() < 0.25 ? `${year < 1900 ? "Kingdom" : "Republic"} of ${stem}` : stem;
    const color = hex((hue0 + i * 137.5) % 360, 0.45 + rnd() * 0.2, 0.4 + rnd() * 0.16);
    const title = rank ? ({ "Duchy of": "Duke", "County of": "Count", "Free City of": "Burgomaster", "Kingdom of": "King", "Bishopric of": "Prince-Bishop", "March of": "Margrave" }[rank] ?? "Lord")
      : presetId === "coldwar" && major ? (i === 0 ? "President" : "General Secretary")
      : name.startsWith("Kingdom") ? "King" : major && year < 1920 ? "Emperor"
      : year < 1800 ? pick(["King", "Prince", "Grand Duke"]) : pick(["President", "Chancellor", "Premier", "Marshal", "Regent"]);
    const marshals = Array.from({ length: major ? int(2, 3) : rnd() < 0.5 ? 1 : 0 }, () => ({ name: person(), stars: major ? int(2, 3) : int(1, 2), traits: traits(1) }));
    const leaders: CountryLeaders = { ruler: { name: person(), title, traits: traits(major ? 2 : 1) }, ...(marshals.length ? { marshals } : {}) };
    const pattern = pick(FLAG_PATTERNS), inks = FLAG_INKS.slice().sort(() => rnd() - 0.5);
    const flagDesign: FlagDesign = { pattern: pattern.id, colors: [color, ...inks].slice(0, pattern.colors), layers: [] };
    return { name: real?.name ?? name, color, ...(real ? { flagPick: real.id } : { flagDesign }), leaders, aggression: major ? 0.75 : presetId === "balkan" ? 0.6 + rnd() * 0.3 : 0.3 + rnd() * 0.4, capital: cap, capitalName: stem.replace(/(ia|land|mark|stan|ania|aria|enia|avia)$/, "") + (rnd() < 0.5 ? "grad" : "burg") };
  });

  // Neighbours share a land border.
  const pairs = new Map<number, [number, number]>();
  for (const c of land) for (const q of [c + 1, c + w]) {
    if (q >= n || (q === c + 1 && q % w === 0)) continue;
    const a = cells[c]!, b = cells[q]!;
    if (a >= 0 && b >= 0 && a !== b) pairs.set(Math.min(a, b) * 4096 + Math.max(a, b), [Math.min(a, b), Math.max(a, b)]);
  }
  const borders = [...pairs.values()];
  for (let i = borders.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [borders[i], borders[j]] = [borders[j]!, borders[i]!]; }

  const alliances: CustomAlliance[] = [];
  const bloc = new Int16Array(countries.length).fill(-1);
  const league = (name: string, color: string, leader: number, members: number[]) => { members.forEach((c) => (bloc[c] = alliances.length)); alliances.push({ name, color, leader, members, land: "member" }); };
  if (presetId === "coldwar" && caps.length > 2) {
    const sides: [number[], number[]] = [[0], [1]];
    for (let i = 2; i < caps.length; i++) {
      if (rnd() < 0.3) continue; // non-aligned
      const d = (o: number) => (caps[i]! % w - caps[o]! % w) ** 2 + (((caps[i]! / w) | 0) - ((caps[o]! / w) | 0)) ** 2;
      sides[d(0) <= d(1) ? 0 : 1].push(i);
    }
    league("Western Pact", "#1f5fa8", 0, sides[0]);
    league("Eastern Bloc", "#c0392b", 1, sides[1]);
  } else if (presetId === "wild" && rnd() < 0.5 && borders[0]) league("Grand League", "#7b3fa0", -1, [...borders[0]]);

  const relations: CustomRelation[] = [];
  const bound = new Map<number, CustomRelation["kind"]>();
  const free = (a: number, b: number) => !bound.has(a * 4096 + b) && (bloc[a] === -1 || bloc[a] !== bloc[b]);
  const add = (kind: CustomRelation["kind"], want: number, ok: (a: number, b: number) => boolean) => {
    for (const [a, b] of borders) {
      if (want <= 0) break;
      if (!free(a, b) || !ok(a, b)) continue;
      relations.push({ a, b, kind }); bound.set(a * 4096 + b, kind); want--;
    }
  };
  const major = (c: number) => c < preset.majors;
  const wars = presetId === "balkan" ? 2 : presetId === "feudal" ? 3 : presetId === "wild" ? int(0, 3) : 1;
  // Opening wars: never superpower against superpower in a cold war, so the stand-off stays cold.
  add("war", wars, (a, b) => presetId !== "coldwar" || !(major(a) && major(b)));
  if (presetId === "powers") add("defensive", preset.majors, (a, b) => major(a) !== major(b));
  add("nap", presetId === "balkan" || presetId === "feudal" ? 3 : 1, () => true);
  const warCount = relations.filter((r) => r.kind === "war").length;

  // Frontier defences: allies and treaty partners leave their border open; enemies, rival blocs and
  // wary neighbours dig in along stretches of it, strongest at river lines and in the hills.
  const guard = new Map<number, number>();
  const wary = presetId === "feudal" ? 0.35 : presetId === "powers" ? 0.6 : 0.5;
  for (const [a, b] of borders) {
    const kind = bound.get(a * 4096 + b);
    const lvl = bloc[a] !== -1 && bloc[a] === bloc[b] ? 0 : kind === "war" ? 2 : kind ? 0
      : bloc[a] !== -1 && bloc[b] !== -1 ? (major(a) || major(b) ? 3 : 2)
      : rnd() < wary ? (major(a) || major(b) ? 2 : 1) : 0;
    if (lvl) guard.set(a * 4096 + b, lvl);
  }
  const forts: CustomFort[] = [], guarded = new Set<number>();
  for (const c of land) {
    const a = cells[c]!;
    if (a < 0 || rivers[c]) continue;
    const x = c % w, y = (c / w) | 0;
    let lvl = 0, key = -1, wet = false;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d]!, ny = y + DY[d]!;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx, b = cells[q]!;
      if (rivers[q]) wet = true;
      if (b < 0 || b === a) continue;
      const k = Math.min(a, b) * 4096 + Math.max(a, b), l = guard.get(k) ?? 0;
      if (l > lvl) { lvl = l; key = k; }
    }
    if (!lvl) continue;
    const strong = wet || (mtn?.[c] ?? 0) >= 100;
    if (!strong && fbm(x / 4 + ox, y / 4 + oy) <= 0.5) continue;
    forts.push({ cell: c, level: Math.min(3, lvl + (strong ? 1 : 0)) });
    guarded.add(key);
  }

  // Missile age: big countries hide silos deep inside their land and ring them and the capital with air defence.
  const sites: CustomSite[] = [], taken = new Set<number>(caps);
  if (year >= 1945) {
    const bySize = caps.map((_c, i) => i).sort((p, q) => byOwner[q]!.length - byOwner[p]!.length);
    const near = (c: number, o: number) => {
      for (let t = 0; t < 16; t++) {
        const nx = (c % w) + int(-3, 3), ny = ((c / w) | 0) + int(-3, 3), q = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && cells[q] === o && !rivers[q] && !taken.has(q)) return q;
      }
      return -1;
    };
    const place = (cell: number, kind: CustomSite["kind"]) => { if (cell >= 0) { sites.push({ cell, kind }); taken.add(cell); } };
    bySize.forEach((o, rank) => {
      const list = byOwner[o]!, silos = major(o) ? 3 : rank < Math.ceil(caps.length * 0.4) ? 1 : 0;
      if (!silos || list.length < 60) return;
      place(near(caps[o]!, o), "sam");
      const mine: number[] = [];
      for (let k = 0; k < silos; k++) {
        let best = -1, bestS = -Infinity;
        for (let t = 0; t < 30; t++) {
          const c = pick(list);
          if (rivers[c] || taken.has(c) || (mtn?.[c] ?? 0) >= 200) continue;
          let s = -Math.abs(dist[c]! / (reach[o]! || 1) - 0.45);
          for (const m of mine) if (Math.hypot(c % w - (m % w), ((c / w) | 0) - ((m / w) | 0)) < 8) s -= 1;
          if (s > bestS) { bestS = s; best = c; }
        }
        if (best < 0) continue;
        place(best, "silo"); mine.push(best);
        place(near(best, o), "sam");
      }
    });
  }
  const silos = sites.filter((x) => x.kind === "silo").length;

  const name = `The ${preset.title} of ${year}`;
  const map: CustomMapData = {
    ...src, id: `rand-${presetId}-${seed}`, name, updated: seed, cells, countries, alliances, relations, forts, sites,
    startDate: `${String(year).padStart(4, "0")}-01-01`, winShare: 0.7,
  };
  const plural = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;
  const biggest = caps.map((_c, i) => i).sort((p, q) => byOwner[q]!.length - byOwner[p]!.length);
  const war = relations.find((r) => r.kind === "war");
  const tense = borders.find(([a, b]) => guard.get(a * 4096 + b) === 3) ?? borders.find(([a, b]) => guarded.has(a * 4096 + b) && bound.get(a * 4096 + b) !== "war");
  const briefing = [
    `${year}.`,
    preset.majors >= 2 ? `${countries[0]!.name} and ${countries[1]!.name} overshadow ${plural(countries.length - preset.majors, "smaller neighbour")}.`
      : countries.length > 1 ? `${countries[biggest[0]!]!.name} under ${countries[biggest[0]!]!.leaders?.ruler?.title} ${countries[biggest[0]!]!.leaders?.ruler?.name} is the largest of ${countries.length} rival states.` : "",
    war ? `${countries[war.a]!.name} and ${countries[war.b]!.name} are already at war.` : "An uneasy peace holds.",
    tense ? `The frontier between ${countries[tense[0]]!.name} and ${countries[tense[1]]!.name} is lined with forts.` : "",
    silos ? `${plural(silos, "missile silo")} stand ready behind air-defence rings.` : "",
    geo ? `${plural(geo.rivers.length, "new river")} and fresh mountain chains shape the borders.` : "",
  ].filter(Boolean).join(" ");
  return { map, briefing, wars: warCount, alliances: alliances.length, forts: forts.length, silos, rivers: src.rivers?.length ?? 0, summary: `${name}: ${plural(countries.length, "countr").replace(/countrs$/, "countries").replace(/countr$/, "country")} · ${plural(alliances.length, "alliance")} · ${plural(warCount, "war")} · ${plural(guarded.size, "fortified border")}${silos ? ` · ${plural(silos, "silo")}` : ""}` };
}
