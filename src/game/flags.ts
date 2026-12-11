import type { Empire, GameState } from "./state";
import { WIKI_FLAGS } from "./flags.data";
import { FLAG_CODES, flagCdnUrl, flagCodeFor, US_STATE_CODES, US_STATE_FLAGS_SINCE } from "./flagCodes";
import { OPENFRONT_FLAGS, OF_ASSET_BASE } from "./openfrontFlags.data";
import { designedUrl, DESIGNED_NAMES } from "./designedFlags";

const pointers = import.meta.glob<{ default: { url: string } }>("../assets/flags/*.asset.json", { eager: true });
const assets = Object.fromEntries(Object.entries(pointers).map(([p, v]) => [p.split("/").pop()?.replace(".svg.asset.json", ""), v.default.url]));
// Tier 3: the full offline ISO set from the MIT-licensed `flag-icons` package, bundled by Vite.
const isoPointers = import.meta.glob<string>("/node_modules/flag-icons/flags/4x3/*.svg", { eager: true, query: "?url", import: "default" });
const bundled: Record<string, string> = Object.fromEntries(Object.entries(isoPointers).map(([p, url]) => [p.split("/").pop()!.replace(".svg", ""), url]));
const hash = (text: string) => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; };
export interface Flag {
  key: string; src: string | null; kind: "historical" | "modern" | "generated" | "picked" | "unavailable";
  /** Tried in order when `src` fails to load (bundled copy, then FlagCDN, then heraldry). */
  fallbacks?: string[];
}
export interface FlagContext { region?: "us" | undefined; }
const CURATED = new Set(["us", "gb", "de", "it", "es"]);
const UNAVAILABLE: Flag = { key: "unavailable", src: null, kind: "unavailable" };
const isCdnCode = (key: string) => /^[a-z]{2}(-[a-z]{2,3})?$/.test(key);
// Wikimedia catalogue: era ranges per scenario name, sourced from Wikidata flag statements.
const wikiFlag = (name: string, year: number): Flag | undefined => {
  const hit = (WIKI_FLAGS[name] ?? []).find(([a, b, k]) => year >= a && year < b && assets[k]);
  return hit ? { key: hit[2], src: assets[hit[2]], kind: "historical" } : undefined;
};

// OpenFront library (CC BY-SA 4.0, attribution "OpenFront"): hosted on the asset CDN, loaded only when shown.
export const openFrontUrl = (asset: string) => OF_ASSET_BASE + asset;
export const OPENFRONT_CREDIT = "Flag library: OpenFront (CC BY-SA 4.0)";
const ofByName = new Map<string, string>();
const ofByAsset = new Map<string, string>();
for (const [name, , asset, auto] of OPENFRONT_FLAGS) {
  ofByAsset.set(asset, name);
  // Only era-specific named realms auto-match; ISO-coded modern flags stay behind the era guard.
  if (auto && !ofByName.has(name.toLowerCase())) ofByName.set(name.toLowerCase(), asset);
}
/** Display name of a library flag, or undefined if the asset is not in the library. */
export const openFrontName = (asset: string) => ofByAsset.get(asset) ?? libraryEntry(asset)?.name;
const openFrontFlag = (name: string): Flag | undefined => {
  const asset = ofByName.get(name.toLowerCase());
  return asset ? { key: `of:${asset}`, src: openFrontUrl(asset), kind: "historical" } : undefined;
};

/**
 * Tiered, date-aware resolution: 1) curated era artwork, 2) Wikimedia era catalogue,
 * 3) OpenFront named-realm library (no modern ISO entries), 4) bundled ISO set, 5) FlagCDN. Every modern tier passes the era guard in flagCodes.ts,
 * so unsupported eras never silently inherit modern flags.
 */
