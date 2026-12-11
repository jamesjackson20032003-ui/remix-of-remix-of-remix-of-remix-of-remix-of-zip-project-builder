import { describe, expect, it, vi } from "vitest";
import { ensureUniqueColors } from "./uniqueColors";
import type { GameState } from "./state";

describe("ensureUniqueColors", () => {
  it("gives clashing countries distinct colours and keeps them stable", () => {
    const empires = [0, 1, 2].map((id) => ({ id, alive: true, color: [200, 30, 30] }));
    const s = { empires } as unknown as GameState;
    expect(ensureUniqueColors(s)).toBe(2);
    const key = (c: number[]) => c.join(",");
    expect(new Set(empires.map((e) => key(e.color))).size).toBe(3);
    expect(ensureUniqueColors(s)).toBe(0);
  });
  it("skips colour comparisons when unchanged and detects new rebels and recolouring", () => {
    const empires = [0, 1].map((id) => ({ id, alive: true, color: [200, 30, 30] }));
    const s = { empires } as unknown as GameState;
    ensureUniqueColors(s);
    const map = vi.spyOn(empires, "map");
    for (let i = 0; i < 100; i++) expect(ensureUniqueColors(s)).toBe(0);
    expect(map).not.toHaveBeenCalled();
    map.mockRestore();
    empires.push({ id: 2, alive: true, color: [200, 30, 30] });
    expect(ensureUniqueColors(s)).toBe(1);
    const rebel = empires[2];
    if (!rebel) throw new Error("Missing rebel");
    rebel.color = [200, 30, 30];
    expect(ensureUniqueColors(s)).toBe(1);
    expect(new Set(empires.map(e => e.color.join(","))).size).toBe(3);
  });
});
