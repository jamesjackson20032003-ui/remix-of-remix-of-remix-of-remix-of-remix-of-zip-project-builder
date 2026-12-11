// Hand-designed flags for realms, regions and factions with no verified real flag
// (pre-flag eras, tribes, council areas, fictional states). Each spec is
// "layout colours / emblem colour"; drawn as crisp 3:2 vector SVG so they fill badges.
import { DESIGNED_SPECS } from "./designedFlags.data";

const W = 150, H = 100;
function star(x: number, y: number, r: number, fill: string) {
  return `<path fill="${fill}" d="${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.4 : r; return `${i ? "L" : "M"}${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }).join("")}z"/>`;
}
function field(layout: string, c: string[]): { svg: string; cx: number; cy: number } {
  const [a, b = a, d = b] = c;
  const r = (x: number, y: number, w: number, h: number, f: string) => `<path fill="${f}" d="M${x} ${y}h${w}v${h}h${-w}z"/>`;
  let s = r(0, 0, W, H, a), cx = W / 2, cy = H / 2;
  switch (layout) {
    case "h2": s += r(0, 50, W, 50, b); break;
    case "h3": s += r(0, 33.3, W, 33.4, b) + r(0, 66.7, W, 33.3, d); break;
    case "v2": s += r(75, 0, 75, H, b); break;
    case "v3": s += r(50, 0, 50, H, b) + r(100, 0, 50, H, d); break;
    case "x": s += r(0, 40, W, 20, b) + r(65, 0, 20, H, b); break;
    case "n": s += r(0, 40, W, 20, b) + r(40, 0, 20, H, b); cx = 50; break;
    case "s": s += `<path stroke="${b}" stroke-width="18" d="M0 0L150 100M150 0L0 100"/>`; break;
    case "t": s += `<path fill="${b}" d="M0 0L75 50L0 100z"/>`; cx = 25; break;
    case "d": s += `<path fill="${b}" d="M150 0V100H0z"/>`; break;
    case "b": s += r(12, 12, W - 24, H - 24, b); break;
    case "q": s += r(75, 0, 75, 50, b) + r(0, 50, 75, 50, b); break;
    case "k": s += r(0, 0, 50, H, b); cx = 25; break;
    case "c": s += r(0, 0, 70, 50, b); cx = 35; cy = 25; break;
    case "st": for (let i = 1; i < 9; i += 2) s += r(0, i * 11.1, W, 11.1, b); break;
  }
  return { svg: s, cx, cy };
}
function emblem(kind: string, f: string, cx: number, cy: number, arg: string) {
  const k = cx < 60 ? 0.75 : 1;
  switch (kind) {
    case "star": return star(cx, cy, 24 * k, f);
    case "stars": return star(cx - 30 * k, cy, 12 * k, f) + star(cx, cy, 12 * k, f) + star(cx + 30 * k, cy, 12 * k, f);
    case "disk": return `<circle cx="${cx}" cy="${cy}" r="${22 * k}" fill="${f}"/>`;
    case "ring": return `<circle cx="${cx}" cy="${cy}" r="${20 * k}" fill="none" stroke="${f}" stroke-width="7"/>`;
    case "sun": return `<circle cx="${cx}" cy="${cy}" r="${13 * k}" fill="${f}"/>` + Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<path stroke="${f}" stroke-width="4" d="M${(cx + 17 * k * Math.cos(a)).toFixed(1)} ${(cy + 17 * k * Math.sin(a)).toFixed(1)}L${(cx + 27 * k * Math.cos(a)).toFixed(1)} ${(cy + 27 * k * Math.sin(a)).toFixed(1)}"/>`; }).join("");
    case "crescent": return `<path fill="${f}" fill-rule="evenodd" d="M${cx + 6} ${cy - 24}a24 24 0 1 0 0 48a19 19 0 1 1 0-48z"/>`;
    case "cstar": return `<path fill="${f}" d="M${cx} ${cy - 24}a24 24 0 1 0 0 48a19 19 0 1 1 0-48z"/>` + star(cx + 16, cy, 9, f);
    case "cross": return `<path fill="${f}" d="M${cx - 6} ${cy - 26}h12v20h20v12h-20v20h-12v-20h-20v-12h20z"/>`;
    case "diamond": return `<path fill="${f}" d="M${cx} ${cy - 28}L${cx + 22} ${cy}L${cx} ${cy + 28}L${cx - 22} ${cy}z"/>`;
    case "tree": return `<path fill="${f}" d="M${cx} ${cy - 30}L${cx + 22} ${cy + 12}H${cx + 5}V${cy + 28}H${cx - 5}V${cy + 12}H${cx - 22}z"/>`;
    case "mount": return `<path fill="${f}" d="M${cx - 34} ${cy + 22}L${cx - 10} ${cy - 18}L${cx + 4} ${cy + 2}L${cx + 14} ${cy - 10}L${cx + 34} ${cy + 22}z"/>`;
    case "wave": return `<path fill="none" stroke="${f}" stroke-width="6" d="M${cx - 40} ${cy}q10-12 20 0t20 0t20 0t20 0M${cx - 40} ${cy + 16}q10-12 20 0t20 0t20 0t20 0"/>`;
    case "tower": return `<path fill="${f}" d="M${cx - 18} ${cy + 26}V${cy - 14}h6v-10h8v10h8v-10h8v10h6V${cy + 26}z"/>`;
    case "ship": return `<path fill="${f}" d="M${cx - 32} ${cy + 8}h64l-12 16h-40zM${cx - 2} ${cy - 28}v34h-22zM${cx + 2} ${cy - 24}l20 30h-20z"/>`;
    case "horse": return `<path fill="${f}" d="M${cx - 26} ${cy + 22}l8-22c2-10 14-16 24-14l8-12 6 4-2 10 8 10-6 4-8-6-6 10 4 16h-7l-4-14-10 2-6 12z"/>`;
    case "bird": return `<path fill="${f}" d="M${cx} ${cy - 4}c-10-16-30-20-40-16 14 4 26 14 30 26-8 2-10 10-6 18 4-6 10-8 16-8s12 2 16 8c4-8 2-16-6-18 4-12 16-22 30-26-10-4-30 0-40 16z"/>`;
    case "T": return `<text x="${cx}" y="${cy + 15}" font-size="44" font-weight="700" text-anchor="middle" fill="${f}" font-family="'Noto Serif CJK SC','Songti SC','SimSun',serif">${arg}</text>`;
    case "I": return `<text x="${cx}" y="${cy + 12}" font-size="${arg.length > 2 ? 28 : 36}" font-weight="800" text-anchor="middle" fill="${f}" font-family="Arial,Helvetica,sans-serif">${arg}</text>`;
  }
  return "";
}
/** SVG markup for a spec such as "h3 #fff #0a0 #d00 / star #fd0". */
export function designedSvg(spec: string): string {
  const [left, right = ""] = spec.split("/").map((p) => p.trim());
  const [layout, ...colors] = left.split(/\s+/);
  const { svg, cx, cy } = field(layout, colors);
  const [kind = "", fill = "#fff", ...rest] = right ? right.split(/\s+/) : [];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 4}" height="${H * 4}" viewBox="0 0 ${W} ${H}">${svg}${kind ? emblem(kind, fill, cx, cy, rest.join(" ")) : ""}</svg>`;
}
const cache = new Map<string, string>();
export const designedUrl = (name: string): string | undefined => {
  const spec = DESIGNED_SPECS[name];
  if (!spec) return undefined;
  let url = cache.get(name);
  if (!url) { url = `data:image/svg+xml,${encodeURIComponent(designedSvg(spec))}`; cache.set(name, url); }
  return url;
};
export const DESIGNED_NAMES = Object.keys(DESIGNED_SPECS);
