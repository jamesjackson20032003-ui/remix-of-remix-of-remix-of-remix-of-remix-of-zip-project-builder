import { describe, expect, it } from "vitest";
import { createGame, openWar, rebuildCapitalIndex, type GameState } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { commandMult, createLeaderState, hireStirner, inPosition, LEADERS, legionDefense, legionRatio, legionTarget, marshalBonus, marchSpeed, noteCapture, orderLeader, orderRuler, orderRulerToFront, setMarshalFront, stepLeaders, stirnerCost, rulerRecruitMult, STIRNER } from "./leaders";
import { cleanCountryLeaders, TRAIT_FX, type CountryLeaders, type LeaderTrait } from "./leaderTraits";
import { leadershipFor } from "./leaderNames";
import { switchCountry } from "./switchCountry";

// Three countries side by side on a 30x10 strip: C0 x 0-9, C1 x 10-19, C2 x 20-29.
function game(date = "1805-01-01"): GameState {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "leaders", name: "Leaders", map: { src: "", width: w, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.9, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500, startDate: date,
  };
  const s = createGame(t, sc);
  s.phase = "play";
  const names = ["France", "Austrian Empire", "Prussia"];
  for (let i = 0; i < 3; i++) s.empires[i] = { ...s.empires[0], id: i, name: names[i], flagIdentity: names[i], isPlayer: i === 0, alive: true, troops: 100, cells: 100, personality: { aggression: 0, expandBias: 0, naval: 0 } } as never;
  for (let c = 0; c < n; c++) s.owner[c] = Math.floor((c % w) / 10);
  const cell = (x: number, y: number) => y * w + x;
  s.capital = Int32Array.from([cell(2, 5), cell(15, 5), cell(25, 5)]);
  s.capitalCities = [0, 1, 2].map((i) => ({ cell: s.capital[i]!, name: `${names[i]} capital`, x: 0, y: 0 }));
  s.importantCities = [[{ cell: cell(8, 2), name: "Second City", x: 0, y: 0 }], [], []];
  rebuildCapitalIndex(s);
  s.offensives = []; s.fleets = [];
  return s;
}
const runTicks = (s: GameState, n: number) => { for (let i = 0; i < n; i++) { s.tick++; stepLeaders(s); } };

describe("historical names", () => {
  it("matches rulers and marshals to country and year", () => {
    const fr = leadershipFor("France", 1805);
    expect(fr.ruler.name).toBe("Napoleon Bonaparte");
    expect(fr.marshals).toContain("Michel Ney");
    expect(leadershipFor("United States of America", 2026).ruler.name).toBe("Donald Trump");
    expect(leadershipFor("Union", 1861).ruler.name).toBe("Abraham Lincoln");
  });
  it("generates a culturally fitting name when no record exists", () => {
    const l = leadershipFor("Kingdom of Nowhere", 1500);
    expect(l.historical).toBe(false);
    expect(l.ruler.name.length).toBeGreaterThan(3);
    expect(new Set(l.marshals).size).toBe(l.marshals.length);
  });
});

describe("rulers", () => {
  it("marches with its guard between its own cities when ordered, at no troop cost in peace", () => {
    const s = game();
    s.leaders = createLeaderState(s);
    const r = s.leaders.rulers[0]!;
    expect(r.name).toBe("Napoleon Bonaparte");
    expect(r.city).toBe(s.capital[0]);
    orderRuler(s, 0, s.importantCities[0]![0]!.cell);
    expect(r.status).toBe("traveling");
    runTicks(s, 30);
    expect(r.status).toBe("resident");
    expect(r.city).toBe(s.importantCities[0]![0]!.cell);
    expect(s.empires[0]!.troops).toBe(100); // the journey cost no troops and caused no battle
  });

  it("flees to another city when its city falls, and goes into exile with no city left", () => {
    const s = game();
    s.leaders = createLeaderState(s);
    const r = s.leaders.rulers[0]!;
    s.owner[s.capital[0]!] = 1; // capital taken
    runTicks(s, 5);
    expect(r.status === "fleeing" || r.city === s.importantCities[0]![0]!.cell).toBe(true);
    s.owner[s.importantCities[0]![0]!.cell] = 1; // last city taken
    runTicks(s, 60);
    expect(r.status).toBe("exiled");
    expect(s.empires[0]!.alive).toBe(true);
  });
});