export function resolveFlag(name: string, date = "2026-01-01", ctx: FlagContext = {}): Flag {
  const flag = resolveRealFlag(name, date, ctx);
  if (flag.src) return flag;
  // Tier 6: hand-designed flags for realms with no verified real flag (tribes, pre-flag eras, councils).
  const designed = designedUrl(name);
  return designed ? { key: `ds:${name}`, src: designed, kind: "historical" } : flag;
}
function resolveRealFlag(name: string, date: string, ctx: FlagContext): Flag {
  const year = Number(date.slice(0, 4)), lower = name.toLowerCase();
  // On US state maps a state name beats a same-named country (Georgia).
  const state = ctx.region === "us" ? US_STATE_CODES.get(lower) : undefined;
  if (state) {
    const wiki = lower === "georgia" ? undefined : wikiFlag(name, year);
    if (wiki) return wiki;
    return year >= US_STATE_FLAGS_SINCE ? { key: state, src: flagCdnUrl(state), kind: "modern" } : UNAVAILABLE;
  }
  const raw = FLAG_CODES.get(lower)?.code;
  let key = raw && CURATED.has(raw) ? raw : flagCodeFor(name, year), kind: Flag["kind"] = "modern";
  if (["ussr", "soviet union", "soviet empire"].includes(lower)) key = year >= 1924 && year <= 1991 ? date < "1955-08-19" ? "SUHH_1955" : "SUHH_1991" : undefined;
  else if (["ottoman empire", "ottomans"].includes(lower)) key = year >= 1844 && year < 1923 ? "ottoman" : undefined;
  else if (["qing", "qing dynasty", "qing empire"].includes(lower)) key = year >= 1862 && year < 1912 ? year < 1889 ? "qing_1889" : "qing" : undefined;
  else if (key === "us") key = date >= "1960-07-04" ? "us" : date >= "1959-07-04" ? "US_1960" : date >= "1912-07-04" ? "US_1959" : date >= "1861-07-04" && date < "1863-07-04" ? "US_1863" : date >= "1859-07-04" && date < "1861-07-04" ? "US_1861" : date >= "1795-05-01" && date < "1818-07-04" ? "US_1818" : date >= "1777-06-14" && date < "1795-05-01" ? "US_1795" : undefined;
  else if (key === "gb") key = year >= 1801 ? "gb" : year >= 1606 ? "GB_1801" : undefined;
  else if (key === "de") key = year >= 1949 ? "de" : year >= 1935 && year <= 1945 ? "DE_1945" : year >= 1867 && year < 1919 ? "DE_1918" : undefined;
  else if (key === "it") key = year >= 1946 ? "it" : year >= 1861 ? "IT_1946" : undefined;
  else if (key === "es") key = year >= 1981 ? "es" : year >= 1785 && year < 1931 ? "ES_1931" : undefined;
  // Curated era artwork for states whose modern ISO flag would be wrong or ambiguous.
  else if (lower === "russian empire" || (lower === "russia" && year < 1918)) key = year >= 1914 ? "RU_1914" : year >= 1858 && year < 1883 ? "RU_1883" : year < 1918 ? "RU_STD" : undefined;
  else if (lower === "east germany" || lower === "german democratic republic") key = year >= 1949 && year <= 1990 ? "GDR" : undefined;
  else if (lower === "west germany" || lower === "federal republic of germany") key = year >= 1949 ? "FRG" : undefined;
  else if (lower === "austria-hungary" || lower === "austro-hungarian empire") key = year >= 1867 && year < 1919 ? "AH" : undefined;
  else if (lower === "confederate states" || lower === "confederate states of america" || lower === "confederacy" || lower === "csa") key = year >= 1861 && year < 1866 ? "CSA_1863" : undefined;
  if (key && /_|ottoman|qing|^(GDR|FRG|AH)$/.test(key)) kind = "historical";
  // Tier 1: curated local artwork; modern ones keep the bundled copy and CDN as backups.
  if (key && assets[key]) {
    const fallbacks = kind === "modern" ? [bundled[key], flagCdnUrl(key)].filter(Boolean) : [];
    return { key, src: assets[key], kind, ...(fallbacks.length ? { fallbacks } : {}) };
  }
  // Tier 2: Wikimedia era catalogue.
  const wiki = wikiFlag(name, year);
  if (wiki) return wiki;
  // Names with a dated catalogue entry stay unflagged outside those dates; the library is undated.
  if (!key) return (WIKI_FLAGS[name] ? undefined : openFrontFlag(name)) ?? UNAVAILABLE;
  if (!isCdnCode(key)) return UNAVAILABLE;
  // Tier 3 (offline bundle) with Tier 4 (FlagCDN) as backup, or FlagCDN alone.
  return bundled[key] ? { key, src: bundled[key], kind: "modern", fallbacks: [flagCdnUrl(key)] } : { key, src: flagCdnUrl(key), kind: "modern" };
}

