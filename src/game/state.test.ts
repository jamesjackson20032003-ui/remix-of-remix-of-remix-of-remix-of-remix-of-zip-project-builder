import { describe, expect, it, vi, afterAll, beforeAll } from "vitest";
import { available, capture, createGame, currentWars, isAtWar, launch, openWar, playerExpand, pruneDormantWars, reinforceOffensive, setReserve, spawnPlayer, spectate, tick, tickPhases } from "./state";
import { CONFIG } from "./config";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { LEADERS } from "./leaders";
import { rotateMarket } from "./equipmentMarket";

// These tests cover other mechanics; rulers' and marshals' legions stay out of the fighting here.
const assaultMin = LEADERS.assaultMin;
beforeAll(() => { LEADERS.assaultMin = Infinity; });
afterAll(() => { LEADERS.assaultMin = assaultMin; });

const w = 11;
const h = 7;
const at = (x: number, y: number) => y * w + x;

function fixture(withFord: boolean) {
  const river = new Uint8Array(w * h);
  const ford = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) river[at(5, y)] = 1;
  if (withFord) ford[at(5, 3)] = 1;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(w * h).fill(LAND),
    waterDist: new Uint16Array(w * h), landDist: new Uint16Array(w * h),
    river, ford, riverWide: new Uint8Array(w * h),
    continent: new Int32Array(w * h), continents: [{ id: 0, size: w * h }],
    shore: new Uint8Array(w * h), landCount: w * h - h + Number(withFord),
  };
  const sc: Scenario = {
    id: "river-test", name: "River test", map: { src: "", width: w, height: h },
    player: { name: "You", color: "#f5c542" }, empires: [], alliances: [],
    winShare: 0.7, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc); s.combatMode = "fronts"; return s;
}

describe("player settings during initialization", () => {
  it("ignores reserve changes and exposes no troops when the player is absent", () => {
    const s = fixture(false);
    s.empires = [];
    expect(() => setReserve(s, 0.2)).not.toThrow();
    expect(s.empires).toHaveLength(0);
    expect(available(s)).toBe(0);
    expect(reinforceOffensive(s, 1, 100)).toBe("No troops available");
    spectate(s);
    expect(s.phase).toBe("spawn");
    s.phase = "play";
    expect(tickPhases(s)).toBeNull();
  });
  it("still applies reserve settings and clamps to the existing cap", () => {
    const s = fixture(false);
    const e = s.empires[0];
    if (!e) throw new Error("Missing fixture player");
    setReserve(s, 0.2);
    expect(e.reserveShare).toBe(0.2);
    expect(available(s)).toBe(400);
    setReserve(s, 1);
    expect(e.reserveShare).toBe(CONFIG.maxReserve);
    setReserve(s, -1);
    expect(e.reserveShare).toBe(0);
  });
  it("rejects countryless ownership maps before exposing an invalid game", () => {
    const s = fixture(false);
    s.t.initialOwner = new Int16Array(w * h).fill(-1);
    expect(() => createGame(s.t, s.sc)).toThrow("This map has no countries");
  });
});

