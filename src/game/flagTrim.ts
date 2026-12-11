// Some OpenFront library flags are square SVGs with the real rectangular flag inset in transparent
// padding. Only those are trimmed to their opaque bounds; every other flag keeps its own geometry so
// non-rectangular or transparent designs (emblems, pennants, vexilloids) are never cropped or stretched.
import { OF_ASSET_BASE } from "./openfrontFlags.data";

export interface Bounds { x: number; y: number; w: number; h: number } // fractions of the image
const cache = new Map<string, Bounds>();
export const FULL: Bounds = { x: 0, y: 0, w: 1, h: 1 };

/** True for OpenFront library assets, the only source that ships square-padded flags. */
export function isPaddedLibraryFlag(src: string): boolean {
  return src.includes(OF_ASSET_BASE);
}

/** Opaque bounds as fractions [0..1] of a single RGBA scan (pure; exported for tests).
 *  Returns FULL unless the opaque area is a solid inset rectangle of flag-like proportions. */
export function opaqueBounds(data: Uint8ClampedArray, width: number, height: number, threshold = 12): Bounds {
  let x0 = width, y0 = height, x1 = -1, y1 = -1, opaque = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] > threshold) { opaque++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return FULL;
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const b = { x: x0 / width, y: y0 / height, w: bw / width, h: bh / height };
  // Ignore tiny trims (anti-aliased edges) so normal flags stay untouched.
  if (b.w > 0.97 && b.h > 0.97) return FULL;
  // A padded library flag is a filled rectangle; sparse shapes (emblems, swallowtails) stay whole.
  if (opaque / (bw * bh) < 0.9) return FULL;
  const aspect = bw / bh;
  if (aspect < 0.8 || aspect > 2.8) return FULL;
  return b;
}

/** Cached opaque bounds of a loaded image; full bounds for non-library flags or unreadable pixels. */
export function flagBounds(img: HTMLImageElement): Bounds {
  const hit = cache.get(img.src);
  if (hit) return hit;
  let b = FULL;
  if (isPaddedLibraryFlag(img.src)) {
    try {
      const scale = 240 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale)), h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true });
      if (x) { x.drawImage(img, 0, 0, w, h); b = opaqueBounds(x.getImageData(0, 0, w, h).data, w, h); }
    } catch { b = FULL; }
  }
  if (cache.size > 2000) cache.clear();
  cache.set(img.src, b);
  return b;
}

/** Trimmed data URL for DOM badges (keeps the cropped aspect ratio), or the original src when
 *  nothing needs trimming — vector flags stay vector. */
export function trimmedSrc(img: HTMLImageElement, targetHeight = 192): string {
  const b = flagBounds(img);
  if (b === FULL) return img.src;
  const sw = img.naturalWidth * b.w, sh = img.naturalHeight * b.h;
  const h = targetHeight, w = Math.round(h * (sw / sh || 1.5));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d");
  if (!x) return img.src;
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  // Draw the whole image scale-to-fit first: SVGs without width/height have no reliable
  // source-rectangle space for a direct cropped draw.
  const full = document.createElement("canvas");
  full.width = Math.max(1, Math.round(w / b.w)); full.height = Math.max(1, Math.round(h / b.h));
  const fx = full.getContext("2d");
  if (!fx) return img.src;
  fx.imageSmoothingQuality = "high";
  fx.drawImage(img, 0, 0, full.width, full.height);
  x.drawImage(full, full.width * b.x, full.height * b.y, full.width * b.w, full.height * b.h, 0, 0, w, h);
  try { return c.toDataURL("image/png"); } catch { return img.src; }
}
