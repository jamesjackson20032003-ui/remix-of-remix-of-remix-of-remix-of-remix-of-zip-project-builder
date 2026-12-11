import { describe, expect, it } from "vitest";
import { createGame, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { aiMissiles, applyBlast, exhaustionOf, missileState, stepMissiles } from "./missiles";
import { exhaustedPeace, pickWarTarget, weariness } from "./aiStrategy";
import { CONFIG } from "./config";

const W = 40;
/** Countries 0 and 1 (both computer-run unless noted) splitting a strip of land, at war. */
function game() {
  const h = 10, n = W * h;
  const t: Terrain = {
    w: W, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "x", name: "X", map: { src: "", width: W, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.7, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  s.phase = "play";
  s.empires[1] ??= { ...s.empires[0], id: 1, name: "Foe" } as never;
  s.empires[1] = { ...s.empires[1], isPlayer: false, alive: true, troops: 20000, cells: 200 } as never;
  s.empires[0] = { ...s.empires[0], isPlayer: false, alive: true, troops: 20000, cells: 200 } as never;
  for (let c = 0; c < n; c++) s.owner[c] = c % W >= 20 ? 1 : 0;
  s.capital[0] = 5 * W + 2; s.capital[1] = 5 * W + 35;
  s.wars.set(1, 0);
  s.offensives = []; s.fleets = [];
  return s;
}

describe("strategic missile pace", () => {
  it("each silo fires at most once every 14 seconds", () => {
    expect(CONFIG.missiles.siloFireEvery).toBe(140);
  });

  it("a computer country waits between strikes even with ready silos", () => {
    const s = game(), ms = missileState(s);
    ms.silos = [{ cell: 5 * W + 30, owner: 1, next: 0 }, { cell: 3 * W + 30, owner: 1, next: 0 }];
    aiMissiles(s, 1, () => 0);
    const first = ms.inFlight.filter((m) => m.owner === 1).length;
    expect(first).toBeGreaterThan(0);
    for (const x of ms.silos) x.next = 0; // silos ready again
    s.tick += CONFIG.missiles.ai.strikeGapTicks - 1;
    aiMissiles(s, 1, () => 0);
    expect(ms.inFlight.filter((m) => m.owner === 1).length).toBe(first);
    s.tick += 1;
    aiMissiles(s, 1, () => 0);
    expect(ms.inFlight.filter((m) => m.owner === 1).length).toBeGreaterThan(first);
  });

  it("conventional craters expire at the configured twenty-second boundary", () => {
    const s = game(), ms = missileState(s);
    ms.craters = [{ cell: 30, x: 30.5, y: 0.5, radius: 3, owner: 0, tick: 0 }];
    expect(CONFIG.missiles.craterTicks).toBe(200);
    s.tick = 199; stepMissiles(s);
    expect(ms.craters).toHaveLength(1);
    s.tick = 200; stepMissiles(s);
    expect(ms.craters).toHaveLength(0);
  });
});

describe("bombardment wears down war resolve", () => {
  it("a city strike adds exhaustion, shakes divisions and takes their troops out of the real pool", () => {
    const s = game(), city = 5 * W + 30;
    s.capitalAt[city] = 1;
    s.empires[1].troops = 1000; s.empires[1].isPlayer = true; // player countries never auto-rebuild air defense
    s.tokens ??= { divisions: [], garrisons: [], nextId: 1 } as never;
    s.tokens!.divisions.push({ id: 1, empire: 1, cell: city, strength: 500, readiness: 1 } as never);
    applyBlast(s, { id: 9, owner: 0, from: s.capital[0], target: city, launchTick: 0, impactTick: 0 });
    expect(exhaustionOf(s, 1)).toBeCloseTo(CONFIG.missiles.exhaustion.perStrike + CONFIG.missiles.exhaustion.perCity);
    const division = s.tokens!.divisions[0]!;
    expect(division.readiness).toBeCloseTo(1 - CONFIG.missiles.exhaustion.readinessHit);
    // A division caught on the impact cell loses 85% of its strength, and those soldiers leave the army for good.
    expect(division.strength).toBeCloseTo(500 * 0.15, 6);
    expect(s.empires[1].troops).toBe(1000 - 500 * 0.85);
  });

  it("an exhausted country sues for peace after 30 seconds of war, not before", () => {
    const s = game();
    missileState(s).exhaustion = new Map([[1, 50]]);
    s.tick = 299;
    expect(exhaustedPeace(s, 1)).toBe(-1);
    s.tick = 300;
    expect(exhaustedPeace(s, 1)).toBe(0);
  });

  it("a country below 40 exhaustion does not sue for peace", () => {
    const s = game();
    missileState(s).exhaustion = new Map([[1, 39]]);
    s.tick = 5000;
    expect(exhaustedPeace(s, 1)).toBe(-1);
  });

  it("never sues for peace with the player", () => {
    const s = game();
    s.empires[0].isPlayer = true;
    missileState(s).exhaustion = new Map([[1, 100]]);
    s.tick = 5000;
    expect(exhaustedPeace(s, 1)).toBe(-1);
  });

  it("full exhaustion cuts the war-weariness wait by 75% and raises the peace chance 5x", () => {
    const s = game();
    expect(weariness(s, 0, 1)).toEqual({ grace: 1800, chance: CONFIG.peaceChancePerTick });
    missileState(s).exhaustion = new Map([[1, 100]]);
    const wr = weariness(s, 0, 1);
    expect(wr.grace).toBeCloseTo(450);
    expect(wr.chance).toBeCloseTo(CONFIG.peaceChancePerTick * 5);
  });

  it("exhaustion fades over time", () => {
    const s = game();
    missileState(s).exhaustion = new Map([[1, 1]]);
    missileState(s).inFlight = [];
    s.wars.clear(); // no fresh strikes while we watch the old exhaustion fade
    for (let i = 0; i < 101; i++) tick(s);
    expect(exhaustionOf(s, 1)).toBe(0);
  });

  it("a truce after a negotiated peace stops an immediate re-declaration", () => {
    const s = game();
    s.wars.clear();
    s.empires[1].troops = 100000; s.empires[0].troops = 1000;
    s.truces = new Map([[1, s.tick + 900]]);
    expect(pickWarTarget(s, 1, [0], () => 0)).toBeNull();
    s.tick += 900;
    expect(pickWarTarget(s, 1, [0], () => 0)?.foe).toBe(0);
  });
});
