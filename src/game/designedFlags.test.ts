import { describe, expect, it } from "vitest";
import { designedSvg } from "./designedFlags";
import { DESIGNED_SPECS } from "./designedFlags.data";
import { FULL, isPaddedLibraryFlag, opaqueBounds } from "./flagTrim";
import { OF_ASSET_BASE } from "./openfrontFlags.data";
import { flagLibrary, libraryEntry, pickFlag, resolveFlag } from "./flags";
import { SCENARIOS } from "./scenarios";

describe("flag coverage", () => {
  it("gives every country in every scenario a real or designed flag", () => {
    const missing: string[] = [];
    for (const sc of SCENARIOS) for (const e of sc.empires) {
      if (!resolveFlag(e.name, sc.startDate, { region: sc.map?.source === "usaStates" ? "us" : undefined }).src) missing.push(`${e.name} (${sc.id})`);
    }
    expect(missing).toEqual([]);
  });
  it("draws designed flags at a 3:2 ratio", () => {
    for (const spec of Object.values(DESIGNED_SPECS)) expect(designedSvg(spec)).toContain('viewBox="0 0 150 100"');
  });
  it("uses the Three Kingdoms character banners", () => {
    expect(decodeURIComponent(resolveFlag("Wei", "0220-01-01").src!)).toContain("魏");
  });
  it("offers designed and Wikimedia flags in the picker", () => {
    const lib = flagLibrary();
    expect(lib.some((f) => f.id === "ds:Wei")).toBe(true);
    expect(lib.some((f) => f.id.startsWith("wm:"))).toBe(true);
    const e = { name: "X" } as Parameters<typeof pickFlag>[0];
    expect(pickFlag(e, "ds:Shu Han")).toBe(true);
    expect(libraryEntry("ds:nope")).toBeUndefined();
  });
});

describe("flag trimming", () => {
  it("crops the transparent padding around an inset flag", () => {
    const w = 10, h = 10, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 2; y < 8; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = 255;
    expect(opaqueBounds(d, w, h)).toEqual({ x: 0, y: 0.2, w: 1, h: 0.6 });
  });
  it("leaves full flags untouched", () => {
    expect(opaqueBounds(new Uint8ClampedArray(16 * 4).fill(255), 4, 4)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it("never crops a sparse emblem or non-rectangular shape", () => {
    const w = 60, h = 60, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - 30) ** 2 + (y - 30) ** 2 < 400) d[(y * w + x) * 4 + 3] = 255;
    expect(opaqueBounds(d, w, h)).toBe(FULL);
  });
  it("never crops a tall sliver into a stretched badge", () => {
    const w = 20, h = 20, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 8; x < 12; x++) d[(y * w + x) * 4 + 3] = 255;
    expect(opaqueBounds(d, w, h)).toBe(FULL);
  });
  it("only treats OpenFront library assets as padded", () => {
    expect(isPaddedLibraryFlag(`https://x.app${OF_ASSET_BASE}abc/flag.svg`)).toBe(true);
    expect(isPaddedLibraryFlag("https://upload.wikimedia.org/flag.svg")).toBe(false);
    expect(isPaddedLibraryFlag("data:image/svg+xml;utf8,<svg/>")).toBe(false);
  });
});