describe("rivers as obstacles", () => {
  it("immediately removes defeated-country war and treaty pairs without touching surviving pairs", () => {
    const s = fixture(false), player = s.empires[0];
    if (!player) throw new Error("Missing player");
    s.empires.push({ ...player, id: 1, alive: true, isPlayer: false, cells: 1 }, { ...player, id: 2, alive: true, isPlayer: false, cells: 1 });
    player.alive = true;
    s.owner[0] = 1;
    const deadPair = 1, livePair = 2;
    for (const pairs of [s.wars, s.allies, s.naps, s.defensivePacts]) { if (pairs instanceof Map) { pairs.set(deadPair, 0); pairs.set(livePair, 0); } else { pairs.add(deadPair); pairs.add(livePair); } }
    s.truces = new Map([[deadPair, 100], [livePair, 100]]);
    s.godWarUntil = new Map([[deadPair, 100], [livePair, 100]]);
    s.flow.target = 1;
    capture(s, 0, 0);
    expect(s.empires[1]?.alive).toBe(false);
    for (const pairs of [s.wars, s.allies, s.naps, s.defensivePacts, s.truces, s.godWarUntil]) {
      expect(pairs.has(deadPair)).toBe(false); expect(pairs.has(livePair)).toBe(true);
    }
    expect(s.flow.target).toBeNull();
  });
  it("does not claim or expand across a river without a ford", () => {
    const s = fixture(false);
    expect(spawnPlayer(s, at(4, 3))).toBeNull();
    expect(s.owner[at(6, 3)]).toBe(-1);
    playerExpand(s, 1);
    for (let i = 0; i < 25; i++) tick(s);
    expect(s.owner[at(5, 3)]).toBe(-1);
    expect(s.owner[at(6, 3)]).toBe(-1);
    expect(s.owner[at(0, 3)]).toBe(0);
  });

  it("allows expansion through a ford", () => {
    const s = fixture(true);
    expect(spawnPlayer(s, at(4, 3))).toBeNull();
    playerExpand(s, 1);
    for (let i = 0; i < 25; i++) tick(s);
    expect(s.owner[at(5, 3)]).toBe(0);
    expect(s.owner[at(6, 3)]).toBe(0);
  });
});

describe("stable military fronts", () => {
  it("uses random repeated draws across the whole open-land border", () => {
    const advance = (draws: number[]) => {
      const s = fixture(false);
      s.t.river.fill(0);
      s.t.landCount = w * h;
      s.phase = "play";
      for (let y = 0; y < h; y++) for (let x = 0; x < 5; x++) {
        s.owner[at(x, y)] = 0;
        s.empires[0].cells++;
      }
      s.capital[0] = at(0, 3);
      launch(s, 0, -1, 20);
      rotateMarket(s, () => 0.5); // Equipment rotation is independent of the frontier draw sequence under test.
      let call = 0;
      const random = vi.spyOn(Math, "random").mockImplementation(() => {
        const draw = draws[Math.min(call, draws.length - 1)] ?? 0;
        call++;
        return draw;
      });
      try { tick(s); } finally { random.mockRestore(); }
      return Array.from({ length: h }, (_, y) => y).filter((y) => s.owner[at(5, y)] === 0);
    };
    expect(advance([0.01, 0.2, 0.4])).toEqual([0, 1, 2]);
    expect(advance([0.99, 0.99, 0.99, 0.99, 0.99, 0.99])).toEqual([6]);
  });

  it("advances on both disconnected sections of a broad front", () => {
    const s = fixture(false);
    s.t.river.fill(0);
    s.t.landCount = w * h;
    s.sc.empires.push({
      name: "Defender",
      color: "#cc3344",
      personality: { aggression: 0, expandBias: 0, naval: 0 },
    });
    s.empires.push({
      id: 1,
      name: "Defender",
      color: [204, 51, 68],
      troops: 60,
      cells: 0,
      alive: true,
      isPlayer: false,
      personality: { aggression: 0, expandBias: 0, naval: 0 },
      nextThink: 9999,
      reserveShare: 0.2,
    });
    s.phase = "play";
    s.empires[0].troops = 500;
    for (let y = 0; y < h; y++) {
      if (y === 3) continue;
      for (let x = 0; x < w; x++) {
        const id = x < 5 ? 0 : 1;
        s.owner[at(x, y)] = id;
        s.empires[id].cells++;
      }
    }
    launch(s, 0, 1, 300);
    // Wars grind slowly now: over several ticks both sections should advance.
    const random = vi.spyOn(Math, "random").mockImplementation(() => 0.01 + ((s.tick * 37) % 97) / 100);
    try { for (let i = 0; i < 40; i++) tick(s); } finally { random.mockRestore(); }
    expect([0, 1, 2].some((y) => s.owner[at(5, y)] === 0)).toBe(true);
    expect([4, 5, 6].some((y) => s.owner[at(5, y)] === 0)).toBe(true);
  });
});