describe("field marshals", () => {
  it("grants +12% / +22% / +35% for 1, 2 and 3 stars", () => {
    expect(marshalBonus({ stars: 1 })).toBeCloseTo(0.12);
    expect(marshalBonus({ stars: 2 })).toBeCloseTo(0.22);
    expect(marshalBonus({ stars: 3 })).toBeCloseTo(0.35);
  });
  it("only applies the command bonus once the corps has marched into position, and earns stars from conquest", () => {
    const s = game();
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    const marshal = s.leaders.marshals.find((x) => x.empire === 0)!;
    expect(marshal.cell).toBe(s.capital[0]); // musters in the capital
    setMarshalFront(s, marshal.id, 1);
    expect(commandMult(s, 0, 1)).toBe(1); // still at the capital, 7 cells from the front
    runTicks(s, 12);
    expect(inPosition(s, 0, 1, marshal.cell)).toBe(true);
    // The corps attacks from its position, so the bonus scales with what is left of it.
    expect(commandMult(s, 0, 1)).toBeCloseTo(1 + marshalBonus(marshal) * (0.4 + 0.6 * legionRatio(s, 0, marshal, marshal.legion)));
    expect(commandMult(s, 0, 1)).toBeGreaterThan(1.2);
    expect(commandMult(s, 0, 2)).toBe(1);
    const startStars = marshal.stars;
    marshal.xp = 399;
    s.leaders.gains.set(0 * 4096 + 1, 5);
    while (s.tick % 10 !== 9) runTicks(s, 1);
    runTicks(s, 1); // award pass
    expect(marshal.stars).toBe(3);
    expect(startStars).toBeLessThan(3);
  });
  it("spreads two corps on the same front over different sectors", () => {
    const s = game();
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    const mine = s.leaders.marshals.filter((x) => x.empire === 0);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    for (const m of mine) setMarshalFront(s, m.id, 1);
    runTicks(s, 15);
    const cells = new Set(mine.map((m) => m.cell));
    expect(cells.size).toBe(mine.length);
    for (const m of mine) expect(inPosition(s, 0, 1, m.cell)).toBe(true);
  });
  it("hardens the ground around the legion", () => {
    const s = game();
    s.leaders = createLeaderState(s);
    runTicks(s, 1);
    const cap = s.capital[0]!;
    expect(legionDefense(s, cap)).toBeGreaterThan(1);
    expect(legionDefense(s, cap + 1)).toBeGreaterThan(1);
    expect(legionDefense(s, 9 * 30 + 9)).toBe(1); // far from any legion
  });
  it("loses 30% of its corps and falls back when overrun, and the marshal falls when the corps is destroyed", () => {
    const s = game();
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    runTicks(s, 1);
    const m = s.leaders.marshals.find((x) => x.empire === 0)!;
    const field = 3 * 30 + 5; // own open ground
    orderLeader(s, { kind: "marshal", id: m.id }, field);
    runTicks(s, 10);
    expect(m.cell).toBe(field);
    const before = m.legion.strength, troops = s.empires[0]!.troops;
    s.owner[field] = 1; // the enemy takes the corps' position
    const minAssault = LEADERS.assaultMin;
    LEADERS.assaultMin = 2; // no counter-attack this day, so only the overrun loss counts
    try { runTicks(s, 1); } finally { LEADERS.assaultMin = minAssault; }
    expect(m.legion.strength).toBeCloseTo(before * (1 - LEADERS.overrunLoss), 3);
    expect(s.empires[0]!.troops).toBeCloseTo(troops - before * LEADERS.overrunLoss, 3);
    expect(s.owner[m.cell]).toBe(0); // retreated onto own land, toward the capital
    expect(Math.abs(m.cell % 30 - 2) + Math.abs(Math.floor(m.cell / 30) - 5)).toBeLessThan(4);
    m.legion.strength = legionTarget(s, 0, { kind: "marshal", stars: m.stars }) * 0.2;
    m.path = []; m.step = 0; m.goal = m.cell; // holding its ground
    s.owner[m.cell] = 1;
    runTicks(s, 1);
    expect(s.leaders.marshals.includes(m)).toBe(false);
  });
  it("a defending legion loses 3% per cell taken beside it and kills 2% of its strength in attackers", () => {
    const s = game();
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    runTicks(s, 1);
    const r = s.leaders.rulers[0]!, guard = r.legion.strength, attackers = s.empires[1]!.troops;
    const beside = s.capital[0]! + 1;
    s.owner[beside] = 1;
    noteCapture(s, 1, 0, false, beside);
    expect(r.legion.strength).toBeCloseTo(guard * (1 - LEADERS.battleLoss), 5);
    expect(s.empires[1]!.troops).toBeCloseTo(attackers - guard * LEADERS.battleHit, 5);
  });
  it("follows the country when the player switches slots", () => {
    const s = game();
    s.leaders = createLeaderState(s);
    const prussia = s.leaders.rulers[2]!.name;
    switchCountry(s, 2);
    expect(s.leaders.rulers[0]!.name).toBe(prussia);
    expect(s.leaders.marshals.filter((x) => x.empire === 0).length).toBeGreaterThan(0);
  });
});

