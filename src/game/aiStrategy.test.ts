import { describe, expect, it } from "vitest";
import { createGame } from "./state";
import { CONFIG } from "./config";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { deterrence, peaceTarget, pickWarTarget, pressTarget, pressTargets } from "./aiStrategy";

const key = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);

/** Four countries: 0 is the player, 1..3 are AI. */
function game(troops: number[], aggression = 0.5) {
  const w = 40, h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "ai", name: "AI", map: { src: "", width: w, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.7, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  s.phase = "play";
  for (let i = 0; i < troops.length; i++) {
    s.empires[i] = { ...s.empires[0], id: i, name: `C${i}`, isPlayer: i === 0, alive: true, troops: troops[i], cells: 10,
      personality: { aggression, expandBias: 0, naval: 0 } } as never;
  }
  s.offensives = []; s.fleets = [];
  return s;
}
const noise = () => 0;

describe("AI war declarations", () => {
  it("does not declare war on a stronger country", () => {
    const s = game([0, 1000, 5000]);
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
  });

  it("declares war on a clearly weaker neighbor", () => {
    const s = game([0, 10000, 1000]);
    expect(pickWarTarget(s, 1, [2], noise)?.foe).toBe(2);
  });

  it("counts a foe's allies before attacking it", () => {
    const s = game([0, 10000, 1000, 20000]);
    s.allies.add(key(2, 3));
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
  });

  it("will not open a second front while its current war takes most of its strength", () => {
    const s = game([0, 10000, 500, 8000]);
    s.wars.set(key(1, 3), 0);
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
  });

  it("never fights more than two wars at once", () => {
    const s = game([0, 100000, 100, 100, 100]);
    s.wars.set(key(1, 2), 0); s.wars.set(key(1, 3), 0);
    expect(pickWarTarget(s, 1, [4], noise)).toBeNull();
  });

  it("pounces on a neighbor busy fighting someone else, but not on a quiet one", () => {
    const s = game([0, 4000, 4000, 9000]);
    expect(pickWarTarget(s, 1, [2], noise, true)).toBeNull();
    s.wars.set(key(2, 3), 0);
    const pick = pickWarTarget(s, 1, [2], noise, true);
    expect(pick?.foe).toBe(2);
    expect(pick!.opportunity).toBeGreaterThan(0.5);
  });
});

describe("AI wars stay between computer countries", () => {
  it("never declares war on the player, however weak", () => {
    const s = game([10, 100000, 50000]);
    expect(pickWarTarget(s, 1, [0], noise)).toBeNull();
    expect(pickWarTarget(s, 1, [0, 2], noise)?.foe).toBe(2);
  });

  it("never pounces on the player either", () => {
    const s = game([10, 100000, 50000, 90000]);
    s.wars.set(key(0, 3), 0);
    expect(pickWarTarget(s, 1, [0], noise, true)).toBeNull();
  });

  it("leaves a country alone once two enemies are already on it", () => {
    const s = game([0, 100000, 500, 1000, 1000]);
    s.wars.set(key(2, 3), 0); s.wars.set(key(2, 4), 0);
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
  });

  it("staggers new AI wars so rivals don't all attack at once", () => {
    const s = game([0, 10000, 1000]);
    s.tick = 500; s.lastAiWar = 480;
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
    s.lastAiWar = 500 - CONFIG.aiStrategy.warGapTicks;
    expect(pickWarTarget(s, 1, [2], noise)?.foe).toBe(2);
  });
});

describe("missile deterrence", () => {
  it("each enemy silo and SAM site makes it count as stronger", () => {
    const s = game([0, 1500, 1000]);
    s.missiles = { inFlight: [], craters: [], nextId: 1, lastLaunch: new Map(),
      silos: [0, 1, 2].map((k) => ({ cell: k, owner: 2, next: 0 })), sams: [0, 1, 2, 3].map((k) => ({ cell: 10 + k, owner: 2, next: 0 })) };
    expect(deterrence(s, 2, 1)).toBeCloseTo(1 + 3 * 0.15 + 4 * 0.08);
  });

  it("an armed country is not attacked at odds that would tempt an attack on an unarmed one", () => {
    const s = game([0, 1500, 1000]);
    expect(pickWarTarget(s, 1, [2], noise)?.foe).toBe(2);
    s.missiles = { inFlight: [], craters: [], nextId: 1, lastLaunch: new Map(),
      silos: [0, 1, 2].map((k) => ({ cell: k, owner: 2, next: 0 })), sams: [0, 1, 2, 3].map((k) => ({ cell: 10 + k, owner: 2, next: 0 })) };
    expect(pickWarTarget(s, 1, [2], noise)).toBeNull();
  });
});

describe("AI separate peace", () => {
  it("an overstretched AI makes peace with its strongest non-player enemy", () => {
    const s = game([0, 3000, 4000, 2000]);
    s.wars.set(key(1, 2), 0); s.wars.set(key(1, 3), 0);
    s.tick = 1000;
    expect(peaceTarget(s, 1)).toBe(2);
  });

  it("does not sue for peace with the player, nor early in a war", () => {
    const s = game([6000, 3000, 2000]);
    s.wars.set(key(1, 0), 0); s.wars.set(key(1, 2), 900);
    s.tick = 1000;
    expect(peaceTarget(s, 1)).toBe(-1);
  });
});

describe("AI fights the player like a rival", () => {
  it("may declare war on a weak player after the 600-tick grace", () => {
    const s = game([1000, 10000]);
    s.tick = 599;
    expect(pickWarTarget(s, 1, [0], noise)).toBeNull();
    s.tick = 600;
    expect(pickWarTarget(s, 1, [0], noise)?.foe).toBe(0);
  });
  it("counter-attacks a player who declared war on it", () => {
    const s = game([1000, 5000]);
    s.wars.set(key(0, 1), 0);
    expect(pressTarget(s, 1, [0])).toEqual({ foe: 0, reinforce: false });
  });
  it("reinforces an offensive that fell below 25% of its reserve", () => {
    const s = game([1000, 4000]);
    s.wars.set(key(0, 1), 0);
    s.offensives = [{ from: 1, target: 0, troops: 900 } as never];
    expect(pressTarget(s, 1, [0])).toEqual({ foe: 0, reinforce: true });
    s.offensives = [{ from: 1, target: 0, troops: 1100 } as never];
    expect(pressTarget(s, 1, [0])).toBeNull();
  });
  it("does not press a neighbor it is at peace with", () => {
    const s = game([1000, 5000, 1000]);
    expect(pressTarget(s, 1, [0, 2])).toBeNull();
  });
});

describe("multi-front pressing", () => {
  it("presses every bordering war enemy at once, not just one", () => {
    const s = game([1000, 8000, 1000]);
    s.wars.set(key(0, 1), 0); s.wars.set(key(1, 2), 0);
    expect(pressTargets(s, 1, [0, 2]).map((p) => p.foe).sort()).toEqual([0, 2]);
  });
  it("skips a front whose offensive is already strong enough", () => {
    const s = game([1000, 8000, 1000]);
    s.wars.set(key(0, 1), 0); s.wars.set(key(1, 2), 0);
    s.offensives = [{ from: 1, target: 2, troops: 5000 } as never];
    expect(pressTargets(s, 1, [0, 2]).map((p) => p.foe)).toEqual([0]);
  });
});
