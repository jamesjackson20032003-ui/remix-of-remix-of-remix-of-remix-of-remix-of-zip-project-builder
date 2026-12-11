import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { rebuildFlowBorder, flowStep } from "./flow";
import { capture, createGame, godWar, godPeace, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { allocateAttack, attackFund, capitulate, cityBonus, incomeBreakdown, isCrumbling, solvency, warDrag, defenseFund, buildBank, stepTreasury } from "./treasury";

function rnd(seed = 7) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
function game() {
  const w = 20, h = 12, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < 10 ? 0 : 1),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "t", name: "t", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true; s.culturesOn = false;
  for (const e of s.empires) e.nextThink = 1e9;
  s.capitalAt.fill(-1); s.importantAt.fill(-1); s.capital.fill(-1); rebuildFlowBorder(s);
  tick(s);
  return s;
}
const T = CONFIG.treasury;

describe("treasury economy", () => {
  it("charges exactly 20,000 coins for each bank and refuses an unfunded purchase", () => {
    const s = game(); s.treasury.coins[0] = 40_000;
    expect(buildBank(s, 0)).toBe(1); expect(s.treasury.coins[0]).toBe(20_000);
    expect(buildBank(s, 0)).toBe(2); expect(s.treasury.coins[0]).toBe(0);
    expect(buildBank(s, 0)).toBe("Need 20,000 coins"); expect(s.empires[0].banks).toBe(2);
  });
  it("pays an additional 500 coins per bank each economy tick in every combat mode", () => {
    for (const mode of ["flow", "fronts", "tokens"] as const) {
      const s = game(); s.combatMode = mode; s.treasury.coins[0] = 40_000;
      buildBank(s, 0); buildBank(s, 0); s.treasury.coins[0] = 100_000;
      s.treasury.fatigue[0] = 100_000;
      stepTreasury(s); expect(s.treasury.coins[0]).toBe(101_000);
      stepTreasury(s); expect(s.treasury.coins[0]).toBe(102_000);
    }
  });
  it("income follows the formula with city bonus and war drag", () => {
    const s = game();
    const inc = incomeBreakdown(s, 0);
    expect(inc.total).toBeCloseTo(120 * T.landIncome);
    expect(cityBonus(5)).toBeCloseTo(1.3); expect(cityBonus(50)).toBeCloseTo(1 + 0.06 * 20);
    expect(warDrag(0)).toBe(1); expect(warDrag(240)).toBeCloseTo(0.5); expect(warDrag(480)).toBe(0);
    expect(inc.cap).toBe(300 + 120 * 3);
    expect(s.treasury.coins[0]).toBeGreaterThanOrEqual(100 + 120 * 0.5);
  });
  it("war fatigue reaches zero income after 480 seconds", () => {
    const s = game(); godWar(s, 0, 1); s.empires[0].isPlayer = true; // players never auto-peace
    for (let k = 0; k < 480 * CONFIG.ticksPerSec; k++) tick(s);
    expect(incomeBreakdown(s, 0).warDrag).toBe(0);
  });
  it("spends attack funds per flip and stops a push at zero; peace refunds", () => {
    const s = game(); godWar(s, 0, 1); s.empires[0].nextThink = 1e9;
    for (let k = 0; k < 10; k++) tick(s);
    const coins = allocateAttack(s, 0, 1, 1); expect(coins).toBeGreaterThan(0);
    const before = attackFund(s, 0, 1);
    for (let k = 0; k < 40; k++) flowStep(s, rnd(k));
    expect(attackFund(s, 0, 1)).toBeLessThan(before);
    s.treasury.attack.set(0 * 4096 + 1, 0); s.treasury.coins[1] = 0;
    const owner = Array.from(s.owner); s.treasury.attack.set(1 * 4096 + 0, 0);
    flowStep(s, rnd()); // cleanup may still run; no funded flips
    expect(s.owner.filter((o, i) => o !== owner[i]).length).toBeLessThanOrEqual(2);
    s.treasury.attack.set(1, 50); godPeace(s, 0, 1); tick(s);
    expect(attackFund(s, 0, 1)).toBe(0); expect(defenseFund(s, 1, 0)).toBe(0);
  });
  it("crumbles when insolvent at war and capitulates", () => {
    const s = game(); godWar(s, 0, 1);
    s.treasury.coins[1] = 0;
    expect(solvency(s, 1)).toBe(0); expect(isCrumbling(s, 1)).toBe(true);
    const cells = s.empires[1].cells;
    for (let k = 0; k < 2 * CONFIG.ticksPerSec; k++) { s.treasury.coins[1] = 0; s.treasury.coins[0] = 1000; tick(s); }
    expect(s.empires[1].cells).toBeLessThan(cells);
    capitulate(s, 1);
    expect(s.empires[1].alive).toBe(false); expect(s.empires[0].cells).toBe(240);
  });
  it("city capture transfers loot to the captor", () => {
    const s = game(); godWar(s, 0, 1);
    const c = 5 * 20 + 12; s.capitalAt[c] = 1; s.capitalCities[1] = { cell: c, x: 12, y: 5, name: "Paris" };
    s.treasury.coins[1] = 1000; s.treasury.coins[0] = 0;
    capture(s, c, 0);
    expect(s.treasury.coins[0]).toBeCloseTo(150); expect(s.messages.some((m) => m.text.includes("Paris falls to A"))).toBe(true);
  });
  it("is deterministic with a seeded random source", () => {
    const run = () => { const s = game(); godWar(s, 0, 1); allocateAttack(s, 0, 1, 0.5); allocateAttack(s, 1, 0, 0.5); const r = rnd(3); for (let k = 0; k < 50; k++) flowStep(s, r); return Array.from(s.owner); };
    expect(run()).toEqual(run());
  });
});
