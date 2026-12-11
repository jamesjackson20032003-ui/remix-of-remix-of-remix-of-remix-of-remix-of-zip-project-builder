import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chaosInterval, setChaosMode, stepChaos } from "./chaos";
import { chaosIdentity, canAddCountry } from "./chaosIdentity";
import { godRevolt } from "./cultures";
import { onCapitalFallen } from "./warfare";
import { createGame, tick } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { flagLibrary } from "./flags";
import { LEADERS, createLeaderState } from "./leaders";
const assaultMin = LEADERS.assaultMin;
beforeAll(() => { LEADERS.assaultMin = Infinity; });
afterAll(() => { LEADERS.assaultMin = assaultMin; });

function fixture() {
  const w = 30, h = 12, n = w * h;
  const owner = new Int16Array(n);
  const grid = new Int16Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = y * w + x;
    owner[c] = x < 10 ? 1 : x < 20 ? 0 : 2;
    grid[c] = x < 5 ? 3 : owner[c];
  }
  const t: Terrain = { w, h, terrain: new Uint8Array(n).fill(LAND), initialOwner: owner,
    playable: new Uint8Array(n).fill(1), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), riverWide: new Uint8Array(n), ford: new Uint8Array(n), shore: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], landCount: n,
    cultureGrid: { names: ["Player", "France", "Target", "Brittany"], origin: ["", "", "", "France"], grid } };
  const sc: Scenario = { id: "chaos-test", name: "Chaos test", map: { src: "", width: w, height: h },
    player: { name: "Player", color: "#ffffff" }, empires: ["Player", "France", "Target"].map((name) => ({ name,
      color: "#4488aa", personality: { aggression: 0, expandBias: 0, naval: 0 } })),
    alliances: [], winShare: 1, aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500 };
  const s = createGame(t, sc);
  // The player's land sits between France and the Target, so France needs transit access to
  // march a column across it — columns never cross a peaceful third country.
  s.allies.add(1); // pairKey(0, 1)
  s.phase = "play"; s.combatMode = "fronts";
  s.empires.forEach((e) => { e.troops = 5000; e.nextThink = 99999; });
  const player = s.empires[0];
  if (!player) throw new Error("Missing player");
  player.isPlayer = true;
  return s;
}

