import { describe, expect, it, afterAll, beforeAll } from "vitest";
import { capOf, createGame, currentWars, distantAttack, godPeace, godWar, isAtWar, playerTap, spectate, tick } from "./state";
import { CONFIG } from "./config";
import { LAND, SEA, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { COUNTRIES_ASIA, countryOwnerAsia } from "./asiaModern.data";
import { COUNTRIES_USA_STATES, stateOwner, usaNeighborOwner } from "./usaStates.data";
import { LEADERS } from "./leaders";

// These tests cover other mechanics; rulers' and marshals' legions stay out of the fighting here.
const assaultMin = LEADERS.assaultMin;
beforeAll(() => { LEADERS.assaultMin = Infinity; });
afterAll(() => { LEADERS.assaultMin = assaultMin; });

function fixture(sea = false, transit = true) {
  const w = 30, h = 12, n = w * h;
  const terrain = new Uint8Array(n).fill(LAND);
  const owner = new Int16Array(n);
  const shore = new Uint8Array(n);
  const continent = new Int32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = y * w + x;
    // Columns may never cross a third country without access, so by default the middle is unclaimed land.
    owner[c] = x < 8 ? 0 : x < 22 ? (transit ? -1 : 1) : 2;
    if (sea && x >= 8 && x < 22) { terrain[c] = SEA; owner[c] = -1; continent[c] = -1; }
    if (sea && (x === 7 || x === 22)) shore[c] = 1;
    if (sea && x >= 22) continent[c] = 1;
  }
  const t: Terrain = { w, h, terrain, initialOwner: owner, playable: Uint8Array.from(terrain, (v) => Number(v === LAND)),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n),
    riverWide: new Uint8Array(n), shore, continent, continents: [{ id: 0, size: 96 }, { id: 1, size: 96 }], landCount: n };
  const sc: Scenario = { id: "transport-test", name: "Transport test", map: { src: "", width: w, height: h },
    player: { name: "You", color: "#555555" }, empires: ["Origin", "Transit", "Target"].map((name) => ({ name, color: "#4488aa",
      personality: { aggression: 0, expandBias: 0, naval: 0 } })), alliances: [], winShare: 1,
    aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500 };
  const s = createGame(t, sc);
  s.combatMode = "fronts";
  spectate(s);
  s.empires.forEach((e) => { e.troops = 5000; e.nextThink = 99999; });
  return s;
}

describe("distant troop attacks", () => {
  it.each(["fronts", "tokens"] as const)("creates a multi-cell beachhead only after a dot boat lands in %s", (mode) => {
    const s = fixture(true);
    s.combatMode = mode;
    s.capitalAt.fill(-1); s.importantAt.fill(-1);
    expect(distantAttack(s, 0, 2, 2500)).toBeNull();
    const fleet = s.fleets[0];
    if (!fleet) throw new Error("Missing fleet");
    const port = fleet.port;
    const landing = fleet.landing;
    expect(s.offensives.some((o) => o.beachhead)).toBe(false);
    expect(s.tokens?.bases?.some((b) => b.kind === "beachhead") ?? false).toBe(false);
    arrivalTick(s);
    const army = s.offensives.find((o) => o.from === 0 && o.target === 2);
    expect(army?.beachhead).toBe(true);
    expect(army?.port).toBe(port);
    const r = Math.floor(CONFIG.beachheadSize / 2);
    let held = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = landing % s.t.w + dx, y = Math.floor(landing / s.t.w) + dy;
      if (x >= 0 && y >= 0 && x < s.t.w && y < s.t.h && s.owner[y * s.t.w + x] === 0) held++;
    }
    expect(held).toBeGreaterThan(1);
    if (mode === "tokens") expect(s.tokens?.bases?.some((b) => b.kind === "beachhead" && b.cell === army?.origin)).toBe(true);
  });
  it("marches through transit land without claiming it, then establishes an attack", () => {
    const s = fixture();
    expect(distantAttack(s, 0, 2, 2500)).toBeNull();
    expect(s.fleets[0]?.mode).toBe("land");
    expect(s.offensives).toHaveLength(0);
    expect(currentWars(s)).toEqual([[0, 2]]);
    tick(s);
    expect(s.fleets).toHaveLength(1);
    expect(s.offensives).toHaveLength(0);
    for (let i = 0; i < 45; i++) tick(s);
    expect(s.fleets).toHaveLength(0);
    expect(s.offensives.some((o) => o.from === 0 && o.target === 2)).toBe(true);
    expect(s.offensives.some((o) => o.beachhead)).toBe(false);
    for (let y = 0; y < 12; y++) for (let x = 8; x < 22; x++) expect(s.owner[y * 30 + x]).toBe(-1);
  });
  it("sends boats to an enemy coast and attacks only after landing", () => {
    const s = fixture(true);
    godWar(s, 0, 2);
    expect(s.fleets).toHaveLength(2);
    expect(s.fleets.every((f) => f.mode === "sea" && s.owner[f.landing] === f.target)).toBe(true);
    expect(s.offensives).toHaveLength(0);
    for (let i = 0; i < 26; i++) tick(s);
    expect(s.fleets).toHaveLength(0);
    // A landing can capture the capital before day 26; puppeting now ends every army of that war.
    expect(s.offensives.some((o) => (o.from === 0 && o.target === 2) || (o.from === 2 && o.target === 0)) || s.overlord?.get(0) === 2 || s.overlord?.get(2) === 0).toBe(true);
  });
  it("recalls both land and sea transports when peace is made", () => {
    for (const sea of [false, true]) {
      const s = fixture(sea);
      godWar(s, 0, 2);
      expect(currentWars(s)).toHaveLength(1);
      godPeace(s, 0, 2);
      expect(s.fleets).toHaveLength(0);
      expect(currentWars(s)).toHaveLength(0);
      expect(s.empires[0].troops).toBe(Math.min(5000, capOf(s.empires[0])));
      for (let i = 0; i < 35; i++) tick(s);
      expect(s.offensives).toHaveLength(0);
    }
  });
  it("player taps can send land convoys without a shared border", () => {
    const s = fixture();
    expect(playerTap(s, 6 * 30 + 26, 0.5)).toContain("Troops march");
    expect(s.fleets[0]?.target).toBe(2);
  });
  it("never moves land convoys through an impassable river", () => {
    const s = fixture();
    for (let y = 0; y < 12; y++) s.t.river[y * 30 + 15] = 1;
    expect(distantAttack(s, 0, 2, 2500)).toContain("No reachable");
    expect(s.fleets).toHaveLength(0);
    expect(s.empires[0].troops).toBe(5000);
  });
});

