import { describe, expect, it } from "vitest";
import { createGame, isAtWar, launch, sameRealm, setCombatMode, tick } from "./state";
import { marchPath } from "./tokens";
import { flowStep } from "./flow";
import { liberatePuppet, makePuppet } from "./warfare";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

// Layout: puppet (1) | overlord (0) | enemy (2). The puppet never touches the enemy directly.
function realm() {
  const w = 39, h = 12, n = w * h;
  const side = (c: number) => (c % w < 13 ? 1 : c % w < 26 ? 0 : 2);
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => side(c)),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "puppet-test", name: "Puppet test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B", "C"].map((name) => ({ name, color: "#884422", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true;
  for (let c = 0; c < n; c++) s.owner[c] = side(c);
  for (const e of s.empires) { e.troops = 5000; e.nextThink = 999999; e.cells = s.owner.filter((o) => o === e.id).length; }
  s.capitalAt.fill(-1); s.importantAt.fill(-1); s.culturesOn = false;
  return s;
}

describe("puppet realms", () => {
  it("puppet and overlord count as one realm", () => {
    const s = realm();
    makePuppet(s, 0, 1);
    expect(sameRealm(s, 0, 1)).toBe(true);
    expect(sameRealm(s, 1, 2)).toBe(false);
    expect(s.events.filter((e) => e.type === "capitulation")).toHaveLength(1);
  });

  it("puppet divisions march through overlord land to the overlord's front", () => {
    const s = realm();
    makePuppet(s, 0, 1);
    const start = 6 * 39 + 2, goal = 6 * 39 + 25; // puppet land -> overlord border with the enemy
    const path = marchPath(s, start, goal, { rough: 0, flank: 0, jitter: 0 }, 1);
    expect(path[path.length - 1]).toBe(goal);
  });

  it("puppet armies fight on the overlord's border instead of sailing away", () => {
    const s = realm();
    setCombatMode(s, "fronts");
    makePuppet(s, 0, 1);
    launch(s, 1, 2, 1000);
    expect(s.fleets).toHaveLength(0);
    const army = s.offensives.find((o) => o.from === 1 && o.target === 2);
    expect(army).toBeDefined();
    tick(s);
    expect(s.offensives.find((o) => o.from === 1 && o.target === 2)?.fronts.length ?? 0).toBeGreaterThan(0);
  });

  it("a freed puppet makes peace with its overlord's enemies and is not handed to the conqueror", () => {
    const s = realm();
    makePuppet(s, 0, 1);
    s.wars.set(0 * 4096 + 2, s.tick); s.wars.set(1 * 4096 + 2, s.tick);
    makePuppet(s, 2, 0); // the enemy conquers the overlord
    expect(s.overlord?.has(1)).toBe(false);
    expect(isAtWar(s, 1, 2)).toBe(false);
    expect(s.empires[1].name).toBe("B");
  });

  it("an allied liberator returns all the puppet's lost land, even land it holds", () => {
    const s = realm();
    s.allies.add(1 * 4096 + 2);
    makePuppet(s, 0, 1);
    const lost = 6 * 39 + 5, heldByLiberator = 6 * 39 + 6;
    s.owner[lost] = 0; s.owner[heldByLiberator] = 2;
    liberatePuppet(s, 1, 2);
    expect(s.owner[lost]).toBe(1);
    expect(s.owner[heldByLiberator]).toBe(1);
  });

  it("in Flow, puppet troops take enemy land for the overlord along its border", () => {
    const s = realm();
    setCombatMode(s, "flow");
    makePuppet(s, 0, 1);
    s.empires[0].isPlayer = false;
    launch(s, 0, 2, 1000); launch(s, 1, 2, 1000);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) { flowStep(s, rnd); tick(s); }
    expect(s.owner.filter((o, c) => o === 1 && c % 39 >= 26).length).toBe(0);
    expect(s.owner.filter((o, c) => o === 0 && c % 39 >= 26).length).toBeGreaterThan(0);
  });
});