describe("ruler at the front", () => {
  it("leads the Royal Guard to the front for +15% and an heir succeeds when the guard is destroyed", () => {
    const s = game();
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    for (const m of s.leaders.marshals) setMarshalFront(s, m.id, -1);
    runTicks(s, 1);
    const r = s.leaders.rulers[0]!;
    orderRulerToFront(s, 0, 1);
    expect(r.status).toBe("campaigning");
    runTicks(s, 12);
    expect(inPosition(s, 0, 1, r.cell)).toBe(true);
    expect(commandMult(s, 0, 1)).toBeCloseTo(1 + LEADERS.rulerFrontBonus, 2);
    const old = r.name;
    r.legion.strength = legionTarget(s, 0, { kind: "ruler" }) * 0.2;
    s.owner[r.cell] = 1;
    runTicks(s, 1);
    expect(r.name).not.toBe(old);
    expect(r.reign).toBe(2);
    expect(r.status).toBe("resident");
  });
});

describe("leader march pace", () => {
  it("advances exactly as many cells per day as an ordinary division", async () => {
    const { marchSpeed } = await import("./leaders");
    const { CONFIG } = await import("./config");
    const s = { t: { w: 400, h: 300 } } as unknown as GameState;
    expect(marchSpeed(s)).toBe(CONFIG.tokens.marchCells);
    expect(marchSpeed(s)).toBe(2);
  });
});

describe("legions fight like divisions", () => {
  const setup = (mode: GameState["combatMode"]) => {
    const s = game();
    s.combatMode = mode;
    openWar(s, 0, 1);
    s.leaders = createLeaderState(s);
    const m = s.leaders.marshals.find((x) => x.empire === 0)!;
    s.leaders.marshals = [m];
    m.auto = false; m.front = 1; m.cell = 5 * 30 + 9; m.goal = m.cell; m.path = []; m.step = 0; // on the border with C1
    return s;
  };
  const taken = (s: GameState) => { let n = 0; for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === 0 && c % 30 >= 10) n++; return n; };

  it("a marshal's corps takes enemy land beside it in Tokens combat", () => {
    const s = setup("tokens");
    s.tick++; stepLeaders(s, () => 0);
    expect(taken(s)).toBeGreaterThan(0);
  });

  it("takes enemy land in the other combat modes too", () => {
    for (const mode of ["flow", "fronts"] as const) {
      const s = setup(mode);
      s.tick++; stepLeaders(s, () => 0);
      expect(taken(s)).toBeGreaterThan(0);
    }
  });
});

describe("leaders cross water", () => {
  it("a marshal ordered across a lake on its own land boats over and arrives", () => {
    const s = game();
    for (let y = 0; y < 10; y++) for (const x of [4, 5]) { const c = y * 30 + x; s.t.terrain[c] = 0; s.owner[c] = -1; }
    s.leaders = createLeaderState(s);
    const m = s.leaders.marshals.find((x) => x.empire === 0)!;
    s.leaders.marshals = [m];
    m.cell = 5 * 30 + 2; m.path = []; m.step = 0;
    const dest = 5 * 30 + 8;
    expect(orderLeader(s, { kind: "marshal", id: m.id }, dest)).not.toMatch(/No road/);
    runTicks(s, 40);
    expect(m.cell).toBe(dest);
  });
});

// One game day with a fixed die, so nothing random (not even Max Stirner's appearance roll) can move.
const quietDay = (s: GameState) => { s.tick++; stepLeaders(s, () => 0.5); };

