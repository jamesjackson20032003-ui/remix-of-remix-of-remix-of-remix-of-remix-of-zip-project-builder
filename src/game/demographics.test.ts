import { describe, expect, it } from "vitest";
import { BIOME_CAPACITY, BIOME_GROWTH, biomeAt, biomeCombat, buildTroopField, civilianDeaths, devastationAt, displacePopulation, formatPopulation, formatTroops, historicalPopulation, initializeDemography, recordMilitaryLoss, tickPopulationFlow } from "./demographics";
import { capOf, capture, createGame, endWar, launch, openWar, releaseCell, spawnPlayer } from "./state";
import { populatedLand, populationDisplayField } from "./populationField";
import { rebuildFlowBorder } from "./flow";
import { invertLocation, projectLocation } from "./projection";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { applyBlast } from "./missiles";
import { switchCountry } from "./switchCountry";
import { canTakeCity } from "./capitalBattles";

function fixture() {
  const w = 10, h = 4, n = w * h;
  const t: Terrain = { w, h, terrain: new Uint8Array(n).fill(LAND), initialOwner: Int16Array.from({ length: n }, (_, i) => i % w < 5 ? 0 : 1),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n).fill(8), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
    rowLat: new Float32Array([45, 45, 24, 70]), mountain: new Uint8Array(n) };
  const sc: Scenario = { id: "demographic-test", name: "Demographics", map: { src: "", width: w, height: h, source: "europe1939" }, startDate: "1939-09-01",
    player: { name: "You", color: "#cccccc" }, empires: ["Germany", "France"].map((name) => ({ name, color: "#4488aa", personality: { aggression: 0, naval: 0, expandBias: 0 } })),
    alliances: [], winShare: 1, startTroops: 500, aiSpawn: { minRegion: 1, minDistance: 1 } };
  const s = createGame(t, sc); spawnPlayer(s, 0); s.empires.forEach((e) => { e.nextThink = Infinity; });
  return s;
}
describe("population and military scale", () => {
  it('expires no more than eighty scars per pass and eventually visits the whole set', () => {
    const s = fixture(), d = s.demography, attacker = s.empires[0];
    if (!d || !attacker) throw new Error('missing population fixture');
    d.devastation = new Map(Array.from({ length: 1000 }, (_, c) => [c, { start: 0, until: 1, origin: c, attacker }]));
    s.tick = 2; tickPopulationFlow(s);
    expect(d.devastation.size).toBe(920);
    for (let i = 0; i < 12; i++) tickPopulationFlow(s);
    expect(d.devastation.size).toBe(0);
  });
  it('rotates live scars instead of repeatedly sampling the first batch', () => {
    const s = fixture(), d = s.demography, attacker = s.empires[0];
    if (!d || !attacker) throw new Error('missing population fixture');
    d.devastation = new Map(Array.from({ length: 100 }, (_, c) => [c, { start: 0, until: 180, origin: c, attacker }]));
    tickPopulationFlow(s);
    expect(d.devastation.size).toBe(100);
    expect(d.devastation.keys().next().value).toBe(80);
    tickPopulationFlow(s);
    expect(d.devastation.keys().next().value).toBe(60);
  });
  it("displays troop units as thousands", () => { expect(formatTroops(120)).toBe("120k"); });
  it("displays people in units that step up with size", () => {
    expect(formatPopulation(0.00085)).toBe("850"); expect(formatPopulation(0.015)).toBe("15k"); expect(formatPopulation(0.45)).toBe("450k");
    expect(formatPopulation(1.2)).toBe("1.2M"); expect(formatPopulation(12.5)).toBe("12.5M"); expect(formatPopulation(345)).toBe("345M");
    expect(formatPopulation(1420)).toBe("1.42B"); expect(formatPopulation(0.9999)).toBe("1M");
  });
  it("starts countries at their real population for the date", () => { const s=fixture(); expect(s.empires[0]?.population).toBeCloseTo(79,6); expect(s.empires.reduce((sum,e)=>sum+(e.population??0),0)).toBeCloseTo(120,6); });
  it("armies never outnumber the people", () => { const s=fixture(); const e=s.empires[0]; if (!e) throw new Error("missing empire"); e.population=0.01; expect(capOf(e)).toBeLessThanOrEqual(0.01*1000); expect(capOf(e)).toBeCloseTo(2); });
  it("uses France's 1805 period total", () => { expect(historicalPopulation("France", 1805)).toBe(29); });
  it("uses USSR's 1939 period total", () => { expect(historicalPopulation("USSR", 1939)).toBe(170); });
  it("does not reuse 1939 totals for modern Germany", () => { expect(historicalPopulation("Germany", 2026)).toBeGreaterThan(80); });
  it("uses the UN 2026 projection for India", () => { expect(historicalPopulation("India", 2026)).toBe(1476.625571); });
  it("uses official state totals instead of area-based estimates", () => { expect(historicalPopulation("California", 2026)).toBeGreaterThan(39); });
  it("marks unknown countries for biome-based estimates", () => { expect(historicalPopulation("Fictional Republic", 1939)).toBeNull(); });
  it("biome distribution preserves the country's historical total", () => {
    const s = fixture(); let total = 0;
    s.owner.forEach((id, c) => { if (id === 0) total += s.demography?.people[c] ?? 0; });
    expect(total).toBeCloseTo(79, 8);
  });
  it("adds distant demographic settlement hubs without adding fortified cities", () => {
    const s = fixture(), w = 180, h = 120, n = w * h;
    Object.assign(s.t, { w, h, terrain: new Uint8Array(n).fill(LAND), biome: new Uint8Array(n), mountain: new Uint8Array(n) });
    s.owner = new Int16Array(n).fill(0); s.empires.forEach(e => { e.cells = e.id === 0 ? n : 0; });
    s.capitalCities = [{ cell: 181, name: "Capital", x: 1.5, y: 1.5 }];
    s.importantCities = [[]]; s.towns = [];
    initializeDemography(s);
    const d = s.demography; if (!d) throw new Error("missing demography");
    const peaks = Array.from(d.urban ?? []).slice(n / 2).filter(v => v > 3);
    expect(peaks.length).toBeGreaterThan(30);
    expect(Array.from(d.roads ?? []).slice(n / 2).some(v => v > 0.5)).toBe(true);
    expect(s.importantCities[0]).toEqual([]);
    expect(Array.from(d.people).reduce((a, b) => a + b, 0)).toBeCloseTo(s.empires[0]?.population ?? 0, 8);
  });
  it("initializes countryless land with exactly zero people and baseline", () => {
    const s = fixture(); s.owner[11] = -1; initializeDemography(s);
    expect(s.demography?.people[11]).toBe(0);
    expect(s.demography?.baseline[11]).toBe(0);
    let total = 0; s.owner.forEach((id, c) => { if (id === 0) total += s.demography?.people[c] ?? 0; });
    expect(total).toBeCloseTo(79, 8);
  });
  it("retains real residents on countryless land", () => {
    const s = fixture(), d = s.demography; if (!d) throw new Error("missing demography");
    s.owner[11] = -1; d.people[11] = 10;
    const troops = new Float32Array(s.owner.length).fill(1), out = new Float32Array(s.owner.length);
    populationDisplayField(s, troops, out, new Float32Array(s.owner.length));
    expect(out[11]).toBeGreaterThan(0); expect(populatedLand(s, 11)).toBe(true);
    expect(out[12]).toBeGreaterThan(0);
  });
  it("does not spread population into an empty owned cell", () => {
    const s = fixture(), d = s.demography; if (!d) throw new Error("missing demography");
    d.people[11] = 0; d.people[12] = 10;
    const out = new Float32Array(s.owner.length);
    populationDisplayField(s, new Float32Array(s.owner.length), out, new Float32Array(s.owner.length));
    expect(out[11]).toBe(0); expect(out[12]).toBeGreaterThan(0);
  });
  it("reads release and conquest ownership live without repopulating empty land", () => {
    const s = fixture(); expect(populatedLand(s, 11)).toBe(true);
    releaseCell(s, 11); expect(populatedLand(s, 11)).toBe(true);
    capture(s, 11, 1); expect(populatedLand(s, 11)).toBe(true);
    expect(s.owner[11]).toBe(1);
    const out = new Float32Array(s.owner.length);
    populationDisplayField(s, new Float32Array(s.owner.length), out, new Float32Array(s.owner.length));
    expect(out[11]).toBeGreaterThan(0); // real surviving residents, not newly invented people
  });
  it("keeps the display field with countries when switching the player", () => {
    const s = fixture(), a = new Float32Array(s.owner.length), b = new Float32Array(s.owner.length);
    const troops = new Float32Array(s.owner.length), tmp = new Float32Array(s.owner.length);
    populationDisplayField(s, troops, a, tmp); switchCountry(s, 1);
    populationDisplayField(s, troops, b, tmp);
    expect(Array.from(b)).toEqual(Array.from(a)); expect(s.owner[15]).toBe(0);
  });
  it("smooths density across political borders", () => {
    const s = fixture(), d = s.demography; if (!d) throw new Error("missing demography");
    d.people.fill(1); const out = new Float32Array(s.owner.length), troops = new Float32Array(s.owner.length);
    d.people[15] = 1000;
    populationDisplayField(s, troops, out, new Float32Array(s.owner.length));
    expect(out[14]).toBeGreaterThan(1); expect(out[15]).toBeGreaterThan(700);
  });
  it("masks water, bridges and excluded land, not country identities", () => {
    const s = fixture(); s.t.terrain[11] = 0;
    s.t.bridge = new Uint8Array(s.owner.length); s.t.bridge[12] = 1;
    s.t.playable = new Uint8Array(s.owner.length).fill(1); s.t.playable[13] = 0;
    s.owner[14] = 500;
    for (const c of [11, 12, 13]) expect(populatedLand(s, c)).toBe(false);
    expect(populatedLand(s, 14)).toBe(true); expect(populatedLand(s, 15)).toBe(true);
  });
  it("temperate land is more fertile than desert", () => { expect(BIOME_CAPACITY[0]).toBe(1.5); expect(BIOME_CAPACITY[4]).toBe(0.15); });
  it("tundra supports less population than taiga", () => { expect(BIOME_CAPACITY[5]).toBe(0.03); expect(BIOME_CAPACITY[3]).toBe(0.4); });
  it("mountains have low carrying capacity", () => { expect(BIOME_CAPACITY[6]).toBe(0.05); });
  it("tropical land has normal carrying capacity", () => { expect(BIOME_CAPACITY[1]).toBe(1); });
  it("steppe has lower carrying capacity than tropical land", () => { expect(BIOME_CAPACITY[2]).toBe(0.8); });
  it("classifies geographic desert and tundra", () => { const s = fixture(); expect(biomeAt(s.t, 20)).toBe(4); expect(biomeAt(s.t, 30)).toBe(5); });
  it("fertile cells hold more people than desert cells outside cities", () => { const s = fixture(); expect(s.demography?.people[11]).toBeGreaterThan(s.demography?.people[21] ?? 0); });
  it("conquest transfers local people, without killing civilians", () => {
    const s = fixture(), a = s.empires[0], b = s.empires[1]; if (!a || !b) throw new Error("missing empires");
    const population = b.population ?? 0, amount = s.demography?.people[15] ?? 0;
    capture(s, 15, 0);
    expect(b.population).toBeCloseTo(population - amount); expect((a.population ?? 0) + (b.population ?? 0)).toBeCloseTo(120);
    expect(b.civilianLosses).toBe(0);
  });
  it("population sets the recruitment limit", () => { const e = fixture().empires[0]; if (!e) throw new Error("missing empire"); expect(capOf(e)).toBeCloseTo(50+50*79/120*100); });
  it("launching and recalling armies adds no deaths", () => { const s = fixture(); launch(s, 0, 1, 10); endWar(s, 0, 1); expect(s.empires[0]?.militaryCasualties).toBe(0); });
  it("counts a loss once for its victim and its attacker", () => { const s = fixture(); recordMilitaryLoss(s, 1, 2.5, 0); expect(s.empires[1]?.militaryCasualties).toBe(2.5); expect(s.empires[0]?.killsInflicted).toBe(2.5); });
  it("ignores invalid and negative casualties", () => { const s = fixture(); recordMilitaryLoss(s, 0, -5); recordMilitaryLoss(s, 0, NaN); expect(s.empires[0]?.militaryCasualties).toBe(0); });
  it("civilian deaths cannot exceed local population", () => {
    const s = fixture(), amount = s.demography?.people[15] ?? 0;
    expect(civilianDeaths(s, 15, 4)).toBe(amount); expect(s.demography?.people[15]).toBe(0);
    expect(civilianDeaths(s, 15, 1)).toBe(0); expect(s.empires[1]?.civilianLosses).toBe(amount);
  });
  it("prolonged sieges reduce local civilian population once per day", () => {
    const s = fixture(), c = s.capital[1];
    if (c < 0) throw new Error("missing capital");
    s.tick = 1; canTakeCity(s, c, 0, 10, 100, () => 1);
    const before = s.demography?.people[c] ?? 0;
    s.tick = 2; canTakeCity(s, c, 0, 10, 100, () => 1);
    const after = s.demography?.people[c] ?? 0;
    expect(after).toBeLessThan(before);
    canTakeCity(s, c, 0, 10, 100, () => 1); expect(s.demography?.people[c]).toBe(after);
  });
  it("grants 20 percent home-biome defense", () => { const s = fixture(); expect(biomeCombat(s, 0, 1, 15).defense).toBe(1.2); });
  it("reduces home-biome defender losses by 15 percent", () => { const s = fixture(); expect(biomeCombat(s, 0, 1, 15).defenderLoss).toBe(0.85); });
  it("increases unfamiliar-biome attrition by 25 percent", () => { const s = fixture(); const a = s.empires[0]; if (a) a.homeBiome = 4; expect(biomeCombat(s, 0, 1, 15).attrition).toBe(1.25); });
  it("increases extreme-biome attrition by 40 percent and slows attacks", () => { const s = fixture(); expect(biomeCombat(s, 0, 1, 35).attrition).toBe(1.4); expect(biomeCombat(s, 0, 1, 35).attack).toBe(0.7); });
  it("missiles cause population-based civilian and military losses", () => { const s = fixture(); applyBlast(s, { id: 1, owner: 0, from: 0, target: 18, launchTick: 0, impactTick: 0 }); expect(s.empires[1]?.civilianLosses).toBeGreaterThan(0); expect(s.empires[1]?.militaryCasualties).toBeGreaterThan(0); });
  it("displaces civilians away from missile blasts while conserving country population", () => {
    const s = fixture(), beforeCell = s.demography?.people[18] ?? 0, beforeCountry = s.empires[1]?.population ?? 0;
    const moved = displacePopulation(s, 18, 1, 0.35, 0);
    expect(moved).toBeGreaterThan(0);
    expect(s.demography?.people[18]).toBeLessThan(beforeCell);
    expect(s.empires[1]?.population).toBeCloseTo(beforeCountry, 6);
    let sum = 0; s.owner.forEach((id, c) => { if (id === 1) sum += s.demography?.people[c] ?? 0; });
    expect(sum / beforeCountry).toBeCloseTo(1, 3);
  });
  it("country switching keeps populations and casualties with the country", () => {
    const s = fixture(), france = s.empires[1]; recordMilitaryLoss(s, 1, 3); switchCountry(s, 1);
    expect(s.empires[0]).toBe(france); expect(s.empires[0]?.population).toBeCloseTo(41); expect(s.empires[0]?.militaryCasualties).toBe(3);
  });
  it("adds troop concentrations into the local density field", () => {
    const s = fixture();
    s.tokens = { divisions: [], garrisons: [{ empire: 0, enemy: 1, cell: 12, strength: 200 }], nextId: 1 };
    const field = buildTroopField(s);
    expect(field[12]).toBeGreaterThan(0.05);
    expect(field[13]).toBeGreaterThan(0);
    expect(field[39]).toBe(0);
  });
  it("population grows in peacetime", () => {
    const s = fixture();
    const total = () => s.empires.reduce((sum, e) => sum + (e.population ?? 0), 0), before = total();
    tickPopulationFlow(s);
    expect(total()).toBeGreaterThan(before);
  });
  it("ice never grows while fertile biomes do", () => {
    expect(BIOME_GROWTH[7]).toBe(0);
    expect(BIOME_GROWTH[0] ?? 0).toBeGreaterThan(BIOME_GROWTH[4] ?? 0);
  });
  it("moves civilians away from war fronts while conserving world population", () => {
    const s = fixture();
    const beforeCountry = Array.from(s.demography?.people ?? []).reduce((a,b)=>a+b,0);
    const borderCell = 15; // column 5, borders country 0 at column 4
    const beforeBorder = s.demography?.people[borderCell] ?? 0;
    openWar(s, 0, 1);
    rebuildFlowBorder(s);
    tickPopulationFlow(s);
    expect(s.demography?.people[borderCell]).toBeLessThan(beforeBorder);
    const sum = Array.from(s.demography?.people ?? []).reduce((a,b)=>a+b,0);
    expect(sum / beforeCountry).toBeCloseTo(1, 3);
  });
  it("inverts Mercator map coordinates accurately for reference overlays", () => {
    const bounds = { west: -180, east: 180, south: -58, north: 78 };
    const [x, y] = projectLocation(13.4, 52.5, 1000, 500, bounds);
    const [lon, lat] = invertLocation(x, y, 1000, 500, bounds);
    expect(lon).toBeCloseTo(13.4, 4);
    expect(lat).toBeCloseTo(52.5, 4);
  });
  it("refugees cross into peaceful foreign land and update national totals", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    d.people.fill(0); d.people[14]=10; s.empires.forEach(e=>{e.population=e.id===0?10:0;});
    s.t.terrain.fill(0); s.t.terrain[14]=LAND; s.t.terrain[15]=LAND;
    expect(displacePopulation(s,14,0,0.2)).toBeCloseTo(2);
    expect(d.people[14]).toBe(8); expect(d.people[15]).toBe(2);
    expect(s.empires[0]?.population).toBe(8); expect(s.empires[1]?.population).toBe(2);
    expect(d.movements?.[0]?.to).toBe(15);
  });
  it("flight cannot teleport over water", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    s.t.terrain.fill(0); s.t.terrain[14]=LAND; s.t.terrain[16]=LAND; d.people.fill(0); d.people[14]=10;
    expect(displacePopulation(s,14,0,0.2)).toBe(0); expect(d.people[14]).toBe(10);
  });
  it("peaceful migration settles toward cities across borders", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    d.people.fill(0); d.people[14]=10; d.urban=new Float32Array(s.owner.length).fill(1); d.urban[15]=30;
    s.t.terrain.fill(0); s.t.terrain[14]=LAND; s.t.terrain[15]=LAND; tickPopulationFlow(s);
    expect(d.people[15]).toBeGreaterThan(0); expect((d.people[14]??0)+(d.people[15]??0)).toBeCloseTo(10);
  });
  it("reinitialization stays deterministic", () => { const s = fixture(), people = Array.from(s.demography?.people ?? []); initializeDemography(s); expect(Array.from(s.demography?.people ?? [])).toEqual(people); });
  it("a strike leaves lasting damage for 180 days at ground zero, even after conquest", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    applyBlast(s,{id:1,owner:0,from:0,target:18,launchTick:0,impactTick:0});
    expect(d.devastation?.get(18)?.until).toBe(s.tick+180);
    expect(devastationAt(s,18)).toBe(1);
    capture(s,18,0); s.tick+=90;
    expect(devastationAt(s,18)).toBeCloseTo(0.5);
    s.tick+=90; tickPopulationFlow(s);
    expect(devastationAt(s,18)).toBe(0); expect(d.devastation?.has(18)).toBe(false);
  });
  it("blast flight rejects enemies and neutral borders but permits allies", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    s.t.terrain.fill(0); s.t.terrain[14]=LAND; s.t.terrain[15]=LAND; d.people.fill(0); d.people[14]=10;
    expect(displacePopulation(s,14,0,0.2,-1,new Set([0]))).toBe(0);
    s.allies.add(1);
    expect(displacePopulation(s,14,0,0.2,-1,new Set([0]))).toBeCloseTo(2);
    s.allies.delete(1); openWar(s,0,1); d.people[14]=10;
    expect(displacePopulation(s,14,0,0.2)).toBe(0);
  });
  it("devastated cells cannot immediately refill through migration or growth", () => {
    const s=fixture(), d=s.demography; if (!d) throw new Error("missing demography");
    d.people.fill(0); d.people[11]=10;
    d.devastation=new Map([[12,{start:s.tick,until:s.tick+180,origin:12,attacker:s.empires[1]}]]);
    tickPopulationFlow(s); expect(d.people[12]).toBe(0);
  });
});
import { classifyBiomeRgb } from "./populationOverlay";
describe("map-referenced biome colours", () => {
  it("reference colours resolve to their exact ecological classes", () => {
    expect(classifyBiomeRgb(129, 66, 41, 25)).toBe(4);
    expect(classifyBiomeRgb(178, 178, 178, 70)).toBe(7);
    expect(classifyBiomeRgb(0, 70, 0, 0)).toBe(1);
  });
});
