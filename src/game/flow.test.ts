import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { flowCleanup, flowFlipChance, flowStep, flowStepsPerSecond, rebuildFlowBorder, stepFlowSupply } from "./flow";
import { allocateAttack, attackFund, enemyFlipCost, ensure, stepTreasury } from "./treasury";
import { capture, createGame, godPeace, godWar, playerTap, setCombatMode, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

function randomSource(seed = 42) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
/** Pin the sim's internal Math.random draws (crumble cell picks, AI think timers) so a test can assert exact cells. */
function withSeededGlobalRandom<T>(seed: number, body: () => T): T {
  const real = Math.random, seeded = randomSource(seed);
  Math.random = seeded;
  try { return body(); } finally { Math.random = real; }
}
function fixture() {
  const w = 20, h = 12, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < 8 ? 0 : c % w < 16 ? 1 : -1),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "flow-test", name: "Flow test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true;
  for (const e of s.empires) { e.troops = e.cells * 10; e.nextThink = 999999; e.reserveShare = 0; }
  s.capitalAt.fill(-1); s.importantAt.fill(-1); rebuildFlowBorder(s);
  return s;
}
describe("Flow combat", () => {
  it("Fronts cleanup absorbs isolated cells but keeps cells with friendly support", () => {
    const s = fixture(); s.combatMode = "fronts"; s.tick = 1; s.culturesOn = false;
    capture(s, 105, 1); capture(s, 65, 1); capture(s, 66, 1);
    const expected = s.owner.slice(); expected[105] = 0;
    tick(s);
    expect(s.owner).toEqual(expected);
  });
  it("Fronts cleanup does not mistake the previous row for friendly support", () => {
    const s = fixture(); s.combatMode = "fronts"; s.tick = 1; s.culturesOn = false;
    capture(s, 100, 1); capture(s, 99, 1);
    tick(s);
    expect(s.owner[100]).toBe(0);
    expect(s.owner[99]).toBe(1);
  });
  it("keeps ownership, armies and border indexes consistent through a ten-minute Flow game", () => {
    const s = fixture(), random = randomSource(2026);
    s.culturesOn = false; godWar(s, 0, 1);
    const initial = Array.from(s.owner);
    for (let k = 0; k < 6000; k++) {
      tick(s); flowStep(s, random); flowStep(s, random);
      if (k % 100) continue;
      const counts = new Int32Array(s.empires.length);
      for (const owner of s.owner) if (owner >= 0) counts[owner]++;
      for (const e of s.empires) {
        expect(Number.isFinite(e.troops)).toBe(true); expect(e.troops).toBeGreaterThanOrEqual(0);
        expect(e.cells).toBe(counts[e.id]); if (!e.alive) expect(counts[e.id]).toBe(0);
      }
      const border = Array.from(s.flow.border.slice(0, s.flow.count));
      expect(new Set(border).size).toBe(border.length);
      for (let i = 0; i < border.length; i++) expect(s.flow.positions[border[i]]).toBe(i);
    }
    expect(s.tick).toBe(6000); expect(Array.from(s.owner)).not.toEqual(initial);
  });
  it("defaults to Flow and samples at the reference density", () => { const s = fixture(); expect(s.combatMode).toBe("flow"); expect(CONFIG.flowSampleRate).toBe(0.5); });
  it("never flips peaceful countries, but expands unclaimed borders", () => {
    const s = fixture(), random = randomSource();
    for (let k = 0; k < 30; k++) flowStep(s, random);
    expect(s.empires[0].cells).toBe(96);
    expect(s.empires[1].cells).toBeGreaterThan(96);
    for (let y = 0; y < 12; y++) expect(s.owner[y * 20 + 7]).toBe(0);
  });
  it("captures only adjacent passable targets and keeps the border index consistent", () => {
    const s = fixture(); godWar(s, 0, 1);
    for (let k = 0; k < 30; k++) {
      flowStep(s, randomSource(k), 1);
      const border = Array.from(s.flow.border.slice(0, s.flow.count));
      expect(new Set(border).size).toBe(border.length);
      for (let i = 0; i < border.length; i++) expect(s.flow.positions[border[i]]).toBe(i);
    }
    s.t.river.fill(1); s.t.ford.fill(0); rebuildFlowBorder(s);
    const owner = Array.from(s.owner); flowStep(s, randomSource()); expect(Array.from(s.owner)).toEqual(owner);
  });
  it("larger empires get a greater flip chance at equal density", () => {
    const s = fixture(); godWar(s, 0, 1); allocateAttack(s, 0, 1, 0.1); allocateAttack(s, 1, 0, 0.5);
    const before = flowFlipChance(s, 0, 1, 107, 108);
    s.empires[0].cells *= 3; s.empires[0].troops *= 3;
    expect(flowFlipChance(s, 0, 1, 107, 108)).toBeGreaterThan(before);
  });
  it("halves river-edge probability unless there is a ford", () => {
    const s = fixture(); godWar(s, 0, 1); allocateAttack(s, 0, 1, 0.5);
    const normal = flowFlipChance(s, 0, 1, 107, 108);
    s.t.river[108] = 1;
    expect(flowFlipChance(s, 0, 1, 107, 108)).toBeCloseTo(normal * 0.5);
    s.t.ford[108] = 1;
    expect(flowFlipChance(s, 0, 1, 107, 108)).toBeCloseTo(normal);
  });
  it("zero-troop empires cannot flip even with a successful random draw", () => {
    const s = fixture(); godWar(s, 0, 1); s.empires.forEach((e) => e.troops = 0);
    const owner = Array.from(s.owner); flowStep(s, randomSource()); expect(Array.from(s.owner)).toEqual(owner);
    expect(flowFlipChance(s, 0, 1, 107, 108)).toBe(0);
  });
  it("charges neutral and defended cells their specified coin costs", () => withSeededGlobalRandom(7, () => {
    const s = fixture(); ensure(s); const before = s.treasury.coins[1];
    const sourceIndex = s.flow.positions[115]; let draw = 0;
    flowStep(s, () => [ (sourceIndex + 0.1) / s.flow.count, 0.3, 0 ][draw++ % 3], 1);
    expect(s.owner[116]).toBe(1); expect(s.treasury.coins[1]).toBeCloseTo(before - CONFIG.treasury.neutralCost);
    const d = fixture(); godWar(d, 0, 1); allocateAttack(d, 0, 1, 0.5); d.treasury.defense.set(1 * 4096 + 0, 120);
    rebuildFlowBorder(d); stepTreasury(d); // border counts
    const fund = attackFund(d, 0, 1), cost = enemyFlipCost(d, 0, 1);
    const index = d.flow.positions[107]; draw = 0;
    flowStep(d, () => [(index + 0.1) / d.flow.count, 0.3, 0][draw++ % 3], 1);
    expect(d.owner[108]).toBe(0); expect(attackFund(d, 0, 1)).toBeCloseTo(fund - cost);
  }));
  it("cleans isolated enemy cells but respects peace and cities", () => {
    const s = fixture(); capture(s, 105, 1); godWar(s, 0, 1);
    expect(flowCleanup(s)).toBe(1); expect(s.owner[105]).toBe(0);
    capture(s, 105, 1); godPeace(s, 0, 1); flowCleanup(s); expect(s.owner[105]).toBe(1);
    godWar(s, 0, 1); s.capitalAt[105] = 1; flowCleanup(s); expect(s.owner[105]).toBe(1);
  });
  it("scales pace and speed linearly", () => {
    expect(flowStepsPerSecond("Calm")).toBe(30); expect(flowStepsPerSecond("Steady")).toBe(60);
    expect(flowStepsPerSecond("Brisk")).toBe(120); expect(flowStepsPerSecond("Frantic")).toBe(240);
    expect(flowStepsPerSecond("Steady", 0.5)).toBe(30); expect(flowStepsPerSecond("Steady", 8)).toBe(480);
  });
  it("cut-off land never bleeds troops or surrenders (no encirclement)", () => {
    const s = fixture(); godWar(s, 0, 1); capture(s, 105, 1);
    const troops = s.empires[1].troops;
    for (let k = 0; k < 200; k++) stepFlowSupply(s);
    expect(s.empires[1].troops).toBe(troops);
    expect(s.owner[105]).toBe(1);
  });
  it("requires war before a player push and stops on peace", () => {
    const s = fixture(); s.empires[0].isPlayer = true;
    playerTap(s, 108, 0.5); expect(s.flow.target).toBeNull();
    godWar(s, 0, 1); s.flow.target = null; playerTap(s, 108, 0.5); expect(s.flow.target).toBe(1);
    godPeace(s, 0, 1); expect(s.flow.target).toBeNull();
  });
  it("preserves diplomacy and troops when switching engines", () => {
    const s = fixture(); godWar(s, 0, 1); const troops = s.empires.reduce((n, e) => n + e.troops, 0);
    setCombatMode(s, "fronts"); expect(s.offensives.length).toBeGreaterThan(0);
    setCombatMode(s, "flow"); expect(s.offensives).toHaveLength(0);
    expect(s.empires.reduce((n, e) => n + e.troops, 0)).toBeCloseTo(troops);
  });
});