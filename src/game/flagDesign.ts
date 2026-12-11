// Pure flag designer model: a base pattern plus movable, resizable, recolourable symbol layers,
// compiled to a standalone SVG data URL the flag renderer can show like any other flag.
import { ICON_EMBLEMS } from "./flagEmblems.data";
import { HISTORICAL_SYMBOLS } from "./historicalSymbols.data";
import { isFlagImage, type UploadedFlagImage } from "./flagImage";

export type PatternId =
  | "solid" | "bicolorH" | "bicolorV" | "tricolorH" | "tricolorV" | "nordic" | "nordicBordered" | "cross"
  | "saltire" | "quartered" | "canton" | "chevron" | "diagonal" | "stripes" | "border" | "triangleBands"
  | "waves" | "serrated" | "sunburst" | "pall" | "checky" | "wavyStripe";

export interface FlagLayer {
  emblem: string; // emblem id (geometric shape or library symbol)
  x: number; // centre, 0..300
  y: number; // centre, 0..200
  size: number; // height in flag units
  stretch: number; // width multiplier (1 = natural)
  rotation: number; // degrees
  color: string;
  flip?: boolean;
  image?: string;
}

export interface FlagDesign { pattern: PatternId; colors: string[]; layers: FlagLayer[] }

export const FLAG_W = 300;
export const FLAG_H = 200;

/** Number of colours each pattern uses, in the order of its colour pickers. */
export const PATTERNS: { id: PatternId; label: string; colors: number }[] = [
  { id: "solid", label: "Solid", colors: 1 },
  { id: "bicolorH", label: "Two bands", colors: 2 },
  { id: "bicolorV", label: "Two columns", colors: 2 },
  { id: "tricolorH", label: "Three bands", colors: 3 },
  { id: "tricolorV", label: "Three columns", colors: 3 },
  { id: "nordic", label: "Nordic cross", colors: 2 },
  { id: "nordicBordered", label: "Bordered Nordic", colors: 3 },
  { id: "cross", label: "Centred cross", colors: 2 },
  { id: "saltire", label: "Saltire", colors: 2 },
  { id: "quartered", label: "Quartered", colors: 2 },
  { id: "canton", label: "Canton", colors: 2 },
  { id: "chevron", label: "Hoist triangle", colors: 3 },
  { id: "triangleBands", label: "Triangle + bands", colors: 4 },
  { id: "diagonal", label: "Diagonal", colors: 2 },
  { id: "stripes", label: "Stripes", colors: 2 },
  { id: "border", label: "Border", colors: 2 },
  { id: "waves", label: "Ocean waves", colors: 3 },
  { id: "serrated", label: "Serrated hoist", colors: 2 },
  { id: "sunburst", label: "Sunburst", colors: 2 },
  { id: "pall", label: "Pall (Y)", colors: 3 },
  { id: "checky", label: "Checkerboard", colors: 2 },
  { id: "wavyStripe", label: "Wavy river", colors: 2 },
];

