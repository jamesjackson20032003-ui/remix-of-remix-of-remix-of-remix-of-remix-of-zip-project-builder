import { describe, expect, it, onTestFinished } from "vitest";
import { CONFIG } from "./config";
import { flowStep } from "./flow";
import { createGame, endWar, tick, godWar, isAtWar, launch, playerTap, setCombatMode, setOrder, withdrawOffensive } from "./state";
import { buildDefenderIndex, findPockets, marchPath, splitDivision, takePathBudget, stepTokens, syncGarrisons, syncTokens, tokenDefense } from "./tokens";
import { setUnitDensity } from "./unitDensity";
import { baseQuota } from "./tokenBases";
import { buildTokenSupply } from "./tokenLogistics";
import { LAND, SEA, type Terrain } from "./terrain";
import { findCrossing, isWater } from "./crossings";
import type { Scenario } from "./scenarios";

function fixture() {
  const w = 40, h = 20, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < 20 ? 0 : 1),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "tokens-test", name: "Tokens test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true;
  for (const e of s.empires) { e.troops = 5000; e.nextThink = 999999; }
  s.empires[0].isPlayer = true; s.capitalAt.fill(-1); s.importantAt.fill(-1); s.culturesOn = false;
  setCombatMode(s, "tokens"); return s;
}
const total = (s: ReturnType<typeof fixture>) => s.empires.reduce((sum, e) => sum + e.troops, 0) + s.offensives.reduce((sum, o) => sum + o.troops, 0) + s.fleets.reduce((sum, f) => sum + f.troops, 0);