describe("Chaos Mode", () => {
  it("uses 60–120 seconds (600–1200 ticks at normal speed)", () => {
    expect(chaosInterval(() => 0)).toBe(600);
    expect(chaosInterval(() => 1)).toBe(1200);
    expect(chaosInterval(() => 0.5)).toBe(900);
  });
  it("leaves normal play untouched", () => {
    const s = fixture(); s.tick = 1200;
    stepChaos(s, () => 0);
    expect(s.empires).toHaveLength(3);
    expect(s.wars.size).toBe(0);
  });
  it("also honours the two-minute country deadline", () => {
    const s = fixture(); setChaosMode(s, true);
    stepChaos(s, () => 1);
    s.tick = 1199; stepChaos(s, () => 1);
    expect(s.empires).toHaveLength(3);
    s.tick = 1200; stepChaos(s, () => 1);
    expect(s.empires).toHaveLength(4);
  });
  it("randomises AI leaders across cultures without renaming the player's court", () => {
    const s = fixture(); s.leaders = createLeaderState(s);
    const playerName = s.leaders.rulers[0]?.name;
    const aiName = s.leaders.rulers[1]?.name;
    setChaosMode(s, true); stepChaos(s, () => 0.5);
    expect(s.leaders.rulers[0]?.name).toBe(playerName);
    expect(s.leaders.rulers[1]?.name).not.toBe(aiName);
  });
  it("breaks a regional country only after its minute, never the player", () => {
    const s = fixture(); setChaosMode(s, true);
    const playerLand = Array.from(s.owner).map((owner) => owner === 0);
    stepChaos(s, () => 0);
    s.tick = 599; stepChaos(s, () => 0);
    expect(s.empires).toHaveLength(3);
    s.tick = 600; stepChaos(s, () => 0);
    expect(flagLibrary().some((f) => f.name === s.empires[3]?.name && f.id === s.empires[3]?.flagPick)).toBe(true);
    expect(s.empires[3]?.revolt).toEqual({ parent: 1, tick: 600 });
    expect(s.empires[3]?.cells).toBeGreaterThan(1);
    for (let c = 0; c < s.owner.length; c++) {
      if (playerLand[c]) expect(s.owner[c]).toBe(0);
    }
  });
  it("lets revolution states splinter only after a year", () => {
    const s = fixture(); setChaosMode(s, true);
    stepChaos(s, () => 0); s.tick = 600; stepChaos(s, () => 0);
    const rebels = s.empires[3]!; rebels.cells = Math.max(rebels.cells, 6);
    s.empires[1]!.isPlayer = true; s.empires[2]!.isPlayer = true; // isolate the rebels
    const before = s.empires.length;
    s.tick = 700; stepChaos(s, () => 0);
    rebels.revolt = { parent: 1, tick: 1200 };
    s.tick = 1300; stepChaos(s, () => 0);
    expect(s.empires.length).toBe(before);
    s.tick = 1900; stepChaos(s, () => 0);
    expect(s.empires.some((e) => e.revolt?.parent === 3)).toBe(true);
  });
  it("revolutionary wars end in annexation, never a puppet", () => {
    const s = fixture(); setChaosMode(s, true);
    stepChaos(s, () => 0); s.tick = 600; stepChaos(s, () => 0);
    onCapitalFallen(s, 1, 3, () => 0);
    expect(s.empires[1]?.alive).toBe(false);
    expect(s.overlord?.get(1)).toBeUndefined();
  });
  it("gives AI alliances a minute of life and protects player pacts", () => {
    const s = fixture(); setChaosMode(s, true);
    s.allies.add(4098); s.allies.add(1);
    stepChaos(s, () => 0);
    s.tick = 599; stepChaos(s, () => 0);
    expect(s.allies.has(4098)).toBe(true);
    s.tick = 600; stepChaos(s, () => 0);
    expect(s.allies.has(4098)).toBe(false);
    expect(s.allies.has(1)).toBe(true);
  });
  it("caps living countries at 250 and rejects oversized initial maps", () => {
    const s = fixture(); const template = s.empires[1];
    if (!template) throw new Error("Missing AI");
    while (s.empires.length < 250) s.empires.push({ ...template, id: s.empires.length, name: `Country ${s.empires.length}`, cells: 1 });
    expect(canAddCountry(s)).toBe(false);
    godRevolt(s, 1);
    expect(s.empires).toHaveLength(250);
    expect(() => createGame(s.t, { ...s.sc, empires: Array.from({ length: 251 }, () => s.sc.empires[0]).filter((e): e is Scenario["empires"][number] => !!e) })).toThrow("250-country limit");
  });
  it("allows a replacement when fewer than 250 remain alive", () => {
    const s = fixture(); const template = s.empires[1];
    if (!template) throw new Error("Missing AI");
    while (s.empires.length < 250) s.empires.push({ ...template, id: s.empires.length, alive: false, cells: 0 });
    expect(canAddCountry(s)).toBe(true);
    godRevolt(s, 1);
    expect(s.empires).toHaveLength(251);
  });
  it("uses unused names and their corresponding flags after regional names", () => {
    const s = fixture();
    const first = chaosIdentity(s, undefined, () => 0);
    expect(flagLibrary().some((f) => f.name === first.name && f.id === first.flagPick)).toBe(true);
    const template = s.empires[1];
    if (!template) throw new Error("Missing AI");
    s.empires.push({ ...template, ...first, id: 3 });
    const next = chaosIdentity(s, first.name, () => 0);
    expect(next.name).not.toBe(first.name);
    expect(next.flagPick).not.toBe(first.flagPick);
  });
  it("launches a bounded distant expedition and it arrives without taking transit land", () => {
    const s = fixture(); setChaosMode(s, true);
    stepChaos(s, () => 0);
    s.tick = 100; stepChaos(s, () => 0);
    expect(s.fleets.some((f) => f.empire === 1 && f.target === 2 && f.mode === "land")).toBe(true);
    expect(s.fleets.find((f) => f.empire === 1)?.troops).toBe(1250);
    expect(s.empires[1]?.troops).toBe(3750);
    setChaosMode(s, false);
    // Observe arrival itself: sixty days of later fighting can legitimately end the offensive.
    for (let i = 0; i < 60 && !s.offensives.some((o) => o.from === 1 && o.target === 2); i++) tick(s);
    expect(s.offensives.some((o) => o.from === 1 && o.target === 2)).toBe(true);
    for (let y = 0; y < s.t.h; y++) for (let x = 10; x < 20; x++) expect(s.owner[y * s.t.w + x]).toBe(0);
  });
});