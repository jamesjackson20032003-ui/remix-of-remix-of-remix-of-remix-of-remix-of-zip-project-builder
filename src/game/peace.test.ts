import { describe, expect, it } from "vitest";
import { canInvade, capOf, capture, createGame, currentWars, isAtWar, launch, openWar, setCombatMode, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { makePuppet } from "./warfare";
import { offerPeaceConference, peaceKey, peaceScore, recruitmentReparations, signPeace, termCost } from "./peace";
import { stepTreasury } from "./treasury";
import { switchCountry } from "./switchCountry";
import { applyAction } from "../multiplayer/rules";

function world() {
  const w = 40, h = 10, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => Math.floor((c % w) / 10)), terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "peace-test", name: "Peace test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" }, empires: ["A", "B", "C", "D"].map((name) => ({ name, color: "#884422", personality: { aggression: 0, expandBias: 0, naval: 0 } })), alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.culturesOn = false;
  s.capitalAt.fill(-1); s.importantAt.fill(-1); s.capital.set([0, 10, 20, 30]);
  for (const e of s.empires) { e.nextThink = 999999; e.troops = 100; e.isPlayer = e.id === 0; }
  setCombatMode(s, "fronts"); openWar(s, 0, 1);
  return s;
}
function win(s: ReturnType<typeof world>, count = 50) {
  const cells = [...s.owner.keys()].filter((c) => s.owner[c] === 1).slice(0, count);
  for (const c of cells) capture(s, c, 0);
  return cells;
}