describe("Tokens combat", () => {
  it("reuses enemy components across fronts with identical sweep targets", () => {
    const s = fixture();
    s.owner[0] = 1; s.owner[1] = 1;
    const components = new Map<number, number[][]>();
    const expected = findPockets(s, 0, 1);
    expect(expected.length).toBeGreaterThan(0);
    expect(findPockets(s, 0, 1, components)).toEqual(expected);
    const original = components.get(1);
    expect(findPockets(s, 0, 1, components)).toEqual(expected);
    expect(components.size).toBe(1);
    expect(components.get(1)).toBe(original);
  });
  it("gives a two-front AI ten divisions without losing troops", () => {
    const s = fixture();
    s.empires[0].isPlayer = false;
    godWar(s, 0, 1);
    launch(s, 0, -1, 1000);
    const troops = total(s);
    syncTokens(s);
    expect(s.tokens?.divisions.filter((d) => d.empire === 0)).toHaveLength(10);
    expect(s.tokens?.divisions.filter((d) => d.empire === 1)).toHaveLength(5);
    for (const o of s.offensives) expect(s.tokens?.divisions.some((d) => d.army === o.id)).toBe(true);
    expect(total(s)).toBe(troops);
  });
  it("keeps at least three AI divisions on every front even beyond five fronts", () => {
    const s = fixture(); s.empires[0].isPlayer = false;
    godWar(s, 0, 1);
    const army = s.offensives.find((o) => o.from === 0);
    if (!army) throw new Error("Missing army");
    s.offensives = Array.from({ length: 6 }, (_, i) => ({ ...army, id: 100 + i, troops: 100 }));
    const troops = total(s); syncTokens(s);
    for (const o of s.offensives) expect(s.tokens?.divisions.filter((d) => d.army === o.id)).toHaveLength(3);
    expect(total(s)).toBe(troops);
  });
  it("uses the faster 0.002 battle casualty rate", () => {
    expect(CONFIG.tokens.casualtyRate).toBe(0.002);
  });
  it("limits route searches per day and refills the budget the next day", () => {
    const s = fixture();
    let granted = 0;
    for (let i = 0; i < CONFIG.tokens.pathsPerTick + 10; i++) if (takePathBudget(s)) granted++;
    expect(granted).toBe(CONFIG.tokens.pathsPerTick);
    s.tick++;
    expect(takePathBudget(s)).toBe(true);
  });
  it("recovering divisions rejoin the fight within about ten days instead of sixty", () => {
    const days = Math.ceil((CONFIG.tokens.returnReadiness - CONFIG.tokens.retreatReadiness) / CONFIG.tokens.fieldRecovery);
    expect(days).toBeLessThanOrEqual(12);
  });
  it("creates normal games in Flow mode", () => {
    const s = fixture();
    expect(createGame(s.t, s.sc).combatMode).toBe("flow");
  });
  it("returns cut-off recovering divisions across a river to supply instead of freezing", () => {
    const original = CONFIG.tokens.basesPerShare;
    onTestFinished(() => { CONFIG.tokens.basesPerShare = original; });
    CONFIG.tokens.basesPerShare = 0;
    const s = fixture();
    s.capitalCities = [{ cell: 401, x: 1.5, y: 10.5, name: "A city" }];
    godWar(s, 0, 1); syncTokens(s);
    const state = s.tokens, unit = state?.divisions.find((d) => d.empire === 0);
    if (!state || !unit) throw new Error("Missing division");
    for (let y = 0; y < 20; y++) s.t.river[y * 40 + 10] = 1;
    state.bases = []; state.supply = buildTokenSupply(s);
    unit.cell = 419; unit.readiness = 0.2; unit.recovering = true; unit.route = undefined;
    const troops = total(s); let sailed = false, reconnected = false;
    for (let k = 0; k < 150; k++) {
      s.tick++; syncTokens(s); sailed ||= !!unit.ferry;
      if (unit.supplied && unit.cell % 40 < 10) reconnected = true;
      if (reconnected && !unit.recovering) break;
    }
    expect(sailed).toBe(true); expect(reconnected).toBe(true);
    expect(unit.recovering).toBe(false); expect(unit.readiness).toBeGreaterThanOrEqual(CONFIG.tokens.returnReadiness);
    expect(total(s)).toBeLessThanOrEqual(troops);
  });
  it.each([["low", 10], ["standard", 15], ["high", 15]] as const)("allows %s-density AI fighting a multiplayer human to field %i divisions", (density, count) => {
    onTestFinished(() => setUnitDensity("standard"));
    setUnitDensity(density);
    const s = fixture();
    s.empires[0].isPlayer = false;
    s.empires[1].isPlayer = true; // human outside slot zero
    godWar(s, 0, 1); syncTokens(s);
    expect(s.tokens?.divisions.filter((d) => d.empire === 0)).toHaveLength(count);
  });
  it("returns to five divisions when the human war ends while an AI war continues", () => {
    const s = fixture();
    s.empires.push({ ...s.empires[1], id: 2, name: "C", isPlayer: false, cells: 200 });
    for (let c = 30; c < s.owner.length; c += 40) for (let x = 0; x < 10; x++) s.owner[c + x] = 2;
    s.capital[2] = 430;
    godWar(s, 1, 2); syncTokens(s);
    expect(s.tokens?.divisions.filter((d) => d.empire === 1)).toHaveLength(5);
    godWar(s, 0, 1); syncTokens(s);
    expect(s.tokens?.divisions.filter((d) => d.empire === 1)).toHaveLength(15);
    endWar(s, 0, 1); syncTokens(s);
    expect(s.tokens?.divisions.filter((d) => d.empire === 1)).toHaveLength(5);
    expect(isAtWar(s, 1, 2)).toBe(true);
  });
  it("finds exactly the same nearby defenders, in order, as a full scan", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const tokens = s.tokens; if (!tokens) throw new Error("Missing tokens");
    tokens.divisions.forEach((d, i) => { d.cell = (i * 137) % 800; });
    const index = buildDefenderIndex(s);
    for (let cell = 0; cell < 800; cell++) for (const empire of [0, 1]) {
      const brute = tokens.divisions.filter((d) => !d.exiled && d.empire === empire &&
        Math.abs(d.cell % 40 - cell % 40) + Math.abs(Math.floor(d.cell / 40) - Math.floor(cell / 40)) <= CONFIG.tokens.battleRadius);
      expect(index.near(empire, cell)).toEqual(brute);
    }
  });
  it("withdraws stranded units without fighting or losing troops after access expires", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens?.divisions.find((d) => d.empire === 0);
    const army = s.offensives.find((o) => o.from === 0);
    if (!unit || !army) throw new Error("Missing deployed army");
    s.empires.push({ ...s.empires[1], id: 2, name: "Former ally", isPlayer: false, cells: 2 });
    unit.cell = 10 * 40 + 19; s.owner[unit.cell] = 2; s.owner[unit.cell - 1] = 2;
    const troops = army.troops, owner = Array.from(s.owner);
    syncTokens(s);
    expect(unit.exiled).toBe(true);
    expect(unit.fighting).toBe(false);
    expect(army.troops).toBe(troops);
    expect(Array.from(s.owner)).toEqual(owner);
    expect(s.owner[unit.cell]).toBe(0);
  });
  it("releases 15 units with troops split evenly without creating troops", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const army = s.offensives.find((o) => o.from === 0);
    expect(army?.troops).toBe(2500);
    const units = s.tokens?.divisions.filter((d) => d.empire === 0) ?? [];
    expect(units).toHaveLength(15); expect(units.reduce((sum, d) => sum + d.strength, 0)).toBeCloseTo(2500);
    expect(total(s)).toBe(10000);
  });
  it("preserves ownership, diplomacy and every troop while switching all three modes", () => {
    const s = fixture(); godWar(s, 0, 1); const owner = Array.from(s.owner);
    s.empires[0].troops = 100000; const troops = total(s); // above normal reserve cap
    for (const mode of ["fronts", "flow", "tokens", "flow", "fronts", "tokens"] as const) {
      setCombatMode(s, mode); expect(total(s)).toBeCloseTo(troops); expect(Array.from(s.owner)).toEqual(owner); expect(isAtWar(s, 0, 1)).toBe(true);
      if (mode !== "tokens") expect(s.tokens?.divisions).toHaveLength(0);
    }
  });
  it("requires declared war and makes no peaceful captures", () => {
    const s = fixture(); expect(playerTap(s, 420, 0.5)).toBe("Declare war?");
    stepTokens(s, () => 0); expect(s.empires[0].cells).toBe(400);
  });
  it("captures locally with casualties and leaves unrelated countries unchanged", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const starts = (s.tokens?.divisions ?? []).filter((d) => d.empire === 0).map((d) => d.cell);
    const troops = total(s), initial = Array.from(s.owner); stepTokens(s, () => 0);
    starts.push(...(s.tokens?.divisions ?? []).filter((d) => d.empire === 0).map((d) => d.cell));
    expect(total(s)).toBeLessThan(troops);
    expect(Array.from(s.owner)).not.toEqual(initial);
    for (let c = 0; c < s.owner.length; c++) if (initial[c] !== s.owner[c] && s.owner[c] === 0) {
      expect(starts.some((p) => Math.abs(p % 40 - c % 40) + Math.abs(Math.floor(p / 40) - Math.floor(c / 40)) <= 5)).toBe(true);
    }
    const x = fixture(); launch(x, 0, -1, 1000); stepTokens(x, () => 0); expect(x.empires[1].cells).toBe(400);
  });
  it("holding stops advances and retreat returns remaining army troops once", () => {
    const s = fixture(); godWar(s, 0, 1);
    for (const o of s.offensives) o.order = "hold";
    const a = s.offensives.find((o) => o.from === 0); if (!a) throw new Error("No army");
    setOrder(s, a.id, "hold"); const owner = Array.from(s.owner); stepTokens(s, () => 0); expect(Array.from(s.owner)).toEqual(owner);
    const troops = total(s); withdrawOffensive(s, a.id); syncTokens(s); expect(total(s)).toBe(troops);
    expect(s.tokens?.divisions.some((d) => d.army === a.id)).toBe(false);
    withdrawOffensive(s, a.id); expect(total(s)).toBe(troops);
  });
  it("peace immediately recalls divisions and stops battles", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s); const troops = total(s);
    endWar(s, 0, 1); expect(s.tokens?.divisions).toHaveLength(0); expect(total(s)).toBe(troops);
    const owner = Array.from(s.owner); stepTokens(s, () => 0); expect(Array.from(s.owner)).toEqual(owner);
  });
  it("uses mountain, fort, city and hold defenses", () => {
    const s = fixture(), c = 420; expect(tokenDefense(s, c)).toBe(1);
    s.t.mountain = new Uint8Array(s.owner.length); s.t.mountain[c] = 255; expect(tokenDefense(s, c)).toBe(1.75);
    s.fort = new Uint8Array(s.owner.length); s.fort[c] = 1; expect(tokenDefense(s, c)).toBe(3.5);
    s.capitalAt[c] = 1; expect(tokenDefense(s, c)).toBe(8.75); expect(tokenDefense(s, c, true)).toBe(14);
  });
  it("cannot cross unforded rivers or capture fortified cities without a siege", () => {
    const s = fixture(); for (let c = 20; c < s.owner.length; c += 40) s.t.river[c] = 1;
    s.flow.ready = false; godWar(s, 0, 1); const owner = Array.from(s.owner);
    stepTokens(s, () => 0); expect(Array.from(s.owner)).toEqual(owner);
    const city = fixture(); godWar(city, 0, 1); city.offensives = city.offensives.filter((o) => o.from === 0); city.capitalAt[20] = 1; city.siegeLast.fill(-1);
    // City-launched divisions must arrive before an assault can start.
    for (let k = 0; k < 60; k++) { city.tick++; stepTokens(city, () => 0); if (city.siegeProgress[20] > 0) break; }
    expect(city.owner[20]).toBe(1); expect(city.siegeProgress[20]).toBeGreaterThan(0);
  });
  it("does not run Flow flips in Tokens mode", () => {
    const s = fixture(); godWar(s, 0, 1); const owner = Array.from(s.owner);
    expect(flowStep(s, () => 0)).toBe(0); expect(Array.from(s.owner)).toEqual(owner);
  });
  it("surrounded cells keep normal defense and defenders field pickets", () => {
    const s = fixture(); expect(tokenDefense(s, 420)).toBe(1);
    godWar(s, 0, 1); s.offensives = s.offensives.filter((o) => o.from === 0); stepTokens(s, () => 0.99);
    expect(s.tokens?.garrisons.some((g) => g.empire === 1)).toBe(true);
  });
  it("deploys every fresh division at a friendly city or forward base", () => {
    const s = fixture(); s.capitalCities = [{ cell: 401, x: 1.5, y: 10.5, name: "A city" }, { cell: 438, x: 38.5, y: 10.5, name: "B city" }];
    if (s.tokens) delete s.tokens.supply;
    godWar(s, 0, 1); syncTokens(s);
    const units = s.tokens?.divisions.filter((d) => d.empire === 0) ?? [];
    expect(units.length).toBeGreaterThan(0);
    const depots = new Set(s.tokens?.supply?.depots.map((d) => d.cell));
    for (const d of units) expect(Math.min(...[...depots].map((c) => Math.abs(d.cell % 40 - c % 40) + Math.abs(Math.floor(d.cell / 40) - Math.floor(c / 40))))).toBeLessThanOrEqual(2);
    expect(s.tokens?.supply?.depots.filter((d) => d.empire === 0).reduce((n, d) => n + d.reserve, 0)).toBeCloseTo(2500);
    expect(total(s)).toBe(10000);
  });
  it("loses supply and readiness when the city connection is cut", () => {
    const s = fixture(); s.capitalCities = [{ cell: 401, x: 1.5, y: 10.5, name: "A city" }, { cell: 438, x: 38.5, y: 10.5, name: "B city" }];
    if (s.tokens) delete s.tokens.supply;
    godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens?.divisions.find((d) => d.empire === 0); if (!unit) throw new Error("No division");
    unit.cell = 419; unit.readiness = 1;
    for (let c = 18; c < s.owner.length; c += 40) s.owner[c] = 1;
    const troops = total(s); s.tick += 10; syncTokens(s);
    expect(unit.supplied).toBe(false); expect(unit.readiness).toBeCloseTo(0.985); expect(total(s)).toBeLessThan(troops);
  });
  it("entrenches stationary units and transfers hold reinforcements without creating troops", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const army = s.offensives.find((o) => o.from === 0), unit = s.tokens?.divisions.find((d) => d.empire === 0);
    if (!army || !unit) throw new Error("No army");
    army.order = "hold"; unit.cell = 419; const troops = total(s);
    for (let k = 0; k < 10; k++) { s.tick++; syncTokens(s); }
    expect(unit.entrenchment).toBeGreaterThan(0); expect(army.troops).toBeGreaterThan(2500); expect(total(s)).toBeCloseTo(troops);
  });
  it("fields about ten bases per 20% of the map, scattered on owned land", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    expect(baseQuota(s, 0)).toBe(25); // 400 of 800 cells = 50%
    const bases = s.tokens?.bases?.filter((b) => b.empire === 0) ?? [];
    expect(bases.length).toBeGreaterThan(0);
    expect(bases.length).toBeLessThanOrEqual(25);
    for (const b of bases) expect(s.owner[b.cell]).toBe(0);
  });
  it("adds one base for every new 2% of the map taken, with a minimum of one", () => {
    const s = fixture();
    s.empires[0].cells = 4; expect(baseQuota(s, 0)).toBe(1); // tiny countries still get one
    s.empires[0].cells = 16; expect(baseQuota(s, 0)).toBe(1); // 2% of 800
    s.empires[0].cells = 160; expect(baseQuota(s, 0)).toBe(10); // 20%
    s.empires[0].cells = 176; expect(baseQuota(s, 0)).toBe(11); // +2% -> +1 base
  });
  it("keeps bases fixed and captured bases change sides", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const first = (s.tokens?.bases ?? []).map((b) => b.cell);
    s.tick += CONFIG.tokens.supplyEvery; syncTokens(s);
    for (const c of first) expect(s.tokens!.bases!.some((b) => b.cell === c)).toBe(true);
    const lost = s.tokens!.bases!.find((b) => b.empire === 0)!; s.owner[lost.cell] = 1;
    s.tick += CONFIG.tokens.supplyEvery; syncTokens(s);
    const taken = s.tokens!.bases!.find((b) => b.cell === lost.cell);
    expect(taken?.empire).toBe(1); // the conqueror takes the base over
    expect(s.tokens!.surge![0]).toBeGreaterThan(s.tick); // the loser surges from nearby bases
  });
  it("blocked coastal divisions cross water by fleet in double the marching time", () => {
    const s = fixture();
    for (let y = 0; y < 20; y++) for (let x = 8; x < 12; x++) { const c = y * 40 + x; s.t.terrain[c] = 0; if (s.t.playable) s.t.playable[c] = 0; }
    for (let c = 0; c < 800; c++) s.t.landDist[c] = Math.min(Math.abs((c % 40) - 7), Math.abs((c % 40) - 12));
    godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 10 * 40 + 6; unit.route = undefined; unit.ferry = undefined; unit.target = 10 * 40 + 19;
    let ferry: { from: number; to: number; start: number; eta: number } | undefined;
    for (let k = 0; k < 20 && !ferry; k++) { s.tick++; syncTokens(s); ferry = unit.ferry; }
    expect(ferry).toBeTruthy();
    const gap = Math.abs(ferry!.from % 40 - ferry!.to % 40) + Math.abs(Math.floor(ferry!.from / 40) - Math.floor(ferry!.to / 40));
    expect(ferry!.eta - ferry!.start).toBe(Math.ceil(2 * gap / CONFIG.tokens.marchCells));
  });
  it("a ferry landing on a hostile shore captures the landing cell without creating a beachhead base", () => {
    const s = fixture();
    for (let y = 0; y < 20; y++) for (let x = 8; x < 12; x++) { const c = y * 40 + x; s.t.terrain[c] = 0; if (s.t.playable) s.t.playable[c] = 0; }
    for (let c = 0; c < 800; c++) s.t.landDist[c] = Math.min(Math.abs((c % 40) - 7), Math.abs((c % 40) - 12));
    godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 10 * 40 + 6; unit.route = undefined; unit.ferry = undefined; unit.target = 10 * 40 + 19;
    for (let k = 0; k < 20 && !unit.ferry; k++) { s.tick++; syncTokens(s); }
    expect(unit.ferry).toBeTruthy();
    const landing = unit.ferry!.to;
    s.owner[landing] = 1; // the enemy holds the far shore when the fleet arrives
    // Isolate this crossing from other divisions' arrivals.
    const tokens = s.tokens;
    const arriving = tokens?.divisions.find((d) => d.id === unit.id)?.ferry;
    if (!tokens || !arriving) throw new Error("Missing crossing");
    tokens.divisions = [unit];
    const before = s.owner.slice();
    s.tick = arriving.eta;
    syncTokens(s);
    expect(s.owner[landing]).toBe(0);
    expect(Array.from(s.owner.keys()).filter((c) => s.owner[c] !== before[c])).toEqual([landing]);
    expect(s.tokens!.bases!.some((b) => b.cell === landing)).toBe(false);
    expect(s.tokens?.bases?.some((b) => b.kind === "beachhead")).toBe(false);
    expect(s.offensives.some((o) => o.beachhead)).toBe(false);
  });
  it("keeps exhausted divisions on the front and refills them by convoy without creating troops", () => {
    const s = fixture(); s.capitalCities = [{ cell: 401, x: 1.5, y: 10.5, name: "A city" }];
    if (s.tokens) delete s.tokens.supply;
    godWar(s, 0, 1); syncTokens(s);
    const army = s.offensives.find((o) => o.from === 0)!, unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 419; unit.readiness = 0.2; army.troops -= 1000; s.empires[0].troops += 1000; delete unit.route;
    const troops = total(s); let convoySeen = false;
    for (let k = 0; k < 40; k++) { s.tick++; syncTokens(s); convoySeen ||= (s.tokens?.convoys ?? []).some((c) => c.division === unit.id); expect(unit.cell).toBe(419); if (!unit.recovering) break; }
    expect(convoySeen).toBe(true); expect(unit.recovering).toBe(false); expect(army.troops).toBeGreaterThan(1500); expect(total(s)).toBeCloseTo(troops);
  });
  it("holds reinforcement columns back while the day's route searches are spent", () => {
    const original = CONFIG.tokens.pathsPerTick;
    onTestFinished(() => { CONFIG.tokens.pathsPerTick = original; });
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 419; unit.readiness = 0.2; unit.recovering = true;
    s.tokens!.convoys = [];
    CONFIG.tokens.pathsPerTick = 0; s.tick = 4; syncTokens(s);
    expect(s.tokens!.convoys).toHaveLength(0);
    CONFIG.tokens.pathsPerTick = original; s.tick = 6; syncTokens(s);
    expect(s.tokens!.convoys!.some((x) => x.division === unit.id)).toBe(true);
  });
  it("interdicted convoys never deliver", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const army = s.offensives.find((o) => o.from === 0)!, unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 419; unit.readiness = 0.2; unit.recovering = true;
    s.tick = 4; syncTokens(s);
    const c = s.tokens!.convoys!.find((x) => x.division === unit.id)!; expect(c).toBeTruthy();
    for (const cell of c.route.slice(1, -1)) s.owner[cell] = 1;
    const before = army.troops; s.tick++; syncTokens(s);
    expect(s.tokens!.convoys!.some((x) => x.id === c.id)).toBe(false); expect(army.troops).toBeLessThanOrEqual(before);
  });
  it("keeps landed troops at their landing origin rather than spawning them at a distant home city", () => {
    const s = fixture(); godWar(s, 0, 1);
    const army = s.offensives.find((o) => o.from === 0); if (!army) throw new Error("No army");
    army.origin = 419;
    army.beachhead = true;
    if (s.tokens) s.tokens.divisions = s.tokens.divisions.filter((d) => d.army !== army.id);
    syncTokens(s);
    const landed = s.tokens?.divisions.filter((d) => d.army === army.id) ?? [];
    expect(landed).toHaveLength(15);
    for (const unit of landed) expect(Math.abs(unit.cell % 40 - 19) + Math.abs(Math.floor(unit.cell / 40) - 10)).toBeLessThanOrEqual(2);
  });
  it("uses armor only in mechanized-era scenarios", () => {
    for (const year of [117, 1939]) {
      const s = fixture(); s.sc = { ...s.sc, startDate: `${String(year).padStart(4, "0")}-01-01` }; s.empires[0].troops = 10000;
      godWar(s, 0, 1); syncTokens(s);
      expect(s.tokens?.divisions.some((d) => d.empire === 0 && d.kind === "armor")).toBe(year === 1939);
    }
  });
});

