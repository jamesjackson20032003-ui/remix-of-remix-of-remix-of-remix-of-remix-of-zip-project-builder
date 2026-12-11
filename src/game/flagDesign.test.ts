import { describe, expect, it } from "vitest";
import { flagSvg, newLayer, PATTERNS, emblemPath, newImageLayer, imageFlagDesign } from "./flagDesign";
import { ICON_EMBLEMS } from "./flagEmblems.data";

describe("flag designer", () => {
  it("keeps uploaded images as independent movable layers with their original proportions", () => {
    const image = { src: "data:image/png;base64,YWJj", aspect: 2 };
    const layer = newImageLayer(image);
    expect(layer.image).toBe(image.src);
    expect(layer.stretch).toBe(2);
    expect(layer.size).toBe(90);
    expect(layer.x).toBe(150);
    expect(layer.y).toBe(100);
    const design = imageFlagDesign(image);
    expect(design.layers[0]?.size).toBe(150);
    expect(design.layers[0]?.stretch).toBe(2);
    expect(JSON.parse(JSON.stringify(design))).toEqual(design);
  });
  it("places a symbol at its position, size and rotation", () => {
    const svg = flagSvg({ pattern: "tricolorV", colors: ["#002395", "#ffffff", "#ed2939"], layers: [{ ...newLayer("star5", "#ffd700"), x: 60, y: 40, size: 64, rotation: 30 }] });
    expect(svg).toContain('fill="#ffd700"');
    expect(svg).toContain("translate(60 40) rotate(30) scale(0.125 0.125)");
  });

  it("mirroring and width stretch only change the horizontal scale", () => {
    const svg = flagSvg({ pattern: "solid", colors: ["#000000"], layers: [{ ...newLayer("lion"), size: 128, stretch: 2, flip: true }] });
    expect(svg).toContain("scale(-0.5 0.25)");
  });

  it("refuses colour values that could inject markup", () => {
    const svg = flagSvg({ pattern: "solid", colors: ['red"/><script>'], layers: [] });
    expect(svg).not.toContain("<script>");
  });

  it("every pattern renders and the symbol library includes heraldic beasts", () => {
    for (const p of PATTERNS) expect(flagSvg({ pattern: p.id, colors: ["#111111", "#222222", "#333333", "#444444"], layers: [] })).toMatch(/^<svg/);
    for (const id of ["eagle", "lion", "crown", "maple-leaf", "hammer-sickle"]) expect(emblemPath(id)).toBeTruthy();
    expect(ICON_EMBLEMS.length).toBeGreaterThan(40);
  });
});

describe("contrastingSymbolColor", () => {
  it("avoids a white symbol on a white centre stripe", async () => {
    const { contrastingSymbolColor } = await import("./flagDesign");
    expect(contrastingSymbolColor({ pattern: "tricolorV", colors: ["#d4485c", "#ffffff", "#d52b1e"], layers: [] })).toBe("#1b1b1b");
    expect(contrastingSymbolColor({ pattern: "solid", colors: ["#1f4e9c"], layers: [] })).toBe("#f5c542");
  });
});