export function generatedFlag(seed: number): Flag {
  // Only procedural flags are geometric; actual national flags always use curated artwork.
  const colors = ["#bc3742", "#f0d65b", "#25876c", "#2872af", "#f1f0e7", "#24272c", "#e07a26", "#6b2d7a", "#5aa9d6", "#7a1f2b"];
  let r = seed >>> 0 || 1;
  const next = (n: number) => { r = Math.imul(r ^ (r >>> 15), 2246822519) + 0x9e3779b9 >>> 0; return r % n; };
  const pick = (avoid: string[]) => { let c = colors[next(colors.length)]; while (avoid.includes(c)) c = colors[next(colors.length)]; return c; };
  const a = pick([]), b = pick([a]), c = pick([a, b]);
  const light = (x: string) => x === "#f1f0e7" || x === "#f0d65b";
  const em = pick([light(a) ? "#f1f0e7" : "", ...([a, b].filter(light))].filter(Boolean).concat(a));
  const layouts = [
    `<path fill="${b}" d="M0 30h150v30H0z"/><path fill="${c}" d="M0 60h150v30H0z"/>`, // horizontal tricolour
    `<path fill="${b}" d="M50 0h50v90H50z"/><path fill="${c}" d="M100 0h50v90h-50z"/>`, // vertical tricolour
    `<path fill="${b}" d="M0 45h150v45H0z"/>`, // bicolour
    `<path fill="${b}" d="M0 0l75 45L0 90z"/>`, // hoist triangle
    `<path fill="${b}" d="M0 0h150L0 90z"/>`, // diagonal
    `<path fill="${b}" d="M0 36h150v18H0zM42 0h18v90H42z"/>`, // Nordic cross
    `<path fill="${b}" d="M65 0h20v90H65zM0 35h150v20H0z"/>`, // centred cross
    `<path stroke="${b}" stroke-width="16" d="M0 0L150 90M150 0L0 90"/>`, // saltire
    `<path fill="${b}" d="M0 90a75 75 0 0 1 150 0z"/>`, // rising semicircle
    `<path fill="${b}" d="M0 0h60v45H0z"/>`, // canton
    [0, 1, 2, 3, 4].map((i) => `<path fill="${i % 2 ? b : a}" d="M0 ${i * 18}h150v18H0z"/>`).join(""), // stripes
  ];
  const layout = next(layouts.length);
  const cx = layout === 3 ? 28 : layout === 5 ? 51 : layout === 9 ? 30 : 75, cy = layout === 8 ? 62 : layout === 9 ? 22 : 45;
  const s = layout === 9 || layout === 3 ? 0.6 : 1;
  const star = (x: number, y: number, R: number) => `<path fill="${em}" d="${Array.from({ length: 10 }, (_, i) => { const ang = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * 0.4 : R; return `${i ? "L" : "M"}${(x + rr * Math.cos(ang)).toFixed(1)} ${(y + rr * Math.sin(ang)).toFixed(1)}`; }).join("")}z"/>`;
  const R = 18 * s;
  const emblems = [
    () => "",
    () => star(cx, cy, R), // star
    () => `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${em}"/><circle cx="${cx + R * 0.45}" cy="${cy}" r="${R * 0.82}" fill="${c}"/>${star(cx + R * 0.7, cy, R * 0.4)}`, // crescent
    () => `<g fill="${em}"><circle cx="${cx}" cy="${cy}" r="${R * 0.5}"/>${Array.from({ length: 12 }, (_, i) => { const ang = i * Math.PI / 6; return `<path d="M${(cx + R * 0.6 * Math.cos(ang - 0.15)).toFixed(1)} ${(cy + R * 0.6 * Math.sin(ang - 0.15)).toFixed(1)}L${(cx + R * Math.cos(ang)).toFixed(1)} ${(cy + R * Math.sin(ang)).toFixed(1)}L${(cx + R * 0.6 * Math.cos(ang + 0.15)).toFixed(1)} ${(cy + R * 0.6 * Math.sin(ang + 0.15)).toFixed(1)}z"/>`; }).join("")}</g>`, // sun
    () => `<path fill="${em}" d="M${cx - R * 0.25} ${cy - R}h${R * 0.5}v${R * 0.75}h${R * 0.75}v${R * 0.5}h-${R * 0.75}v${R * 0.75}h-${R * 0.5}v-${R * 0.75}h-${R * 0.75}v-${R * 0.5}h${R * 0.75}z"/>`, // cross
    () => `<path fill="${em}" d="M${cx - R} ${cy + R * 0.4}a${R} ${R} 0 0 1 ${R * 2} 0z"/>`, // semicircle
    () => `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${em}"/>`, // disc
    () => `<path fill="${em}" d="M${cx} ${cy - R}L${cx + R} ${cy}L${cx} ${cy + R}L${cx - R} ${cy}z"/>`, // diamond
    () => [-1, 0, 1].map((k) => star(cx + k * R * 1.1, cy, R * 0.45)).join(""), // star row
    () => `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${em}" stroke-width="${3 * s}"/>${star(cx, cy, R * 0.6)}`, // ringed star
  ];
  const shapes = layouts[layout] + emblems[next(emblems.length)]();
  return { key: `generated-${seed}`, kind: "generated", src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="90" viewBox="0 0 150 90"><path fill="${a}" d="M0 0h150v90H0z"/>${shapes}</svg>`)}` };
}
export function countryFlag(game: GameState, e: Empire): Flag {
  const identity = e.flagIdentity ?? e.origName ?? e.name;
  // A flag chosen in the picker beats everything, including random-flag mode.
  const picked = e.flagPick ? libraryEntry(e.flagPick) : undefined;
  if (picked) return { key: `pick:${picked.id}`, src: picked.src, kind: "picked", fallbacks: [generatedFlag(hash(identity)).src!] };
  if (e.flagSvg) return { key: `svg:${hash(e.flagSvg)}`, src: e.flagSvg, kind: "picked" };
  if (game.flagRandomMode || e.flagSeed !== undefined) return generatedFlag(e.flagSeed ?? hash(identity));
  const flag = resolveFlag(identity, game.sc?.startDate, { region: game.sc?.map?.source === "usaStates" ? "us" : undefined });
  // Imaginary realms and realms without verified artwork get heraldry; it is also the
  // last resort if every real-flag source fails to load (e.g. offline CDN).
  const heraldry = generatedFlag(hash(identity));
  return flag.src ? { ...flag, fallbacks: [...(flag.fallbacks ?? []), heraldry.src!] } : heraldry;
}
export function rerollFlag(e: Empire) { delete e.flagPick; delete e.flagSvg; e.flagSeed = ((e.flagSeed ?? hash(e.flagIdentity ?? e.name)) + 2654435761) >>> 0; }/** Use a flag from the OpenFront library for this country; returns false for unknown assets. */
export function pickFlag(e: Empire, asset: string): boolean {
  if (!libraryEntry(asset)) return false;
  e.flagPick = asset; delete e.flagSeed; delete e.flagSvg;
  return true;
}
/** Back to the automatic, era-accurate flag. */
export function restoreFlag(e: Empire) { delete e.flagPick; delete e.flagSeed; delete e.flagSvg; }