describe("Human-like Tokens AI", () => {
  it("releases 10 counters in Low and caps High AI at 15 with troops split evenly", () => {
    onTestFinished(() => setUnitDensity("standard"));
    const s = fixture(); godWar(s, 0, 1);
    setUnitDensity("low"); syncTokens(s);
    for (const o of s.offensives) {
      const u = s.tokens?.divisions.filter((d) => d.army === o.id) ?? [];
      expect(u).toHaveLength(10);
      expect(u.reduce((sum, d) => sum + d.strength, 0)).toBeCloseTo(o.troops);
    }
    const s2 = fixture(); godWar(s2, 0, 1);
    setUnitDensity("high"); syncTokens(s2);
    for (const o of s2.offensives) {
      const u = s2.tokens?.divisions.filter((d) => d.army === o.id) ?? [];
      expect(u).toHaveLength(s2.empires[o.from]?.isPlayer ? 20 : 15);
      expect(u.reduce((sum, d) => sum + d.strength, 0)).toBeCloseTo(o.troops);
    }
    setUnitDensity("standard");
  });
  it("splitting keeps total troops and adds one division", () => {
    setUnitDensity("low"); onTestFinished(() => setUnitDensity("standard"));
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const troops = total(s), army = s.offensives.find((o) => o.from === 0)!;
    const before = s.tokens!.divisions.filter((d) => d.army === army.id).length;
    const halves = splitDivision(s, s.tokens!.divisions.find((d) => d.army === army.id)!.id);
    expect(halves).not.toBeNull(); syncTokens(s);
    const units = s.tokens!.divisions.filter((d) => d.army === army.id);
    expect(units).toHaveLength(before + 1);
    expect(units.reduce((n, d) => n + d.strength, 0)).toBeCloseTo(army.troops);
    expect(total(s)).toBeCloseTo(troops);
  });
  it("two divisions with the same start and goal take different routes", () => {
    const s = fixture();
    const a = marchPath(s, 2 * 40 + 2, 17 * 40 + 17, { rough: 1, flank: 0, jitter: 1 }, 1);
    const b = marchPath(s, 2 * 40 + 2, 17 * 40 + 17, { rough: 1, flank: 0, jitter: 1 }, 7);
    expect(a[a.length - 1]).toBe(17 * 40 + 17); expect(b[b.length - 1]).toBe(17 * 40 + 17);
    expect(a).not.toEqual(b);
  });
  it("AI aims its main push at the weaker sector", () => {
    const s = fixture(); s.fort = new Uint8Array(800);
    for (let y = 0; y < 10; y++) for (let x = 14; x < 20; x++) s.fort[y * 40 + x] = 1;
    godWar(s, 1, 0); s.capital[1] = 15 * 40 + 35; // keep the capital clear of the border so the AI attacks instead of rushing home
    stepTokens(s, () => 0.5);
    const army = s.offensives.find((o) => o.from === 1)!;
    expect(army.focus!.y).toBeGreaterThanOrEqual(10);
  });
  it("a worn-out AI division falls back to recover", () => {
    const original = CONFIG.tokens.convoyReadiness;
    onTestFinished(() => { CONFIG.tokens.convoyReadiness = original; });
    CONFIG.tokens.convoyReadiness = 0; // no reinforcement column tops it up this day
    const s = fixture(); godWar(s, 1, 0); syncTokens(s);
    const d = s.tokens!.divisions.find((x) => x.empire === 1)!; d.readiness = 0.1; syncTokens(s);
    expect(s.tokens!.divisions.find((x) => x.id === d.id)?.recovering).toBe(true);
  });
});

