import { describe, expect, it } from "vitest";
import { hexToRgb, recolorEmpire, renameEmpire, rgbToHex } from "./customize";

const fake = () => ({ empires: [{ alive: true, name: "Old", color: [1, 2, 3] }, { alive: false, name: "Dead", color: [0, 0, 0] }], flow: { revision: 0 } }) as never;

describe("customize", () => {
  it("formats fractional puppet colours as valid colour-picker values", () => {
    expect(rgbToHex([100.5, 42.8, 199.2])).toBe("#652bc7");
    expect(hexToRgb(rgbToHex([100.5, 42.8, 199.2]))).toEqual([101, 43, 199]);
  });
  it("renames with trimming and a 32-char cap", () => {
    const s = fake() as { empires: { name: string }[] };
    expect(renameEmpire(s as never, 0, "  New   Realm ")).toBeNull();
    expect(s.empires[0].name).toBe("New Realm");
    renameEmpire(s as never, 0, "x".repeat(40));
    expect(s.empires[0].name).toHaveLength(32);
    expect(renameEmpire(s as never, 0, "   ")).toBe("Enter a name");
    expect(renameEmpire(s as never, 1, "Ghost")).toBe("That country is unavailable");
  });
  it("recolors and forces a repaint", () => {
    const s = fake() as { empires: { color: number[] }[]; flow: { revision: number } };
    expect(recolorEmpire(s as never, 0, [10, 20, 30])).toBeNull();
    expect(s.empires[0].color).toEqual([10, 20, 30]);
    expect(s.flow.revision).toBe(1);
    expect(recolorEmpire(s as never, 0, [300, 0, 0])).toBe("Invalid colour");
  });
});
