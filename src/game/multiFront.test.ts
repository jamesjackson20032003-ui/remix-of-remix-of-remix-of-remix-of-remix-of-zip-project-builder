import { describe, expect, it, afterAll, beforeAll } from "vitest";
import { capture, createGame, godWar, overseasAttack, playerTap, sectorRadius, spectate, tick } from "./state";
import { LAND, SEA, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { LEADERS } from "./leaders";
import { flankUnits } from "./tokens";
import { CONFIG } from "./config";

const assaultMin = LEADERS.assaultMin;
beforeAll(() => { LEADERS.assaultMin = Infinity; });
afterAll(() => { LEADERS.assaultMin = assaultMin; });

const W = 60, H = 40, at = (x: number, y: number) => y * W + x;

/** You hold the west, the enemy the east; they share a long land border and a southern sea. */
function fixture() {
  const n = W * H;
  const terrain = new Uint8Array(n).fill(LAND), owner = new Int16Array(n), shore = new Uint8Array(n), continent = new Int32Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    owner[c] = x < 30 ? 0 : 1;
    if (y >= 34) { terrain[c] = SEA; owner[c] = -1; continent[c] = -1; }
    if (y === 33) shore[c] = 1;
  }
  const t: Terrain = { w: W, h: H, terrain, initialOwner: owner, playable: Uint8Array.from(terrain, (v) => Number(v === LAND)),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n),
    riverWide: new Uint8Array(n), shore, continent, continents: [{ id: 0, size: 34 * W }], landCount: 34 * W };
  const sc: Scenario = { id: "multi-front-test", name: "Multi-front test", map: { src: "", width: W, height: H },
    player: { name: "You", color: "#555555" }, empires: ["Origin", "Enemy"].map((name) => ({ name, color: "#4488aa", personality: { aggression: 0, expandBias: 0, naval: 0 } })),
    alliances: [], winShare: 1, aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500 };
  const s = createGame(t, sc);
  s.combatMode = "fronts";
  spectate(s);
  s.empires[0]!.isPlayer = true;
  s.empires.forEach((e) => { e.troops = 20000; e.nextThink = 99999; });
  godWar(s, 0, 1);
  s.offensives = []; s.fleets = [];
  return s;
}
const mine = (s: ReturnType<typeof fixture>) => s.offensives.filter((o) => o.from === 0 && o.target === 1);

describe("several fronts against one country", () => {
  it("opens a separate front at each chosen spot and reinforces a nearby one", () => {
    const s = fixture();
    playerTap(s, at(35, 3), 0.2, undefined, "spot");
    playerTap(s, at(35, 30), 0.2, undefined, "spot");
    expect(mine(s)).toHaveLength(2);
    const before = mine(s)[0]!.troops;
    playerTap(s, at(34, 4), 0.2, undefined, "spot");
    expect(mine(s)).toHaveLength(2);
    expect(mine(s)[0]!.troops).toBeGreaterThan(before);
  });
  it("keeps each local front fighting only around its own spot", () => {
    const s = fixture();
    playerTap(s, at(35, 3), 0.2, undefined, "spot");
    playerTap(s, at(35, 30), 0.2, undefined, "spot");
    for (let i = 0; i < 5; i++) tick(s);
    const r = sectorRadius(s) + 1;
    expect(mine(s)).toHaveLength(2);
    for (const o of mine(s)) for (const f of o.fronts) for (const c of f.cells)
      expect(Math.hypot((c % W) + 0.5 - o.sector!.x, Math.floor(c / W) + 0.5 - o.sector!.y)).toBeLessThanOrEqual(r);
    expect(mine(s)[0]!.sector!.y).toBeLessThan(15);
    expect(mine(s)[1]!.sector!.y).toBeGreaterThan(20);
  });
  it("still attacks along the whole border by default", () => {
    const s = fixture();
    playerTap(s, at(35, 3), 0.2);
    playerTap(s, at(35, 30), 0.2);
    expect(mine(s)).toHaveLength(1);
    expect(mine(s)[0]!.sector).toBeUndefined();
  });
});

describe("coastal landings", () => {
  it("sails to a chosen enemy coast despite a shared land border, several convoys at once", () => {
    const s = fixture();
    expect(playerTap(s, at(40, 32), 0.2, undefined, "sea")).toContain("Boats sail");
    expect(playerTap(s, at(56, 32), 0.2, undefined, "sea")).toContain("Boats sail");
    expect(s.fleets).toHaveLength(2);
    expect(playerTap(s, at(56, 31), 0.2, undefined, "sea")).toBe("A ship is already sailing there");
    expect(overseasAttack(s, 0, at(45, 32), 100)).toBe("A ship is already sailing there");
  });
  it("lands as its own front, separate from the land war", () => {
    const s = fixture();
    playerTap(s, at(35, 3), 0.2, undefined, "spot");
    playerTap(s, at(56, 32), 0.3, undefined, "sea");
    for (let i = 0; i < 40 && s.fleets.length; i++) tick(s);
    expect(s.fleets).toHaveLength(0);
    const landing = mine(s).find((o) => (o.sector?.x ?? 0) > 45);
    expect(landing?.sector?.x).toBeGreaterThan(45);
    expect(mine(s).some((o) => (o.sector?.y ?? 99) < 15)).toBe(true);
  });
});

describe("front sizes and bots", () => {
  it("sends 15 divisions on the first front and 5 on each later one", () => {
    const s = fixture();
    s.combatMode = "tokens";
    playerTap(s, at(35, 3), 0.2);
    playerTap(s, at(35, 30), 0.2, undefined, "spot");
    expect(mine(s)).toHaveLength(2);
    for (let i = 0; i < 3; i++) tick(s);
    const units = (id: number) => s.tokens!.divisions.filter((d) => d.army === id).length;
    expect(units(mine(s)[0]!.id)).toBe(15);
    expect(units(mine(s)[1]!.id)).toBe(5);
  });
  it("never lets a bot open a second front", () => {
    const s = fixture();
    s.empires[0]!.isPlayer = false;
    playerTap(s, at(35, 3), 0.2, undefined, "spot");
    playerTap(s, at(35, 30), 0.2, undefined, "spot");
    expect(mine(s)).toHaveLength(1);
    expect(mine(s)[0]!.sector).toBeUndefined();
  });
});

describe("late-game upkeep", () => {
  it("bot-against-bot armies field a third of the divisions", () => {
    const o = { id: 7 } as Parameters<typeof flankUnits>[0];
    expect(flankUnits(o, 7)).toBe(CONFIG.tokens.unitsPerArmy);
    expect(flankUnits(o, 7, true)).toBe(Math.round(CONFIG.tokens.unitsPerArmy / 3));
  });
  it("a lone enemy cell ringed by a country at war with it is absorbed in Divisions", () => {
    const s = fixture();
    s.combatMode = "tokens";
    const c = at(10, 10);
    capture(s, c, 1);
    expect(s.owner[c]).toBe(1);
    for (let i = 0; i < 9; i++) tick(s);
    expect(s.owner[c]).toBe(0);
  });
});