describe("Tokens performance caches", () => {
  it("does not repeat an unsuccessful shore route search every day", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const d = s.tokens?.divisions.find((unit) => unit.empire === 0);
    if (!d) throw new Error("Missing division");
    d.cell = 401; d.goal = 419; d.role = "front"; d.target = 419;
    d.assignment = { tick: s.tick, target: 419, order: s.offensives.find((o) => o.id === d.army)?.order ?? "advance", focus: -1 };
    const route = { cells: [401], cursor: 0, goal: 419, tick: s.tick };
    d.route = route; s.tick++; syncTokens(s);
    expect(d.route).toBe(route);
  });
  it("returns to the departure shore when a ferry landing becomes impassable", () => {
    const s = fixture(); godWar(s, 0, 1); syncTokens(s);
    const d = s.tokens?.divisions.find((unit) => unit.empire === 0);
    if (!d) throw new Error("Missing division");
    d.cell = 419; d.ferry = { from: 419, to: 420, start: 0, eta: 1 };
    s.t.river[420] = 1; s.tick = 1; syncTokens(s);
    expect(d.ferry).toBeUndefined(); expect(s.owner[420]).toBe(1);
    expect(d.cell).not.toBe(420); expect(s.owner[d.cell]).toBe(0);
  });
  function marchingFixture() {
    const s = fixture();
    s.capitalCities = [{ cell: 401, x: 1.5, y: 10.5, name: "A city" }];
    if (s.tokens) delete s.tokens.supply;
    godWar(s, 0, 1); syncTokens(s);
    const d = s.tokens?.divisions.find((x) => x.empire === 0);
    if (!d) throw new Error("Missing division");
    d.cell = 401; d.target = 419; delete d.route; delete d.assignment;
    syncTokens(s);
    return { s, d };
  }
  it("reuses a route while physically marching at most two cells per update", () => {
    const { s, d } = marchingFixture(), route = d.route, previous = d.cell;
    expect(route?.cells.length).toBeGreaterThan(4);
    s.tick++; syncTokens(s);
    expect(d.route).toBe(route);
    expect(d.cell).not.toBe(previous);
    expect(Math.abs(d.cell % 40 - previous % 40) + Math.abs(Math.floor(d.cell / 40) - Math.floor(previous / 40))).toBeLessThanOrEqual(2);
  });
  it("replans immediately if a cached step becomes enemy land or an unforded river", () => {
    for (const obstacle of ["enemy", "river"]) {
      const { s, d } = marchingFixture(), route = d.route;
      if (!route) throw new Error("Missing route");
      const blocked = route.cells[route.cursor + 1];
      if (obstacle === "enemy") s.owner[blocked] = 1;
      else s.t.river[blocked] = 1;
      s.tick++; syncTokens(s);
      expect(d.route).not.toBe(route);
      expect(d.route?.cells).not.toContain(blocked);
      expect(s.owner[d.cell]).toBe(0);
      expect(d.cell).not.toBe(blocked);
    }
  });
  it("replans immediately for a new individual target", () => {
    const { s, d } = marchingFixture(), route = d.route;
    d.target = 19; s.tick++; syncTokens(s);
    expect(d.goal).toBe(19);
    expect(d.route).not.toBe(route);
    expect(d.route?.goal).toBe(19);
  });
  it("split halves never share a mutable cached route", () => {
    setUnitDensity("low"); onTestFinished(() => setUnitDensity("standard"));
    const { s, d } = marchingFixture(), halves = splitDivision(s, d.id);
    if (!halves) throw new Error("Missing split");
    syncTokens(s);
    expect(halves[0].route).toBeDefined(); expect(halves[1].route).toBeDefined();
    expect(halves[0].route).not.toBe(halves[1].route);
    expect(total(s)).toBeCloseTo(10000);
  });
  it("caches picket positions but updates casualties, occupation and peace immediately", () => {
    const s = fixture(); godWar(s, 0, 1);
    s.offensives = s.offensives.filter((o) => o.from === 0); syncTokens(s);
    const state = s.tokens; if (!state) throw new Error("Missing Tokens state");
    syncGarrisons(s, state);
    const g = state.garrisons.find((x) => x.empire === 1); if (!g) throw new Error("Missing picket");
    const tick = state.garrisonTick, strength = g.strength;
    s.empires[1].troops /= 2; s.tick++; syncGarrisons(s, state);
    expect(state.garrisonTick).toBe(tick); expect(g.strength).toBeCloseTo(strength / 2);
    s.owner[g.cell] = 0; syncGarrisons(s, state);
    expect(state.garrisons).not.toContain(g);
    s.tick = (tick ?? 0) + CONFIG.tokens.garrisonEvery; syncGarrisons(s, state);
    expect(state.garrisonTick).toBe(s.tick);
    endWar(s, 0, 1); syncGarrisons(s, state);
    expect(state.garrisons).toHaveLength(0);
  });
  it("posts border guards only against countries at war", () => {
    const s = fixture();
    stepTokens(s, () => 0.5);
    expect((s.tokens?.guards ?? []).some((g) => g.empire === 0 && g.enemy === 1)).toBe(false);
    godWar(s, 0, 1); delete s.tokens!.guardTick; syncGarrisons(s, s.tokens!);
    expect((s.tokens?.guards ?? []).some((g) => g.empire === 0 && g.enemy === 1)).toBe(true);
  });
  it("groups garrisons and guards across multiple simultaneous wars in one pass without duplicating armies", () => {
    const s = fixture();
    s.empires.push({ id: 2, name: "C", color: [60, 120, 60], troops: 5000, cells: 0, alive: true, isPlayer: false, personality: { aggression: 1, expandBias: 0, naval: 0 }, nextThink: 999999, reserveShare: 0.2 });
    for (let y = 0; y < 20; y++) for (let x = 30; x < 40; x++) { s.owner[y * 40 + x] = 2; s.empires[1].cells--; s.empires[2].cells++; }
    s.flow.ready = false;
    godWar(s, 0, 1); godWar(s, 1, 2);
    s.offensives = s.offensives.filter((o) => o.from === 0 && o.target === 1); // only A has an army; B and C need pickets
    const state = s.tokens!;
    delete state.guardTick; delete state.garrisonTick;
    syncGarrisons(s, state);
    expect(state.garrisons.some((g) => g.empire === 0 && g.enemy === 1)).toBe(false);
    expect(state.garrisons.some((g) => g.empire === 1 && g.enemy === 0)).toBe(true);
    expect(state.garrisons.some((g) => g.empire === 1 && g.enemy === 2)).toBe(true);
    expect(state.garrisons.some((g) => g.empire === 2 && g.enemy === 1)).toBe(true);
    expect(state.guards?.some((g) => g.empire === 0 && g.enemy === 1)).toBe(true);
    expect(state.guards?.some((g) => g.empire === 2 && g.enemy === 1)).toBe(true);
  });
  it("keeps a capital group near home without creating troops", () => {
    const s = fixture(); s.capital[0] = 5 * 40 + 3; godWar(s, 0, 1); syncTokens(s);
    const troops = total(s);
    for (let i = 0; i < 20; i++) syncTokens(s);
    const home = (s.tokens?.divisions ?? []).filter((d) => d.empire === 0 && d.role === "capital");
    expect(home.length).toBeGreaterThanOrEqual(1);
    expect(home.some((d) => Math.abs(d.cell % 40 - 3) + Math.abs(Math.floor(d.cell / 40) - 5) <= CONFIG.tokens.capitalRing + 1)).toBe(true);
    expect(total(s)).toBeCloseTo(troops);
  });
  it("sends a sweep division to a bypassed enemy patch", () => {
    const s = fixture(); godWar(s, 0, 1);
    for (let y = 8; y < 12; y++) for (let x = 5; x < 9; x++) s.owner[y * 40 + x] = 1; // enemy patch behind the line
    syncTokens(s);
    expect((s.tokens?.divisions ?? []).some((d) => d.empire === 0 && d.role === "sweep")).toBe(true);
  });
  it("a tiny surrounded patch never surrenders on its own (no encirclement)", () => {
    const s = fixture(); godWar(s, 0, 1); s.owner[10 * 40 + 5] = 1;
    for (let i = 0; i <= 60; i++) { s.tick++; syncTokens(s); }
    expect(s.owner[10 * 40 + 5]).toBe(1);
  });
});

