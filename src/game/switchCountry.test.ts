import { describe, expect, it } from "vitest";
import { createGame, openWar, isAtWar, tick, spectate } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { switchCountry } from "./switchCountry";

function game() {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "sw", name: "SW", map: { src: "", width: w, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.9, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  s.phase = "play";
  for (let i = 0; i < 3; i++) s.empires[i] = { ...s.empires[0], id: i, name: `C${i}`, isPlayer: i === 0, alive: true, troops: 100 * (i + 1), cells: 100, personality: { aggression: 0, expandBias: 0, naval: 0 } } as never;
  for (let c = 0; c < n; c++) s.owner[c] = Math.floor((c % w) / 10);
  s.offensives = []; s.fleets = [];
  return s;
}

describe("switching country mid-game", () => {
  it("keeps the map and makes the chosen country the player", () => {
    const s = game();
    openWar(s, 1, 2);
    switchCountry(s, 2);
    expect(s.empires[0].name).toBe("C2");
    expect(s.empires[0].isPlayer).toBe(true);
    expect(s.empires[2].name).toBe("C0");
    expect(s.empires[2].isPlayer).toBe(false);
    expect(s.owner[25]).toBe(0); // old C2 land is now slot 0
    expect(s.owner[5]).toBe(2);  // old player land kept by the AI
    expect(s.phase).toBe("play");
    expect(isAtWar(s, 0, 1)).toBe(true); // war follows the country, not the slot
    expect(isAtWar(s, 2, 1)).toBe(false);
    for (let i = 0; i < 5; i++) tick(s);
  });
  it("refuses a dead country", () => {
    const s = game();
    s.empires[1].alive = false;
    expect(switchCountry(s, 1)).toBe("That country has no land left");
    expect(s.empires[0].name).toBe("C0");
  });
  it.each(["flow", "fronts", "tokens"] as const)("keeps %s play running at 70%% and beyond", (mode) => {
    const s = game();
    s.sc.winShare = 0.7;
    s.combatMode = mode;
    s.culturesOn = false;
    for (const e of s.empires) e.nextThink = 999999;
    for (const share of [0.7, 0.9, 1]) {
      const cells = Math.round(s.owner.length * share);
      s.owner.fill(0, 0, cells); s.owner.fill(1, cells);
      s.empires[0].cells = cells;
      s.empires[1].cells = s.owner.length - cells;
      s.empires[1].alive = s.empires[1].cells > 0;
      s.empires[2].cells = 0; s.empires[2].alive = false;
      tick(s);
      expect(s.phase).toBe("play");
    }
    expect(s.tick).toBe(3);
  });
  it("resumes the same world as another living country after defeat", () => {
    const s = game();
    s.owner.fill(1, 0, 10);
    for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === 0) s.owner[c] = 1;
    s.empires[0].cells = 0; s.empires[0].alive = false;
    s.empires[1].cells = 200;
    tick(s);
    expect(s.phase).toBe("lost");
    const before = Array.from(s.owner), day = s.tick;
    expect(switchCountry(s, 2)).toBeNull();
    expect(s.phase).toBe("play");
    expect(s.empires[0].name).toBe("C2");
    expect(Array.from(s.owner)).toEqual(before.map((id) => id === 2 ? 0 : id));
    expect(s.tick).toBe(day);
    tick(s);
    expect(s.tick).toBe(day + 1);
  });
  it("resumes as a spectator after defeat without resetting or granting god mode", () => {
    const s = game();
    for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === 0) s.owner[c] = 1;
    s.empires[0].cells = 0; s.empires[0].alive = false; s.empires[1].cells = 200;
    tick(s);
    expect(s.phase).toBe("lost");
    const before = Array.from(s.owner), day = s.tick;
    spectate(s);
    expect(s.phase).toBe("play");
    expect(s.spectator).toBe(true);
    expect(s.godMode).toBe(false);
    expect(s.empires.every((e) => !e.isPlayer)).toBe(true);
    expect(Array.from(s.owner)).toEqual(before);
    expect(s.tick).toBe(day);
    tick(s);
    expect(s.tick).toBe(day + 1);
    expect(s.phase).toBe("play");
  });
});