describe("leader traits", () => {
  // A corps parked on its own open ground, out of any battle, so only its trait's own effect can change it.
  const parked = (traits: LeaderTrait[], worn = false) => {
    const s = game();
    s.leaders = createLeaderState(s);
    const m = s.leaders.marshals.find((x) => x.empire === 0)!;
    s.leaders.marshals = [m]; // one legion, so the guarded ground is only its own
    m.auto = false; m.traits = traits;
    m.cell = 5 * 30 + 5; m.goal = m.cell; m.path = []; m.step = 0;
    m.legion.engaged = -10; // quiet long enough to refill
    if (worn) m.legion.strength = legionTarget(s, 0, { kind: "marshal", stars: m.stars, size: m.size }) * 0.2;
    return { s, m };
  };

  it("Iron Wall makes the ground under the legion 40% harder to take", () => {
    const plain = parked([]), wall = parked(["ironwall"]);
    quietDay(plain.s); quietDay(wall.s);
    const cell = 5 * 30 + 5;
    expect(legionDefense(plain.s, cell)).toBeGreaterThan(1);
    expect((legionDefense(wall.s, cell) - 1) / (legionDefense(plain.s, cell) - 1)).toBeCloseTo(TRAIT_FX.ironwall, 5);
  });

  it("a Recruiter corps refills twice as fast as an ordinary one", () => {
    const plain = parked([], true), rec = parked(["recruiter"], true);
    const p0 = plain.m.legion.strength; quietDay(plain.s); const gainPlain = plain.m.legion.strength - p0;
    const p1 = rec.m.legion.strength; quietDay(rec.s); const gainRec = rec.m.legion.strength - p1;
    expect(gainPlain).toBeGreaterThan(0);
    expect(gainRec / gainPlain).toBeCloseTo(TRAIT_FX.recruiterRefill, 5);
  });

  it("a Recruiter ruler at court lifts recruitment by another 10%", () => {
    const s = game();
    s.leaders = createLeaderState(s);
    const r = s.leaders.rulers[0]!;
    expect(r.status).toBe("resident");
    expect(rulerRecruitMult(s, 0)).toBeCloseTo(LEADERS.courtRecruit, 5);
    r.traits = ["recruiter"];
    expect(rulerRecruitMult(s, 0)).toBeCloseTo(LEADERS.courtRecruit * TRAIT_FX.recruiterCourt, 5);
  });

  it("Blitz marches faster on alternate days and a Stateless Raider one tile faster every day", () => {
    const s = game();
    const base = marchSpeed(s);
    s.tick = 1;
    expect(marchSpeed(s, { traits: ["blitz"] })).toBe(base);
    s.tick = 2;
    expect(marchSpeed(s, { traits: ["blitz"] })).toBe(base + 1);
    expect(marchSpeed(s, { traits: ["statelessRaider"] })).toBe(base + TRAIT_FX.raiderSpeed);
    expect(marchSpeed(s, { traits: ["blitz", "statelessRaider"] })).toBe(base + 1 + TRAIT_FX.raiderSpeed);
  });
});

