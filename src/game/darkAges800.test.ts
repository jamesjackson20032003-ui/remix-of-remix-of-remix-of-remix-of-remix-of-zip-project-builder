import { describe, expect, it } from "vitest";
import { capitalStart } from "./capitalStart";
import { DARK_AGES_CAPITALS, DARK_AGES_BOUNDS } from "./darkAges800.data";
import { SCENARIOS } from "./scenarios";
import { createGame, spawnPlayer, currentWars } from "./state";
import { incomeBreakdown, onCityCaptured } from "./treasury";
import type { Terrain } from "./terrain";

describe("Dark Ages capital start", () => {
  const w = 1200, h = 1250;
  const land = new Uint8Array(w * h).fill(1);
  const setup = capitalStart(w, h, land, DARK_AGES_BOUNDS, DARK_AGES_CAPITALS.map((c) => c.realm), DARK_AGES_CAPITALS);
  it("places all 35 on-land capitals without warnings or overlaps", () => {
    expect(setup.warnings).toEqual([]);
    expect(setup.capitals.filter(Boolean)).toHaveLength(35);
    const cells = setup.capitals.flatMap((c) => c ? [c.cell] : []);
    expect(new Set(cells).size).toBe(35);
    for (const c of cells) expect(land[c]).toBe(1);
  });
  it("owns exactly the block and radius and leaves other land neutral", () => {
    let count = 0;
    setup.capitals.forEach((cap, id) => {
      if (!cap) return;
      const cx = cap.cell % w, cy = Math.floor(cap.cell / w);
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const inside = Math.abs(dx) <= 2 && Math.abs(dy) <= 2 || dx * dx + dy * dy <= 16;
        if (inside) { expect(setup.owner[(cy + dy) * w + cx + dx]).toBe(id); count++; }
      }
    });
    expect(setup.owner.filter((c) => c >= 0).length).toBe(count);
    expect(setup.owner[0]).toBe(-1);
  });
  it("skips outside capitals and reports nearby duplicates", () => {
    const loc = DARK_AGES_CAPITALS[0];
    const s = capitalStart(w, h, land, DARK_AGES_BOUNDS, [loc.realm, "duplicate", "outside"], [loc, { ...loc, realm: "duplicate" }, { ...loc, realm: "outside", lon: 100 }]);
    expect(s.warnings).toHaveLength(1); expect(s.capitals.filter(Boolean)).toHaveLength(1);
  });
  it("uses 150 coins, slow income, peace, one city and 60% victory", () => {
    const sc = SCENARIOS.find((s) => s.id === "darkAges800");
    if (!sc) throw new Error("Scenario missing");
    const t: Terrain = { w, h, terrain: land, initialOwner: setup.owner, capitalCities: setup.capitals, importantCities: [], landCount: land.length, waterDist: new Uint16Array(land.length), landDist: new Uint16Array(land.length), river: new Uint8Array(land.length), ford: new Uint8Array(land.length), riverWide: new Uint8Array(land.length), continent: new Int32Array(land.length), continents: [], shore: new Uint8Array(land.length) };
    const g = createGame(t, sc);
    expect(g.treasury.coins.every((c) => c === 150)).toBe(true); expect(sc.winShare).toBe(.6); expect(g.importantCities).toEqual([]);
    expect(spawnPlayer(g, g.capital[0])).toBeNull(); expect(currentWars(g)).toEqual([]);
    expect(incomeBreakdown(g, 0).sources.find((s) => s.name === "Cities")?.perSecond).toBe(6);
    onCityCaptured(g, g.capital[1], 1, 0); expect(g.treasury.coins[1]).toBe(75); expect(g.treasury.coins[0]).toBe(172.5);
  });
});