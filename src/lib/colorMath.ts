/** Pure colour conversions used by the in-game colour picker (no DOM). */
export interface Hsv { h: number; s: number; v: number } // h 0–360, s and v 0–1

/** "#ABC", "abc", " #aabbcc " → "#aabbcc"; anything else → null. */
export function normalizeHex(input: string): string | null {
  const t = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(t)) return "#" + [...t].map((c) => c + c).join("");
  if (/^[0-9a-f]{6}$/.test(t)) return "#" + t;
  return null;
}

export function hexToHsv(hex: string): Hsv | null {
  const n = normalizeHex(hex);
  if (!n) return null;
  const r = parseInt(n.slice(1, 3), 16) / 255, g = parseInt(n.slice(3, 5), 16) / 255, b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hh = (((h % 360) + 360) % 360) / 60, ss = clamp01(s), vv = clamp01(v);
  const f = (k: number) => { const kk = (k + hh) % 6; return vv - vv * ss * Math.max(0, Math.min(kk, 4 - kk, 1)); };
  return "#" + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

/** True when dark text/icons read better than light ones on this colour. */
export function prefersDarkInk(hex: string): boolean {
  const n = normalizeHex(hex) ?? "#000000";
  const lin = (i: number) => { const c = parseInt(n.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5) > 0.18;
}

/** Unique valid colours in first-seen order, capped. */
export function uniqueColors(list: readonly (string | undefined)[], max = 16): string[] {
  const out: string[] = [];
  for (const c of list) {
    const n = c ? normalizeHex(c) : null;
    if (n && !out.includes(n)) { out.push(n); if (out.length >= max) break; }
  }
  return out;
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