const star = (points: number, inner: number) => {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points, r = i % 2 ? 256 * inner : 256;
    pts.push(`${(256 + r * Math.cos(a)).toFixed(1)} ${(256 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
};

/** Simple shapes every flag uses, in the same 512 box as the library symbols. */
export const SHAPE_EMBLEMS: [id: string, label: string, path: string][] = [
  ["star5", "Star", star(5, 0.382)],
  ["star6", "Six-point star", star(6, 0.55)],
  ["star7", "Seven-point star", star(7, 0.5)],
  ["star8", "Eight-point star", star(8, 0.5)],
  ["crescent", "Crescent", "M352.9 69.6A220 220 0 1 0 352.9 442.4A190 190 0 1 1 352.9 69.6Z"],
  ["disc", "Circle", "M256 16A240 240 0 1 1 255.9 16Z"],
  ["ring", "Ring", "M256 16A240 240 0 1 1 255.9 16ZM256 76A180 180 0 1 0 256.1 76Z"],
  ["square", "Rectangle", "M16 16H496V496H16Z"],
  ["triangle", "Triangle", "M256 24L496 472H16Z"],
  ["diamond", "Diamond", "M256 8L504 256L256 504L8 256Z"],
  ["greekCross", "Cross", "M196 16H316V196H496V316H316V496H196V316H16V196H196Z"],
  ["latinCross", "Latin cross", "M216 16H296V150H420V230H296V496H216V230H92V150H216Z"],
  ["chevronShape", "Chevron", "M16 120L256 300L496 120V240L256 420L16 240Z"],
  ["halfDisc", "Half circle", "M16 384A240 240 0 0 1 496 384Z"],
];

const BY_ID = new Map<string, string>([...SHAPE_EMBLEMS, ...HISTORICAL_SYMBOLS, ...ICON_EMBLEMS].map(([id, , d]) => [id, d]));
export const emblemPath = (id: string) => BY_ID.get(id);

const SAFE_COLOR = /^#[0-9a-f]{3,8}$/i;
const color = (c: string | undefined, fallback: string) => (c && SAFE_COLOR.test(c) ? c : fallback);

export function patternMarkup(p: PatternId, cs: string[]): string {
  const W = FLAG_W, H = FLAG_H, [a, b = "#ffffff", c = "#d52b1e", d = "#1f4e9c"] = cs.map((x, i) => color(x, ["#1f4e9c", "#ffffff", "#d52b1e", "#1f8a4c"][i]));
  const rect = (fill: string, x: number, y: number, w: number, h: number) => `<rect fill="${fill}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const base = rect(a, 0, 0, W, H);
  switch (p) {
    case "solid": return base;
    case "bicolorH": return base + rect(b, 0, H / 2, W, H / 2);
    case "bicolorV": return base + rect(b, W / 2, 0, W / 2, H);
    case "tricolorH": return base + rect(b, 0, H / 3, W, H / 3) + rect(c, 0, (2 * H) / 3, W, H / 3);
    case "tricolorV": return base + rect(b, W / 3, 0, W / 3, H) + rect(c, (2 * W) / 3, 0, W / 3, H);
    case "nordic": return base + rect(b, 0, 80, W, 40) + rect(b, 85, 0, 40, H);
    case "nordicBordered": return base + rect(b, 0, 72, W, 56) + rect(b, 77, 0, 56, H) + rect(c, 0, 86, W, 28) + rect(c, 91, 0, 28, H);
    case "cross": return base + rect(b, 0, 80, W, 40) + rect(b, 130, 0, 40, H);
    case "saltire": return base + `<path stroke="${b}" stroke-width="34" d="M0 0L${W} ${H}M${W} 0L0 ${H}"/>`;
    case "quartered": return base + rect(b, W / 2, 0, W / 2, H / 2) + rect(b, 0, H / 2, W / 2, H / 2);
    case "canton": return base + rect(b, 0, 0, 130, 100);
    case "chevron": return base + rect(b, 0, H / 2, W, H / 2) + `<path fill="${c}" d="M0 0L130 ${H / 2}L0 ${H}Z"/>`;
    case "triangleBands": return base + rect(b, 0, H / 3, W, H / 3) + rect(c, 0, (2 * H) / 3, W, H / 3) + `<path fill="${d}" d="M0 0L150 ${H / 2}L0 ${H}Z"/>`;
    case "diagonal": return base + `<path fill="${b}" d="M${W} 0V${H}H0Z"/>`;
    case "stripes": return base + Array.from({ length: 9 }, (_, i) => (i % 2 ? rect(b, 0, (i * H) / 9, W, H / 9) : "")).join("");
    case "waves": {
      const wave = (y: number) => `M0 ${y}` + Array.from({ length: 6 }, (_, i) => `q12.5 -10 25 0t25 0`.replace(/^/, i ? "" : "")).join("") + `V${H}H0Z`;
      return base + [0, 1, 2, 3, 4, 5].map((i) => `<path fill="${i % 2 ? c : b}" d="${wave(H / 2 + i * (H / 12))}"/>`).join("");
    }
    case "serrated": return base + `<path fill="${b}" d="M0 0H70${Array.from({ length: 9 }, (_, i) => `L100 ${((i + 0.5) * H) / 9}L70 ${((i + 1) * H) / 9}`).join("")}H0Z"/>`;
    case "sunburst": return base + Array.from({ length: 16 }, (_, i) => {
      const a0 = (i * Math.PI) / 8, a1 = a0 + Math.PI / 16, R = 400;
      return `<path fill="${b}" d="M150 100L${(150 + R * Math.cos(a0)).toFixed(1)} ${(100 + R * Math.sin(a0)).toFixed(1)}L${(150 + R * Math.cos(a1)).toFixed(1)} ${(100 + R * Math.sin(a1)).toFixed(1)}Z"/>`;
    }).join("");
    case "pall": return base + `<path fill="none" stroke="${b}" stroke-width="60" d="M0 0L130 100L0 200M130 100H300"/><path fill="none" stroke="${c}" stroke-width="30" d="M0 0L130 100L0 200M130 100H300"/>`;
    case "checky": return base + Array.from({ length: 30 }, (_, i) => ((i % 6) + Math.floor(i / 6)) % 2 ? rect(b, (i % 6) * 50, Math.floor(i / 6) * 40, 50, 40) : "").join("");
    case "wavyStripe": return base + `<path fill="none" stroke="${b}" stroke-width="40" d="M0 100q37.5 -30 75 0t75 0t75 0t75 0"/>`;
    case "border": return rect(b, 0, 0, W, H) + rect(a, 20, 20, W - 40, H - 40);
  }
}

/** SVG transform placing a 512-box symbol at the layer's centre, size, stretch, rotation and mirror. */
export function layerTransform(l: FlagLayer): string {
  const k = Math.max(1, l.size) / 512, sx = k * Math.max(0.1, l.stretch) * (l.flip ? -1 : 1);
  const n = (v: number) => (Number.isFinite(v) ? +v.toFixed(3) : 0);
  return `translate(${n(l.x)} ${n(l.y)}) rotate(${n(l.rotation)}) scale(${n(sx)} ${n(k)}) translate(-256 -256)`;
}

export const safeColor = (c: string | undefined, fallback = "#ffffff") => color(c, fallback);

function layerSvg(l: FlagLayer): string {
  if (l.image) return isFlagImage(l.image) ? `<image href="${l.image}" width="512" height="512" preserveAspectRatio="none" transform="${layerTransform(l)}"/>` : "";
  const d = emblemPath(l.emblem);
  if (!d) return "";
  return `<path fill="${color(l.color, "#ffffff")}" transform="${layerTransform(l)}" d="${d}"/>`;
}

/** Standalone SVG markup for a design. */
export function flagSvg(design: FlagDesign): string {
  const pattern = PATTERNS.some((p) => p.id === design.pattern) ? design.pattern : "solid";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${FLAG_W}" height="${FLAG_H}" viewBox="0 0 ${FLAG_W} ${FLAG_H}">${patternMarkup(pattern, design.colors)}${design.layers.map(layerSvg).join("")}</svg>`;
}

export const flagDataUrl = (design: FlagDesign) => `data:image/svg+xml,${encodeURIComponent(flagSvg(design))}`;

export function defaultDesign(seedColor = "#1f4e9c"): FlagDesign {
  return { pattern: "tricolorV", colors: [seedColor, "#ffffff", "#d52b1e"], layers: [] };
}

export function newLayer(emblem: string, color = "#f5c542"): FlagLayer {
  return { emblem, x: FLAG_W / 2, y: FLAG_H / 2, size: 90, stretch: 1, rotation: 0, color };
}

export function newImageLayer(image: UploadedFlagImage, wholeFlag = false): FlagLayer {
  return { ...newLayer("image"), image: image.src, stretch: image.aspect,
    size: wholeFlag ? Math.min(FLAG_H, FLAG_W / image.aspect) : Math.min(90, FLAG_W / image.aspect) };
}

export function imageFlagDesign(image: UploadedFlagImage): FlagDesign {
  return { pattern: "solid", colors: ["#ffffff00"], layers: [newImageLayer(image, true)] };
}

/** Colour behind the flag's centre for a pattern, where new symbols are placed. */
function centreColor(design: FlagDesign): string {
  const idx: Partial<Record<PatternId, number>> = { tricolorH: 1, tricolorV: 1, nordic: 1, nordicBordered: 2, cross: 1, saltire: 1, quartered: 0 };
  const defaults = ["#1f4e9c", "#ffffff", "#d52b1e", "#1f8a4c"];
  const i = idx[design.pattern] ?? 0;
  return color(design.colors[i], defaults[i]);
}

/** A symbol colour that stands out against the flag's centre: gold when it contrasts, otherwise white, otherwise near-black. */
export function contrastingSymbolColor(design: FlagDesign): string {
  const lum = (h: string) => {
    const x = h.length === 4 || h.length === 5 ? "#" + [...h.slice(1, 4)].map((ch) => ch + ch).join("") : h;
    const [r, g, b] = [1, 3, 5].map((o) => {
      const v = (parseInt(x.slice(o, o + 2), 16) || 0) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bg = lum(centreColor(design));
  const ratio = (c: string) => { const l = lum(c); return (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05); };
  for (const c of ["#f5c542", "#ffffff"]) if (ratio(c) >= 2.5) return c;
  return "#1b1b1b";
}