const pk = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);
const arrivalTick = (s: ReturnType<typeof fixture>) => { let t = 0; while (s.fleets.length && t < 200) { tick(s); t++; } return t; };

describe("column speed and aborted expeditions", () => {
  it("crosses ocean cells at 3.25 cells per tick without skipping the destination", () => {
    expect(CONFIG.shipSpeedSea).toBe(3.25);
    const s = fixture(true);
    distantAttack(s, 0, 2, 2500);
    const f = s.fleets[0];
    const start = f.pos;
    tick(s);
    expect(f.pos - start).toBe(3);
    tick(s);
    expect(f.pos - start).toBe(6);
    expect(arrivalTick(s)).toBeLessThan(10);
    expect(s.offensives.some((o) => o.from === 0 && o.target === 2)).toBe(true);
  });
  it("never marches through a country it is not at war with or allied to; allies give full speed", () => {
    const neutral = fixture(false, false);
    expect(distantAttack(neutral, 0, 2, 2500)).toContain("No reachable");
    expect(neutral.fleets).toHaveLength(0);
    const allied = fixture(false, false);
    allied.allies.add(pk(0, 1));
    distantAttack(allied, 0, 2, 2500);
    expect(arrivalTick(allied)).toBe(30);
  });
  it("a column blocked by a new war turns home, clears its target and disbands into the reserve", () => {
    const s = fixture(false, false);
    s.allies.add(pk(0, 1));
    distantAttack(s, 0, 2, 2500);
    for (let i = 0; i < 10; i++) tick(s);
    const f = s.fleets[0], troops = f.troops;
    s.allies.delete(pk(0, 1));
    s.wars.set(pk(0, 1), s.tick);
    tick(s);
    expect(f.homebound).toBe(true);
    expect(f.target).toBeUndefined();
    expect(currentWars(s).some(([a, b]) => pk(a, b) === pk(0, 2))).toBe(true); // the declared war stays
    expect(s.fleets.some((x) => x.target === 2)).toBe(false); // but no phantom traveling lockout
    let before = 0;
    for (let i = 0; i < 60 && s.fleets.length; i++) { before = s.empires[0].troops; tick(s); }
    expect(s.fleets).toHaveLength(0);
    expect(s.empires[0].troops).toBeGreaterThanOrEqual(Math.min(capOf(s.empires[0]), before + troops) - 1e-6);
    expect(s.offensives.some((o) => o.from === 0)).toBe(false);
  });
  it("ordinary neutral marches are not aborted just for lacking transit access", () => {
    const s = fixture();
    distantAttack(s, 0, 2, 2500);
    for (let i = 0; i < 20; i++) tick(s);
    expect(s.fleets[0]?.homebound).toBeUndefined();
  });
  it("peace refunds the coins travelling with a recalled transport", () => {
    const s = fixture();
    godWar(s, 0, 2);
    s.fleets[0].coins = 120;
    const before = s.treasury.coins[0] ?? 0;
    godPeace(s, 0, 2);
    expect(s.treasury.coins[0]).toBe(before + 120);
  });
});