describe("historical opening wars", () => {
  it("ignores scenario opening wars: play starts at peace", () => {
    const t = fixture(false).t;
    t.river.fill(0);
    t.initialOwner = new Int16Array(w * h);
    t.initialOwner.fill(0);
    for (let y = 0; y < h; y++) for (let x = 6; x < w; x++) t.initialOwner[at(x, y)] = 1;
    t.playable = new Uint8Array(w * h).fill(1);
    const sc: Scenario = {
      id: "opening-war", name: "Opening war", map: { src: "", width: w, height: h },
      player: { name: "You", color: "#f5c542" },
      empires: [
        { name: "North", color: "#aa3333", personality: { aggression: 0.8, expandBias: 0, naval: 0 } },
        { name: "South", color: "#3355aa", personality: { aggression: 0.7, expandBias: 0, naval: 0 } },
      ],
      alliances: [], initialWars: [["North", "South"]], winShare: 0.7,
      aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500,
    };
    const s = createGame(t, sc);
    expect(spawnPlayer(s, at(8, 3))).toBeNull();
    expect(s.empires[0].name).toBe("South");
    expect(currentWars(s)).toHaveLength(0); // scenarios start at peace
  });
});

describe("dormant AI war pruning", () => {
  function threeWay() {
    const t = fixture(false).t;
    t.river.fill(0);
    t.initialOwner = new Int16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t.initialOwner[at(x, y)] = x < 3 ? 0 : x < 7 ? 1 : 2;
    const sc: Scenario = {
      id: "dormant", name: "Dormant", map: { src: "", width: w, height: h },
      player: { name: "West", color: "#3355aa" },
      empires: [
        { name: "West", color: "#3355aa", personality: { aggression: 0, expandBias: 0, naval: 0 } },
        { name: "Mid", color: "#55aa33", personality: { aggression: 0, expandBias: 0, naval: 0 } },
        { name: "East", color: "#aa3333", personality: { aggression: 0, expandBias: 0, naval: 0 } },
      ],
      alliances: [], winShare: 1, aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500,
    };
    const s = createGame(t, sc);
    s.phase = "play"; s.spectator = true; s.culturesOn = false;
    for (const e of s.empires) { e.isPlayer = false; e.nextThink = 999999; }
    return s;
  }

  it("concludes white peace after 300 ticks when AI belligerents share no border, army or fleet", () => {
    const s = threeWay();
    openWar(s, 0, 2); // separated by Mid (1)
    expect(isAtWar(s, 0, 2)).toBe(true);
    s.tick = CONFIG.dormantWarTicks - 1;
    pruneDormantWars(s);
    expect(isAtWar(s, 0, 2)).toBe(true);
    s.tick = CONFIG.dormantWarTicks;
    pruneDormantWars(s);
    expect(isAtWar(s, 0, 2)).toBe(false);
  });

  it("keeps wars open when countries share a border, have a fleet in transit, or involve a player", () => {
    const s = threeWay();
    s.empires[0].isPlayer = true;
    openWar(s, 0, 2); // dormant, but involves the player
    openWar(s, 1, 2); // AI-vs-AI, but shares a border
    s.tick = CONFIG.dormantWarTicks + 50;
    pruneDormantWars(s);
    expect(isAtWar(s, 0, 2)).toBe(true);
    expect(isAtWar(s, 1, 2)).toBe(true);
    s.empires[0].isPlayer = false;
    s.fleets.push({ id: 99, empire: 0, troops: 50, landing: at(9, 3), region: 0, port: at(1, 3), path: Int32Array.from([at(1, 3), at(9, 3)]), pos: 0, wait: 0, target: 2, mode: "sea" });
    s.tick += CONFIG.dormantWarTicks;
    pruneDormantWars(s);
    expect(isAtWar(s, 0, 2)).toBe(true);
  });
});