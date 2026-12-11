import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, normalizeHex, prefersDarkInk, uniqueColors } from "./colorMath";

describe("colour picker maths", () => {
  it("accepts short, long and unprefixed hex codes and rejects junk", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex(" c43a31 ")).toBe("#c43a31");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
  });
  it("round-trips every hex colour through hue/saturation/brightness", () => {
    for (const hex of ["#000000", "#ffffff", "#c43a31", "#dd842e", "#0b3d91", "#808080", "#1e7b3a", "#ff00ff"]) {
      expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
    }
  });
  it("maps the picker corners to pure colours", () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe("#00ff00");
    expect(hsvToHex({ h: 240, s: 1, v: 1 })).toBe("#0000ff");
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: 200, s: 0, v: 1 })).toBe("#ffffff");
    expect(hsvToHex({ h: 200, s: 1, v: 0 })).toBe("#000000");
  });
  it("chooses readable ink and de-duplicates colours in use", () => {
    expect(prefersDarkInk("#f2c200")).toBe(true);
    expect(prefersDarkInk("#0b3d91")).toBe(false);
    expect(uniqueColors(["#AABBCC", "#aabbcc", undefined, "nope", "#123"], 2)).toEqual(["#aabbcc", "#112233"]);
  });
});
