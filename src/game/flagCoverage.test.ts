import { describe, expect, it } from "vitest";
import { resolveFlag } from "./flags";
import { WIKI_FLAGS } from "./flags.data";

describe("Wikimedia flag catalogue", () => {
  it("uses catalogued era flags for countries without curated artwork", () => {
    expect(resolveFlag("Venice", "1500-01-01").key).toBe("wm_Flag_of_the_Serene_Republic_of_Venice");
    expect(resolveFlag("Papal States", "1810-01-01").key).toBe("wm_Flag_of_the_Papal_States_1803_1825");
  });
  it("never applies a catalogued flag outside its dated range", () => {
    expect(resolveFlag("Papal States", "1900-01-01").src).toBeNull();
  });
  it("only references assets that resolve", () => {
    for (const [name, ranges] of Object.entries(WIKI_FLAGS)) {
      const [a] = ranges[0];
      expect(resolveFlag(name, `${String(Math.max(a, 1)).padStart(4, "0")}-06-01`).src, name).toBeTruthy();
    }
  });
});