describe("map-maker leaders", () => {
  const staff: CountryLeaders = {
    ruler: { name: "Duke of Nowhere", title: "Archon", traits: ["ironwall"] },
    marshals: [
      { name: "Iron Ada", stars: 3, traits: ["ironwall"], size: 2 },
      { name: "Quick Bess", stars: 1, traits: ["blitz"] },
    ],
  };

  it("takes the field exactly as designed, without automatic marshals on top", () => {
    const s = game();
    s.empires[0]!.leaderDef = staff;
    s.leaders = createLeaderState(s);
    const r = s.leaders.rulers[0]!;
    expect([r.name, r.title, r.traits]).toEqual(["Duke of Nowhere", "Archon", ["ironwall"]]);
    const mine = s.leaders.marshals.filter((m) => m.empire === 0);
    expect(mine.map((m) => [m.name, m.stars])).toEqual([["Iron Ada", 3], ["Quick Bess", 1]]);
    expect(mine[0]!.traits).toEqual(["ironwall"]);
    expect(mine[0]!.size).toBe(2);
    expect(mine[1]!.size).toBeUndefined();
    // A country nobody designed still gets its historical commander and staff.
    expect(s.leaders.rulers[1]!.name).not.toBe("Duke of Nowhere");
    expect(s.leaders.marshals.filter((m) => m.empire === 1).length).toBeGreaterThan(0);
  });

  it("a designed corps size doubles that legion", () => {
    const s = game();
    s.empires[0]!.leaderDef = staff;
    s.leaders = createLeaderState(s);
    const ada = s.leaders.marshals.find((m) => m.name === "Iron Ada")!;
    expect(ada.legion.strength).toBeCloseTo(legionTarget(s, 0, { kind: "marshal", stars: 3, size: 2 }), 5);
    expect(ada.legion.strength).toBeCloseTo(2 * legionTarget(s, 0, { kind: "marshal", stars: 3, size: 1 }), 5);
  });

  it("keeps only usable fields from a saved or imported map", () => {
    const clean = cleanCountryLeaders({
      ruler: { name: "   ", title: "King", traits: ["blitz", "blitz", "nope"], size: 99 },
      marshals: [
        { name: "Ada", stars: 9, traits: ["ironwall"], size: 0.1 },
        { name: "Bess", stars: 0, stirner: true },
        { name: "Cy", stars: 2, stirner: true },
      ],
    });
    expect(clean?.ruler).toEqual({ title: "King", traits: ["blitz"], size: 3 });
    expect(clean?.marshals?.map((m) => [m.name, m.stars, m.size, !!m.stirner])).toEqual([
      ["Ada", 3, 0.5, false], ["Bess", 1, undefined, true], ["Cy", 2, undefined, false],
    ]);
    expect(cleanCountryLeaders({ ruler: { name: "" } })).toBeUndefined();
    expect(cleanCountryLeaders(null)).toBeUndefined();
  });
});

describe("Max Stirner", () => {
  // A map maker who placed Max Stirner himself on a country's staff.
  const placed = () => {
    const s = game();
    s.empires[0]!.leaderDef = { marshals: [{ name: STIRNER.name, stars: STIRNER.stars, traits: [...STIRNER.traits], stirner: true }] };
    s.leaders = createLeaderState(s);
    return s;
  };
  const brokenFree = () => {
    const s = placed();
    const m = s.leaders!.marshals.find((x) => x.stirner)!;
    openWar(s, 0, 1); // hostile ground only becomes unwalkable once the two are at war
    m.auto = false; m.cell = 5 * 30 + 5; m.goal = m.cell; m.path = []; m.step = 0;
    m.legion.strength = legionTarget(s, 0, { kind: "marshal", stars: m.stars, size: m.size }) * 0.05;
    s.owner[m.cell] = 1; // the enemy takes his ground with a corps too weak to fall back
    quietDay(s);
    return { s, m };
  };

  it("breaks free as a nomad instead of falling when his corps is destroyed", () => {
    const s0 = placed();
    const m0 = s0.leaders!.marshals.find((x) => x.stirner)!;
    expect(m0.name).toBe("Max Stirner");
    expect(m0.traits).toEqual([...STIRNER.traits]);
    const { s, m } = brokenFree();
    expect(s.leaders!.marshals.includes(m)).toBe(false);
    const nomad = s.leaders!.stirner?.nomad;
    expect(nomad?.name).toBe("Max Stirner");
    expect(nomad?.traits).toEqual([...STIRNER.traits]);
    expect(s.empires[0]!.alive).toBe(true);
  });

  it("a paying country hires the wandering nomad and he reforms his corps", () => {
    const { s } = brokenFree();
    const cost = stirnerCost(s, 2);
    const before = s.empires[2]!.troops;
    expect(hireStirner(s, 2)).toMatch(/Max Stirner/);
    expect(s.empires[2]!.troops).toBe(before - cost);
    const hired = s.leaders!.marshals.find((x) => x.stirner && x.empire === 2)!;
    expect(hired.name).toBe("Max Stirner");
    expect(hired.traits).toEqual([...STIRNER.traits]);
    expect(hired.legion.strength).toBeCloseTo(legionTarget(s, 2, { kind: "marshal", stars: hired.stars }) * STIRNER.hiredShare, 5);
    expect(s.leaders!.stirner?.nomad).toBeNull();
  });

  it("a map maker's Stirner keeps the random one out of the game", () => {
    const s = placed();
    for (let i = 0; i < 30; i++) { s.tick++; stepLeaders(s, () => 0); } // a die that always rolls the appearance chance
    expect(s.leaders!.marshals.filter((m) => m.stirner).length).toBe(1);
    expect(s.leaders!.stirner?.nomad).toBeNull();
  });
});