/** Landlocked origin (x<4) next to an ally's coast (x 4..7), sea in the middle, target beyond. */
function portFixture() {
  const s = fixture(true);
  for (let y = 0; y < 12; y++) for (let x = 4; x < 8; x++) s.owner[y * 30 + x] = 1;
  s.empires.forEach((e) => { e.cells = s.owner.filter((o) => o === e.id).length; });
  s.allies.add(pk(0, 1));
  return s;
}

describe("allied-port embarkation", () => {
  it("marches to the ally's port, switches to sea at the embark index, and lands at the target shore", () => {
    const s = portFixture();
    expect(distantAttack(s, 0, 2, 2500)).toBeNull();
    const f = s.fleets[0];
    expect(f.embarkIndex).toBeGreaterThan(0);
    expect(s.owner[f.port]).toBe(1);
    expect(f.mode).toBe("land");
    let sawSea = false;
    for (let i = 0; i < 120 && s.fleets.length; i++) {
      tick(s);
      if (s.fleets[0]) {
        expect(s.fleets[0].mode).toBe(s.fleets[0].pos > f.embarkIndex! && s.fleets[0].pos < f.path.length - 1 ? "sea" : "land");
        sawSea ||= s.fleets[0].mode === "sea";
      }
    }
    expect(sawSea).toBe(true);
    const army = s.offensives.find((o) => o.from === 0 && o.target === 2);
    expect(army).toBeTruthy();
    expect(army?.origin).toBeGreaterThanOrEqual(0);
    expect(army?.beachhead).toBe(true);
    expect(army?.port).toBe(f.port);
  });
  it("turns home when the alliance ends before embarking and never takes allied land", () => {
    const s = portFixture();
    distantAttack(s, 0, 2, 2500);
    for (let i = 0; i < 3; i++) tick(s); // now inside the ally's land
    expect(s.owner[s.fleets[0].path[s.fleets[0].pos]]).toBe(1);
    s.allies.delete(pk(0, 1));
    tick(s);
    expect(s.fleets[0]?.homebound).toBe(true);
    for (let i = 0; i < 40 && s.fleets.length; i++) tick(s);
    expect(s.fleets).toHaveLength(0);
    expect(isAtWar(s, 0, 1)).toBe(false);
    for (let y = 0; y < 12; y++) for (let x = 4; x < 8; x++) expect(s.owner[y * 30 + x]).toBe(1);
  });
});

describe("new modern map data", () => {
  it("has exactly 50 US states, all with blue fills", () => {
    expect(COUNTRIES_USA_STATES).toHaveLength(50);
    expect(stateOwner("Alaska")).toBeGreaterThanOrEqual(0);
    expect(stateOwner("Hawaii")).toBeGreaterThanOrEqual(0);
    expect(stateOwner("District of Columbia")).toBe(stateOwner("Maryland"));
    for (const state of COUNTRIES_USA_STATES) {
      const color = parseInt(state.color.slice(1), 16);
      expect(color & 255).toBeGreaterThan(color >> 16);
    }
  });
  it("assigns Asia's main countries and separately includes Taiwan", () => {
    for (const name of ["China", "India", "Japan", "Taiwan", "Indonesia", "Pakistan", "Mongolia", "Russia", "South Korea", "Sudan", "Ethiopia", "Kenya", "Somalia", "Congo", "Dem. Rep. Congo"]) {
      expect(countryOwnerAsia(name)).toBeGreaterThanOrEqual(0);
    }
    expect(COUNTRIES_ASIA[countryOwnerAsia("China")].color).toBe("#d7473e");
    expect(COUNTRIES_ASIA[countryOwnerAsia("India")].color).toBe("#ef963e");
  });
  it("keeps Canada, Mexico and Caribbean owners separate from the 50 states", () => {
    for (const country of ["Canada", "Mexico", "Cuba", "Bahamas", "Haiti", "Dominican Rep.", "Jamaica", "Puerto Rico"]) {
      expect(usaNeighborOwner(country)).toBeGreaterThanOrEqual(50);
    }
  });
});