describe("peace conferences", () => {
  it("scores occupation out of 50, the capital at 40 and casualty advantage up to 10", () => {
    const s = world(); win(s); s.empires[0].militaryCasualties = 0; s.empires[1].militaryCasualties = 100;
    expect(peaceScore(s, 0, 1)).toEqual({ score: 75, occupied: 50, land: 25, capital: 40, casualties: 10 });
  });
  it("charges concrete point costs and rejects overspending without ending the war", () => {
    expect([termCost("land", 5, 0), termCost("land", 100, 50), termCost("reparations", 0, 0), termCost("demilitarize", 0, 0), termCost("liberate", 0, 0), termCost("puppet", 0, 0)]).toEqual([20, 40, 15, 10, 20, 70]);
    const s = world(); expect(signPeace(s, 0, 1, ["puppet"])).toBe("Not enough war score"); expect(isAtWar(s, 0, 1)).toBe(true);
  });
  it("white peace returns both sides' occupations without adding military deaths", () => {
    const s = world(); const cells = win(s); capture(s, 1, 1);
    const casualties = s.empires.map((e) => e.militaryCasualties);
    expect(signPeace(s, 0, 1, [])).toContain("white peace");
    expect(cells.every((c) => s.owner[c] === 1)).toBe(true); expect(s.owner[1]).toBe(0);
    expect(s.empires.map((e) => e.militaryCasualties)).toEqual(casualties); expect(s.empires.map((e) => e.cells)).toEqual([100, 100, 100, 100]);
  });
  it("annexation keeps the winner's occupied land but returns the enemy's captures", () => {
    const s = world(); const cells = win(s); capture(s, 1, 1); signPeace(s, 0, 1, ["land"]);
    expect(cells.every((c) => s.owner[c] === 0)).toBe(true); expect(s.owner[1]).toBe(0); expect(isAtWar(s, 0, 1)).toBe(false);
  });
  it("enforces a 300-day non-aggression truce against player and AI declarations", () => {
    const s = world(); signPeace(s, 0, 1, []); expect(s.truces?.get(peaceKey(0, 1))).toBe(300);
    s.tick = 299; expect(canInvade(s, 0, 1)).toBe(false); openWar(s, 0, 1); expect(isAtWar(s, 0, 1)).toBe(false);
    s.tick = 300; expect(canInvade(s, 0, 1)).toBe(true);
  });
  it("transfers 20% of recruitment for 300 days, then stops", () => {
    const s = world(); win(s); signPeace(s, 0, 1, ["reparations"]);
    const before = s.empires[0].troops; expect(recruitmentReparations(s, 1, 100)).toBe(80); expect(s.empires[0].troops - before).toBe(20);
    expect(s.reparations).toEqual([{ from: 1, to: 0, until: 300 }]); s.tick = 301;
    expect(recruitmentReparations(s, 1, 100)).toBe(100);
  });
  it("diverts 20% of actual Flow income without creating coins", () => {
    const s = world(); win(s); signPeace(s, 0, 1, ["reparations"]); s.combatMode = "flow"; s.tick = 1;
    s.treasury.border.set(1, 1); s.treasury.rate = [0, 100, 0, 0]; s.treasury.cap = [10000, 10000, 10000, 10000]; s.treasury.coins = [100, 100, 100, 100];
    stepTreasury(s); expect(s.treasury.coins.slice(0, 2)).toEqual([102, 108]);
  });
  it("halves the defeated troop cap temporarily and restores it after 300 days", () => {
    const s = world(); win(s); signPeace(s, 0, 1, ["demilitarize"]); expect(capOf(s.empires[1])).toBe(1275);
    expect(s.empires[1].demilitarizedUntil).toBe(300); s.tick = 300; tick(s); expect(capOf(s.empires[1])).toBe(2550);
  });
  it("releases subjects and dissolves the defeated country's treaties", () => {
    const s = world(); makePuppet(s, 1, 2); s.allies.add(peaceKey(1, 3)); win(s); signPeace(s, 0, 1, ["liberate"]);
    expect(s.overlord?.has(2)).toBe(false); expect(s.allies.has(peaceKey(1, 3))).toBe(false);
  });
  it("subjugation costs 70 and clears every old war and treaty, preserving unrelated wars", () => {
    const s = world(); openWar(s, 1, 2); openWar(s, 2, 3); launch(s, 1, 2, 30);
    s.allies.add(peaceKey(1, 3)); s.naps.add(peaceKey(1, 2)); s.defensivePacts.add(peaceKey(1, 3));
    win(s, 65); expect(peaceScore(s, 0, 1).score).toBeGreaterThanOrEqual(70); signPeace(s, 0, 1, ["puppet"]);
    expect(s.overlord?.get(1)).toBe(0); expect(currentWars(s).some(([a, b]) => a === 1 || b === 1)).toBe(false);
    expect(isAtWar(s, 2, 3)).toBe(true); expect([...s.allies].filter((k) => Math.floor(k / 4096) === 1 || k % 4096 === 1)).toEqual([peaceKey(0, 1)]);
    expect(s.naps.size).toBe(0); expect(s.defensivePacts.size).toBe(0); expect(s.offensives.some((o) => o.from === 1 || o.target === 1)).toBe(false);
  });
  it("offers a conference without ending the player's war", () => {
    const s = world(); win(s, 5); expect(offerPeaceConference(s, 1, 0)).toBe(true); expect(s.pendingTreaty).toEqual({ victor: 0, loser: 1 }); expect(isAtWar(s, 0, 1)).toBe(true);
  });
  it("validates online peace terms and keeps them country-scoped", () => {
    const s = world(); win(s); expect(applyAction(s, 0, { type: "peaceConference", target: 1, terms: ["bad"] })).toBe("Order unavailable");
    expect(applyAction(s, 2, { type: "peaceConference", target: 1, terms: [] })).toBe("Order unavailable");
    expect(applyAction(s, 0, { type: "peaceConference", target: 1, terms: ["reparations"] })).toContain("peace treaty");
  });
  it("country switching preserves occupation identity and reparation recipients", () => {
    const s = world(); win(s); s.reparations = [{ from: 1, to: 0, until: 300 }]; switchCountry(s, 2);
    expect(peaceScore(s, 2, 1).occupied).toBe(50); expect(s.reparations[0]?.to).toBe(2);
  });
});
describe("peace rejection", () => {
  it("a strong bot rejects subjugation while its capital stands", async () => {
    const { peaceAcceptance } = await import("./peace");
    const s = world(); s.empires[1].isPlayer = false; s.empires[1].troops = s.empires[0].troops;
    expect(peaceAcceptance(s, 0, 1, ["puppet"]).accept).toBe(false);
    expect(peaceAcceptance(s, 0, 1, []).accept).toBe(true);
  });
});
