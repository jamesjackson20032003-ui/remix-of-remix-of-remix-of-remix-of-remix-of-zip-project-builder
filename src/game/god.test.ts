import { describe, expect, it } from "vitest";
import { createGame } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { godAnnex, godPaint, godTroops, godCoins } from "./god";

function game() {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "g", name: "G", map: { src: "", width: w, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.9, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  s.phase = "play";
  for (let i = 0; i < 3; i++) s.empires[i] = { ...s.empires[0], id: i, name: `C${i}`, isPlayer: i === 0, alive: true, troops: 100, cells: 100, personality: { aggression: 0, expandBias: 0, naval: 0 } } as never;
  for (let c = 0; c < n; c++) s.owner[c] = Math.floor((c % w) / 10);
  s.offensives = []; s.fleets = [];
  return s;
}

describe("god mode powers", () => {
  it("annexing gives all of the second country's land to the first", () => {
    const s = game();
    godAnnex(s, 0, 1);
    expect(s.owner.some((o) => o === 1)).toBe(false);
    expect(s.empires[1]!.alive).toBe(false);
  });
  it("painting gives land under the brush to the chosen country", () => {
    const s = game();
    const n = godPaint(s, 5 * 30 + 15, 2, 1);
    expect(n).toBeGreaterThan(0);
    expect(s.owner[5 * 30 + 15]).toBe(2);
  });
  it("troops never go negative and bankrupt empties the treasury", () => {
    const s = game();
    godTroops(s, 1, -1e9);
    expect(s.empires[1]!.troops).toBe(0);
    godCoins(s, 1, 500); godCoins(s, 1, null);
    expect(s.treasury.coins[1]).toBe(0);
  });
});