describe("crossing any water", () => {
  it("a division blocked by an unforded river boats across it and lands on the far bank", () => {
    const s = fixture();
    for (let y = 0; y < 20; y++) s.t.river[y * 40 + 10] = 1; // a river splits A's land, no fords
    godWar(s, 0, 1); syncTokens(s);
    const unit = s.tokens!.divisions.find((d) => d.empire === 0)!;
    unit.cell = 10 * 40 + 6; unit.route = undefined; unit.ferry = undefined; unit.target = 10 * 40 + 19;
    let ferry: { from: number; to: number; start: number; eta: number } | undefined;
    for (let k = 0; k < 20 && !ferry; k++) { s.tick++; syncTokens(s); ferry = unit.ferry; }
    expect(ferry).toBeTruthy();
    expect(ferry!.to % 40).toBeGreaterThan(10);
    for (let k = 0; k < 30 && unit.ferry; k++) { s.tick++; syncTokens(s); }
    expect(unit.cell % 40).toBeGreaterThan(10);
  });

  // A (x<15) and a channel (x 15-17, rows 0-15); east of it and along the bottom rows lies an ally's land.
  function channel() {
    const s = fixture();
    s.empires.push({ ...s.empires[1], id: 2, name: "Ally", isPlayer: false });
    for (let c = 0; c < 800; c++) {
      const x = c % 40, y = Math.floor(c / 40);
      s.owner[c] = x < 15 && y < 16 ? 0 : 2;
      if (x >= 15 && x <= 17 && y < 16) { s.t.terrain[c] = SEA; s.owner[c] = -1; }
    }
    s.allies.add(2); // pair (0, 2)
    return s;
  }
  it("a route sails straight over water instead of only walking around through an ally's land", () => {
    const s = channel(), style = { rough: 0, flank: 0, jitter: 0 }, from = 2 * 40 + 5, to = 2 * 40 + 22;
    const walk = marchPath(s, from, to, style, 1, undefined, 0);
    const sail = marchPath(s, from, to, style, 1, undefined, 0, {});
    expect(walk.some((c) => isWater(s, c))).toBe(false);
    expect(sail.some((c) => isWater(s, c))).toBe(true);
    expect(sail[sail.length - 1]).toBe(to);
    expect(sail.length).toBeLessThan(walk.length);
  });
  it("boats land on an ally's coast when one is near, otherwise on the shore closest to the goal", () => {
    const s = channel(), goal = 8 * 40 + 25, from = 9 * 40 + 14;
    for (let c = 0; c < 800; c++) if (c % 40 >= 18 && Math.floor(c / 40) < 10) s.owner[c] = 1; // enemy north of row 10
    const land = (c: number) => s.owner[c] === 1 || s.owner[c] === 2;
    const ally = (c: number) => s.owner[c] === 2;
    const preferred = findCrossing(s, from, goal, land, 3, 250000, ally, CONFIG.tokens.hostileLanding);
    expect(s.owner[preferred!.to]).toBe(2);
    for (let c = 0; c < 800; c++) if (s.owner[c] === 2 && c % 40 >= 18) s.owner[c] = 1; // no allied coast left
    const fallback = findCrossing(s, from, goal, land, 3, 250000, ally, CONFIG.tokens.hostileLanding);
    expect(fallback!.to).toBe(8 * 40 + 18);
  });
});