/** Every flag a player can choose in the picker: OpenFront library, Wikimedia catalogue and designed flags.
 *  ids are the OpenFront asset path, `wm:<asset key>` or `ds:<name>`. */
export interface LibraryFlag { id: string; name: string; region: string; src: string }
let library: LibraryFlag[] | undefined;
let libraryById: Map<string, LibraryFlag> | undefined;
const pretty = (key: string) => key.replace(/^wm_/, "").replace(/_/g, " ").replace(/^Flag of (the )?/i, "").trim();
export function flagLibrary(): LibraryFlag[] {
  if (library) return library;
  const out: LibraryFlag[] = OPENFRONT_FLAGS.map(([name, region, asset]) => ({ id: asset, name, region, src: openFrontUrl(asset) }));
  const seen = new Set<string>();
  for (const [name, ranges] of Object.entries(WIKI_FLAGS)) for (const [, , key] of ranges) {
    if (seen.has(key) || !assets[key]) continue;
    seen.add(key);
    out.push({ id: `wm:${key}`, name: ranges.length > 1 || /\d{4}/.test(key) ? pretty(key) : name, region: "Historical & regional", src: assets[key] });
  }
  for (const name of DESIGNED_NAMES) out.push({ id: `ds:${name}`, name, region: "Designed", src: designedUrl(name)! });
  library = out.sort((a, b) => a.name.localeCompare(b.name));
  libraryById = new Map(out.map((f) => [f.id, f]));
  return library;
}
export function libraryEntry(id: string): LibraryFlag | undefined { flagLibrary(); return libraryById!.get(id); }
