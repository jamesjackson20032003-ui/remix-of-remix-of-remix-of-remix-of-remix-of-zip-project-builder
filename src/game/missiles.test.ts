import { describe, expect, it } from "vitest";
import { createGame, tick } from "./state";
import { LAND, SEA, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";
import { aiMissiles, applyBlast, buildSam, buildSilo, frontTarget, interceptChance, launchMissile, launchNuke, nukePrice, launchSalvo, missileReach, missileState, missileTroops, nationwideTarget, setAutoMissiles, stepMissiles } from "./missiles";
import { CONFIG } from "./config";
import { foundTown } from "./warfare";

function game(w = 40) {
  const h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n,
  };
  const sc: Scenario = {
    id: "m", name: "M", map: { src: "", width: w, height: h }, player: { name: "You", color: "#f5c542" },
    empires: [], alliances: [], winShare: 0.7, aiSpawn: { minRegion: 100, minDistance: 5 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  s.phase = "play"; s.capital[0] = 5 * w + 2; s.owner[s.capital[0]] = 0; s.empires[0].cells = 1; s.empires[0].troops = 500000;
  s.treasury.coins[0] = 1_000_000; s.goods.stock.steel[0] = 1_000_000;
  return s;
}

describe("missiles", () => {
  it("sets the impact flash duration to 10 game seconds", () => {
    expect(CONFIG.missiles.flashTicks / CONFIG.ticksPerSec).toBe(10);
  });

  it("keeps a crater for 20 seconds of game time and removes it at the deadline", () => {
    const s = game(), ms = missileState(s);
    ms.craters.push({ cell: 30, x: 30.5, y: 0.5, radius: 3, owner: 0, tick: s.tick });
    expect(CONFIG.missiles.craterTicks / CONFIG.ticksPerSec).toBe(20);
    s.tick += 20 * CONFIG.ticksPerSec - 1;
    stepMissiles(s);
    expect(ms.craters).toHaveLength(1);
    s.tick++;
    stepMissiles(s);
    expect(ms.craters).toHaveLength(0);
  });

  it("costs troops, flies, then leaves a crater at the target", () => {
    const s = game();
    const target = 5 * 40 + 30;
    const m = launchMissile(s, 0, target);
    expect(typeof m).not.toBe("string");
    expect(s.empires[0].troops).toBeLessThanOrEqual(500000 - CONFIG.missiles.cost);
    expect(missileState(s).craters).toHaveLength(0);
    for (let i = 0; i < 20; i++) tick(s);
    expect(missileState(s).inFlight).toHaveLength(0);
    expect(missileState(s).craters[0].cell).toBe(target);
  });

  it("a missile hitting water splashes without leaving a crater", () => {
    const s = game();
    const target = 5 * 40 + 30;
    s.t.terrain[target] = SEA;
    const m = launchMissile(s, 0, target);
    expect(typeof m).not.toBe("string");
    for (let i = 0; i < 20; i++) tick(s);
    expect(missileState(s).inFlight).toHaveLength(0);
    expect(missileState(s).craters).toHaveLength(0);
  });

  it("has no cooldown: two launches in a row both succeed", () => {
    const s = game();
    expect(typeof launchMissile(s, 0, 10)).not.toBe("string");
    expect(typeof launchMissile(s, 0, 20)).not.toBe("string");
  });

  it("silos can be built in peacetime, and auto silos fire at the enemy", () => {
    const s = game(), w = 40;
    s.empires[1] ??= { ...s.empires[0], id: 1, name: "Foe" } as never;
    s.empires[1].alive = true;
    for (let c = 0; c < s.owner.length; c++) s.owner[c] = c % w >= 20 ? 1 : 0;
    s.empires[0].troops = 10_000_000;
    s.treasury.coins[0] = 1_000_000; s.goods.stock.steel[0] = 1_000_000;
    expect(typeof buildSilo(s, 0)).not.toBe("string");
    s.wars.set(Math.min(0, 1) * 4096 + 1, 0);
    expect(typeof buildSilo(s, 0)).not.toBe("string");
    setAutoMissiles(s, 0, true);
    tick(s);
    expect(missileState(s).inFlight.some((m) => m.owner === 0 && s.owner[m.target] === 1)).toBe(true);
  });
});

function withFoe() {
  const s = game(), w = 40;
  s.empires[1] ??= { ...s.empires[0], id: 1, name: "Foe", isPlayer: false } as never;
  s.empires[1].alive = true; s.empires[1].troops = 500000;
  s.treasury.coins[1] = 1_000_000; s.goods.stock.steel[1] = 1_000_000;
  for (let c = 0; c < s.owner.length; c++) if (c % w >= 20) s.owner[c] = 1;
  return s;
}

describe("missile blast", () => {
  it("kills exposed troops and damages cities, forts and launch sites", () => {
    const s = withFoe(), w = 40;
    const city = 5 * w + 30; s.capitalAt[city] = 1;
    s.fort = new Uint8Array(s.owner.length); s.fort[city + 1] = 1;
    s.tokens ??= { divisions: [], garrisons: [], nextId: 1 };
    s.tokens.divisions.push({ id: 1, empire: 1, cell: city, strength: 500 } as never);
    const ms = missileState(s);
    ms.silos = [{ cell: city - 1, owner: 1, next: 0 }];
    ms.sams = [{ cell: city + 2, owner: 1, next: 0 }];
    s.empires[1].troops = 1000; s.empires[1].isPlayer = true; // player countries never auto-rebuild air defense
    s.wars.set(1, 0); // already at war, so no retaliatory launch
    applyBlast(s, { id: 9, owner: 0, from: s.capital[0], target: city, launchTick: 0, impactTick: 0 });
    expect(s.empires[1].troops).toBe(575);
    expect(s.tokens.divisions).toHaveLength(1);
    expect(s.tokens.divisions[0]?.strength).toBe(75);
    expect(s.empires[1].militaryCasualties).toBe(425);
    expect(s.siegeProgress[city]).toBeGreaterThan(0);
    expect(s.fort[city + 1]).toBe(0);
    expect(ms.silos).toHaveLength(0);
    expect(ms.sams).toHaveLength(0);
  });

  it("can strike a country across the water", () => {
    const s = withFoe(), w = 40;
    for (let y = 0; y < 10; y++) for (let x = 12; x < 20; x++) { s.t.terrain[y * w + x] = 0; s.owner[y * w + x] = -1; }
    s.wars.set(1, 0);
    const target = frontTarget(s, 0, s.capital[0]);
    expect(s.owner[target]).toBe(1);
    expect(typeof launchMissile(s, 0, target)).not.toBe("string");
  });
});

describe("nuclear warheads", () => {
  it("creates a nuclear explosion over water without turning water into land", () => {
    const s = game(), target = 5 * 40 + 30;
    s.empires[0].troops = 3000;
    s.t.terrain[target] = SEA;
    const missile = launchNuke(s, 0, target);
    if (typeof missile === "string") throw new Error(missile);
    s.tick = missile.impactTick;
    stepMissiles(s);
    expect(missileState(s).inFlight).toHaveLength(0);
    expect(missileState(s).craters[0]?.kind).toBe("nuke");
    expect(missileState(s).craters[0]?.cell).toBe(target);
    expect(s.t.terrain[target]).toBe(SEA);
  });
  it("spends reserves first when reserves cover the fixed 3,000,000 cost", () => {
    const s = game(); s.empires[0].troops = 3500;
    s.offensives.push({ id: 1, from: 0, troops: 10000 } as never);
    expect(typeof launchNuke(s, 0, 30)).not.toBe("string");
    expect(s.empires[0].troops).toBe(500);
    expect(s.offensives[0]?.troops).toBe(10000);
    expect(launchNuke(s, 0, -1)).toBe("Off the map");
  });
  it("launches with 4,000k total and spends exactly 3M across reserves, armies and fleets", () => {
    const s = game(); s.empires[0].troops = 1000;
    s.offensives.push({ id: 1, from: 0, troops: 1500 } as never);
    s.fleets.push({ id: 2, empire: 0, troops: 1500 } as never);
    s.tokens = { divisions: [{ id: 1, army: 1, empire: 0, strength: 1500 } as never], garrisons: [], nextId: 2 };
    expect(missileTroops(s, 0)).toBe(4000);
    expect(typeof launchNuke(s, 0, 30)).not.toBe("string");
    expect(s.empires[0].troops).toBe(0);
    expect(s.offensives[0]?.troops).toBeCloseTo(500);
    expect(s.fleets[0]?.troops).toBeCloseTo(500);
    expect(s.tokens.divisions[0]?.strength).toBeCloseTo(500);
    expect(missileTroops(s, 0)).toBeCloseTo(1000);
  });
  it("rejects a nuclear launch below 3M total without spending any pool", () => {
    const s = game(); s.empires[0].troops = 999;
    s.offensives.push({ id: 1, from: 0, troops: 2000 } as never);
    expect(launchNuke(s, 0, 30)).toBe("Need 3,000,000 troops");
    expect(missileTroops(s, 0)).toBe(2999);
    expect(missileState(s).inFlight).toHaveLength(0);
  });
  it("funds consecutive conventional missiles from deployed troops without negative reserves", () => {
    const s = game(); s.empires[0].troops = 0;
    s.offensives.push({ id: 1, from: 0, troops: 2 } as never);
    expect(typeof launchMissile(s, 0, 30)).not.toBe("string");
    expect(typeof launchMissile(s, 0, 31)).not.toBe("string");
    expect(missileTroops(s, 0)).toBe(0);
    expect(s.empires[0].troops).toBe(0);
    expect(launchMissile(s, 0, 32)).toBe("Need 1,000 troops");
  });
  it("allows own and allied targets and keeps the 10x nuclear radius", () => {
    const s = withFoe(); s.allies.add(1); s.empires[0].troops = 6000;
    expect(typeof launchNuke(s, 0, s.capital[0])).not.toBe("string");
    expect(typeof launchNuke(s, 0, 230)).not.toBe("string");
    expect(missileReach(s).nukeBlastRadius).toBe(missileReach(s).blastRadius * 10);
    expect(s.empires[0].troops).toBe(0);
  });
  it("has a fixed 3M price regardless of troop cap, while dev-menu nukes stay free", () => {
    const s = game(); s.empires[0].cells = 10; s.empires[0].troops = 0;
    expect(nukePrice(s, 0)).toBe(3000);
    expect(launchNuke(s, 0, 230)).toBe("Need 3,000,000 troops");
    expect(typeof launchNuke(s, 0, 230, true)).not.toBe("string");
    expect(s.empires[0].troops).toBe(0);
  });

  it("makes the normal-radius land core unclaimed while preserving ownership outside it", () => {
    const w = 150, s = game(w), target = 5 * w + 75;
    s.empires[1] = { ...s.empires[0], id: 1, name: "Foe", isPlayer: false } as never;
    s.empires[1].alive = true; s.empires[1].troops = 10000;
    for (let c = 0; c < s.owner.length; c++) s.owner[c] = 1;
    s.owner[s.capital[0]] = 0; s.empires[0].cells = 1; s.empires[1].cells = s.owner.length - 1;
    s.wars.set(1, 0); s.fort = new Uint8Array(s.owner.length); s.fort[target] = 1;
    s.towns = [{ cell: target, x: 75.5, y: 5.5, owner: 1, founder: 1, name: "Ground Zero" }];
    s.townAt = new Int16Array(s.owner.length).fill(-1); s.townAt[target] = 0;
    s.tokens ??= { divisions: [], garrisons: [], nextId: 1 };
    s.tokens.divisions.push({ id: 1, empire: 1, cell: target, strength: 100 } as never);
    s.empires[0].troops = 3000;
    const missile = launchNuke(s, 0, target);
    if (typeof missile === "string") throw new Error(missile);
    s.tick = missile.impactTick; stepMissiles(s);
    expect(s.owner[target]).toBe(-1);
    expect(s.owner[target + 5]).toBe(-1);
    expect(s.owner[target + 7]).toBe(1);
    expect(s.fort[target]).toBe(0);
    expect(s.towns).toHaveLength(0);
    expect(s.tokens.divisions).toHaveLength(0);
    expect(missileState(s).craters[0]?.kind).toBe("nuke");
    expect(missileState(s).craters[0]?.radius).toBe(missileReach(s).nukeCraterRadius);
  });
});

describe("air defense", () => {
  it("a SAM in range intercepts a missile when the roll succeeds", () => {
    const s = withFoe(), w = 40;
    const ms = missileState(s);
    ms.sams = [{ cell: 5 * w + 30, owner: 1, next: 0 }];
    const rnd = Math.random; Math.random = () => 0;
    try {
      launchMissile(s, 0, 5 * w + 30);
      for (let i = 0; i < 20; i++) tick(s);
      expect(ms.inFlight).toHaveLength(0);
      expect(ms.intercepts?.[0].hit).toBe(true);
      expect(ms.craters).toHaveLength(0);
    } finally { Math.random = rnd; }
  });

  it("allies and own SAMs never shoot", () => {
    const s = withFoe(), w = 40;
    const ms = missileState(s);
    ms.sams = [{ cell: 5 * w + 4, owner: 0, next: 0 }];
    launchMissile(s, 0, 5 * w + 30);
    tick(s);
    expect(ms.inFlight).toHaveLength(1);
  });

  it("building a SAM costs troops and covers the capital first", () => {
    const s = game();
    const r = buildSam(s, 0);
    expect(typeof r).not.toBe("string");
    expect((r as { cell: number }).cell).toBe(s.capital[0]);
    expect(s.empires[0].troops).toBe(500000 - CONFIG.missiles.samCost);
  });
});

describe("two-tier air defense", () => {
  it("uses a 36-cell radar perimeter and a 26-cell engagement zone", () => {
    expect(CONFIG.missiles.samWarnRange).toBe(36);
    expect(CONFIG.missiles.samRange).toBe(26);
  });

  it("hit chance falls from 80% up close to 50% at the edge of the engagement zone", () => {
    expect(interceptChance(0)).toBeCloseTo(0.8);
    expect(interceptChance(26)).toBeCloseTo(0.5);
    expect(interceptChance(13)).toBeCloseTo(0.65);
    expect(interceptChance(40)).toBeCloseTo(0.5);
  });

  it("an interceptor flies toward the missile before the roll happens", () => {
    const s = withFoe(), w = 40, ms = missileState(s);
    ms.sams = [{ cell: 5 * w + 30, owner: 1, next: 0 }];
    launchMissile(s, 0, 5 * w + 30);
    tick(s);
    expect(ms.interceptors).toHaveLength(1);
    expect(ms.inFlight).toHaveLength(1);
    expect(ms.sams[0].ammo).toBe(1);
  });

  it("radar tracks a missile passing between 26 and 36 cells but never fires at it", () => {
    const w = 80, s = game(w);
    s.empires[1] ??= { ...s.empires[0], id: 1, name: "Foe", isPlayer: false } as never;
    s.empires[1].alive = true;
    for (let c = 0; c < s.owner.length; c++) if (c % w >= 40) s.owner[c] = 1;
    const ms = missileState(s);
    ms.sams = [{ cell: 5 * w + 42, owner: 1, next: 0 }];
    const m = launchMissile(s, 0, 5 * w + 12);
    if (typeof m === "string") throw new Error(m);
    for (let i = 0; i < 2; i++) tick(s);
    expect(ms.tracked?.has(m.id)).toBe(true);
    expect(ms.interceptors ?? []).toHaveLength(0);
    for (let i = 0; i < 5; i++) tick(s);
    expect(ms.craters).toHaveLength(1);
  });
});

describe("AI missiles", () => {
  /** Two computer countries at war (country 0 is switched to computer control for these checks). */
  function aiGame() {
    const s = withFoe(), w = 40;
    s.empires[0].isPlayer = false;
    s.empires[1].troops = 2000000;
    s.wars.set(1, 0);
    s.capital[1] = 5 * w + 35;
    return s;
  }

  it("an AI at war builds a silo and fires at its enemy", () => {
    const s = aiGame();
    aiMissiles(s, 1, () => 0);
    const ms = missileState(s);
    expect(ms.silos?.filter((x) => x.owner === 1)).toHaveLength(1);
    expect(ms.inFlight.some((m) => m.owner === 1 && s.owner[m.target] === 0)).toBe(true);
  });

  it("fires enough missiles at once to saturate the enemy SAM it targets", () => {
    const s = aiGame(), w = 40, ms = missileState(s);
    ms.sams = [{ cell: s.capital[0], owner: 0, next: 0 }];
    ms.silos = [0, 1, 2].map((k) => ({ cell: (k + 2) * w + 30, owner: 1, next: 0 }));
    aiMissiles(s, 1, () => 0);
    const strike = ms.inFlight.filter((m) => m.owner === 1);
    expect(strike).toHaveLength(CONFIG.missiles.samMagazine + 1);
    expect(strike.every((m) => m.target === s.capital[0])).toBe(true);
  });

  it("an ally at war with the same enemy joins the strike on the same target", () => {
    const s = aiGame(), w = 40, ms = missileState(s);
    s.empires[2] = { ...s.empires[1], id: 2, name: "Ally" } as never;
    for (let y = 0; y < 10; y++) s.owner[y * w + 25] = 2;
    s.allies.add(1 * 4096 + 2);
    s.wars.set(2, 0);
    ms.silos = [{ cell: 5 * w + 30, owner: 1, next: 0 }, { cell: 5 * w + 25, owner: 2, next: 0 }];
    aiMissiles(s, 1, () => 0.1);
    const first = ms.inFlight.find((m) => m.owner === 1);
    expect(first).toBeDefined();
    aiMissiles(s, 2, () => 0.1);
    const second = ms.inFlight.find((m) => m.owner === 2);
    expect(second?.target).toBe(first!.target);
  });

  it("never spends its troop reserve on missiles", () => {
    const s = aiGame(), w = 40, ms = missileState(s);
    s.empires[1].troops = 1000;
    ms.silos = [{ cell: 5 * w + 30, owner: 1, next: 0 }];
    aiMissiles(s, 1, () => 0);
    expect(ms.inFlight.filter((m) => m.owner === 1)).toHaveLength(0);
  });
});

describe("AI missiles and the player", () => {
  function playerWar() {
    const s = withFoe(), w = 40;
    s.empires[1].troops = 2000000;
    s.wars.set(1, 0);
    s.capital[1] = 5 * w + 35;
    return s;
  }

  it("a computer country at war with the player fires missiles at the player", () => {
    const s = playerWar(), w = 40, ms = missileState(s);
    ms.silos = [{ cell: 5 * w + 30, owner: 1, next: 0 }];
    for (let i = 0; i < 20; i++) aiMissiles(s, 1, () => 0);
    expect(ms.inFlight.filter((m) => m.owner === 1).length).toBeGreaterThan(0);
  });

  it("a computer strike never damages the player's cities", () => {
    const s = playerWar(), w = 40;
    const city = 5 * w + 18; s.capitalAt[city] = 0;
    applyBlast(s, { id: 9, owner: 1, from: s.capital[1], target: city, launchTick: 0, impactTick: 0 });
    expect(s.siegeProgress[city]).toBe(0);
  });

  it("the player can still strike any country", () => {
    const s = playerWar(), w = 40;
    const city = 5 * w + 30; s.capitalAt[city] = 1;
    applyBlast(s, { id: 9, owner: 0, from: s.capital[0], target: city, launchTick: 0, impactTick: 0 });
    expect(s.siegeProgress[city]).toBeGreaterThan(0);
  });
});

describe("peacetime arms buildup", () => {
  it("a rich computer country builds a silo with no war on", () => {
    const s = withFoe();
    s.empires[1].troops = 2000000;
    aiMissiles(s, 1, () => 0);
    expect(missileState(s).silos?.filter((x) => x.owner === 1)).toHaveLength(1);
  });

  it("stops at the smaller peacetime stockpile", () => {
    const s = withFoe();
    s.empires[1].troops = 5000000;
    for (let i = 0; i < 10; i++) aiMissiles(s, 1, () => 0);
    expect(missileState(s).silos?.filter((x) => x.owner === 1)).toHaveLength(CONFIG.missiles.ai.peaceSiloMax);
  });

  it("raises SAM sites in peacetime once a rival has missiles", () => {
    const s = withFoe(), ms = missileState(s);
    s.empires[1].troops = 2000000;
    ms.silos = [{ cell: s.capital[0], owner: 0, next: 0 }];
    aiMissiles(s, 1, () => 0);
    expect(ms.sams?.filter((x) => x.owner === 1).length).toBeGreaterThan(0);
  });

  it("a neutral SAM lets a missile aimed at someone else fly past", () => {
    const s = withFoe(), w = 40, ms = missileState(s);
    s.empires[2] = { ...s.empires[1], id: 2, name: "Bystander" } as never;
    for (let y = 0; y < 10; y++) for (let x = 10; x < 14; x++) s.owner[y * w + x] = 2;
    ms.sams = [{ cell: 5 * w + 12, owner: 2, next: 0 }];
    launchMissile(s, 0, 5 * w + 30);
    tick(s);
    expect(ms.interceptors ?? []).toHaveLength(0);
  });
});

describe("missile strike rules", () => {
  it("a strike on a neutral country starts a war", () => {
    const s = withFoe(), w = 40;
    s.wars.clear();
    applyBlast(s, { id: 9, owner: 0, from: s.capital[0], target: 5 * w + 30, launchTick: 0, impactTick: 0 });
    expect(s.wars.has(1)).toBe(true);
  });
  it("missiles alone never push a city siege past 70% of surrender", () => {
    const s = withFoe(), w = 40, city = 5 * w + 30; s.capitalAt[city] = 1;
    for (let i = 0; i < 20; i++) applyBlast(s, { id: i, owner: 0, from: s.capital[0], target: city, launchTick: 0, impactTick: 0 });
    expect(s.siegeProgress[city]).toBeLessThanOrEqual(CONFIG.citySurrenderLoss * 0.7);
  });
});

describe("puppets", () => {
  it("take a darker overlord shade and 'Puppet' name, then restore on liberation", async () => {
    const { makePuppet, liberatePuppet } = await import("./warfare");
    const s = withFoe(), orig = s.empires[1].name, col = [...s.empires[1].color];
    makePuppet(s, 0, 1);
    expect(s.empires[1].name).toBe(`Puppet ${orig}`);
    expect(s.empires[1].color[0]).toBeCloseTo(s.empires[0].color[0] * 0.76);
    liberatePuppet(s, 1);
    expect(s.empires[1].name).toBe(orig);
    expect(s.empires[1].color).toEqual(col);
  });
});

describe("unlimited structures", () => {
  function rich(w = 40) {
    const s = game(w);
    for (let c = 0; c < s.owner.length; c++) s.owner[c] = 0;
    s.empires[0].cells = s.owner.length; s.empires[0].troops = 1_000_000;
    return s;
  }
  it("builds more than the old 3-silo cap, in peacetime", () => {
    const s = rich();
    for (let i = 0; i < 6; i++) expect(typeof buildSilo(s, 0)).not.toBe("string");
    expect(missileState(s).silos?.filter((x) => x.owner === 0)).toHaveLength(6);
  });
  it("builds more than the old 4-SAM cap, even once land is covered", () => {
    const s = rich();
    for (let i = 0; i < 8; i++) expect(typeof buildSam(s, 0)).not.toBe("string");
    expect(missileState(s).sams?.filter((x) => x.owner === 0)).toHaveLength(8);
  });
  it("founds more than the old 4-city cap", () => {
    const s = rich(400);
    let n = 0;
    for (let i = 0; i < 8; i++) if (foundTown(s, 0, Math.random)) n++;
    expect(n).toBeGreaterThan(4);
  });
  it("caps computer countries at 10 silos and 10 SAM sites", () => {
    const s = rich();
    s.empires[0].isPlayer = false;
    for (let i = 0; i < 12; i++) { buildSilo(s, 0); buildSam(s, 0); }
    expect(missileState(s).silos?.filter((x) => x.owner === 0)).toHaveLength(10);
    expect(missileState(s).sams?.filter((x) => x.owner === 0)).toHaveLength(10);
  });
  it("caps computer countries at 10 founded cities", () => {
    const s = rich(1000);
    s.empires[0].isPlayer = false;
    for (let i = 0; i < 20; i++) foundTown(s, 0, Math.random);
    expect(s.towns!.filter((t) => t.owner === 0).length).toBe(10);
  });
});

describe("nationwide missile targeting", () => {
  function wide() {
    const s = withFoe(), w = 40;
    for (let c = 0; c < s.owner.length; c++) if (c % w < 20) s.owner[c] = 0;
    s.capital = Int32Array.from([s.capital[0], 5 * w + 36]);
    s.importantCities[1] = [{ cell: 2 * w + 28 }] as never;
    s.wars.set(1, 0);
    return s;
  }
  it("a capital roll (below 40%) hits the enemy capital", () => {
    const s = wide();
    expect(CONFIG.missiles.targeting.capital).toBe(0.4);
    expect(nationwideTarget(s, 0, [1], () => 0.39)).toBe(s.capital[1]);
  });
  it("an infrastructure roll (40%-75%) hits a city, SAM or silo anywhere in the country", () => {
    const s = wide(), w = 40;
    expect(CONFIG.missiles.targeting.infrastructure).toBe(0.35);
    missileState(s).sams = [{ cell: 8 * w + 38, owner: 1, next: 0 }];
    const hits = new Set<number>();
    for (const r of [0.41, 0.5, 0.6, 0.74]) { let first = true; hits.add(nationwideTarget(s, 0, [1], () => { if (first) { first = false; return r; } return r - 0.4; })); }
    for (const c of hits) expect([2 * w + 28, 8 * w + 38]).toContain(c);
    expect(hits.has(s.capital[1])).toBe(false);
  });
  it("an interior roll (75%+) lands deep inside enemy land, away from the border", () => {
    const s = wide(), w = 40;
    let n = 0;
    const seq = () => (n++ === 0 ? 0.9 : Math.random());
    for (let k = 0; k < 20; k++) {
      n = 0;
      const t = nationwideTarget(s, 0, [1], seq);
      expect(s.owner[t]).toBe(1);
      expect(t % w).toBeGreaterThanOrEqual(20 + CONFIG.missiles.targeting.interiorDepth);
    }
  });
  it("falls back to other targets when the capital is gone", () => {
    const s = wide();
    s.capital[1] = -1;
    expect(nationwideTarget(s, 0, [1], () => 0.1)).toBe(2 * 40 + 28);
  });
});

describe("missile speed and reach on bigger maps", () => {
  it("flies 5 cells per tick and intercepts at 10 cells per tick at the default size", () => {
    expect(CONFIG.missiles.cellsPerTick).toBe(5);
    expect(CONFIG.missiles.interceptorCellsPerTick).toBe(10);
    const r = missileReach({ t: { w: 40, h: 10 } as Terrain });
    expect(r.cellsPerTick).toBe(5);
    expect(r.samRange).toBe(26);
  });
  it("scales speed, SAM range and blast radius with the map so a strike takes the same time on a 4x-wide grid", () => {
    // 4x wider and taller than the default cell budget = 4x more cells for the same distance.
    const t = { w: 1600 * 4, h: 800 * 4 } as Terrain;
    const r = missileReach({ t });
    expect(r.cellsPerTick).toBeCloseTo(20);
    expect(r.samRange).toBeCloseTo(104);
    expect(r.blastRadius).toBe(24);
  });
});
