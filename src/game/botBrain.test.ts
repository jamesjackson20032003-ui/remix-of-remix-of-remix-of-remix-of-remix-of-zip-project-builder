import { describe, expect, it } from "vitest";
import { createGame, spawnPlayer, tick, setCombatMode } from "./state";
import { ATLANTIC } from "./scenarios";
import { LAND, type Terrain } from "./terrain";
import { HEGEMON_SHARE, aiCoalition, hegemonOf, treatyKind } from "./alliances";
import { BOT, botNuke, existentialThreat } from "./botBrain";
import { CONFIG } from "./config";

function land(w = 120, h = 90): Terrain {
  const n = w * h, terrain = new Uint8Array(n).fill(LAND);
  return {
    rowLat: new Float32Array(h), w, h, terrain, waterDist: new Uint16Array(n).fill(9), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, setupWarnings: [],
  } as unknown as Terrain;
}
const sc = { ...ATLANTIC, id: "test:freeplay", freeplay: true, randomNames: false, aiSpawn: { minRegion: 10, minDistance: 20 } };
const bots = (s: ReturnType<typeof createGame>) => s.empires.filter((e) => !e.isPlayer).reduce((n, e) => n + e.cells, 0);

describe("bots on open land", () => {
  for (const mode of ["fronts", "tokens"] as const) it(`claim unclaimed land from the start in ${mode}`, () => {
    const s = createGame(land(), sc);
    spawnPlayer(s, 45 * 120 + 60); setCombatMode(s, mode);
    const start = bots(s);
    for (let i = 0; i < 150; i++) tick(s);
    expect(bots(s)).toBeGreaterThan(start * 4);
    for (let i = 0; i < 500; i++) tick(s);
    // Once the map is full, no open-land army is left standing idle.
    if (!s.owner.some((o) => o < 0)) expect(s.offensives.filter((o) => o.target < 0 && !s.empires[o.from]!.isPlayer)).toEqual([]);
  });
});

describe("bot judgement", () => {
  const world = () => {
    const s = createGame(land(), sc);
    spawnPlayer(s, 45 * 120 + 60);
    // Three bots in vertical strips; bot 1 is a giant.
    const [a, b, c] = s.empires.filter((e) => !e.isPlayer).map((e) => e.id) as [number, number, number];
    for (const e of s.empires) { e.cells = 0; if (e.id !== a && e.id !== b && e.id !== c) e.alive = false; }
    for (let i = 0; i < s.owner.length; i++) { const x = i % 120, o = x < 60 ? a : x < 90 ? b : c; s.owner[i] = o; s.empires[o]!.cells++; }
    for (const id of [a, b, c]) s.capital[id] = 45 * 120 + (id === a ? 20 : id === b ? 75 : 105);
    s.flow.ready = false;
    return { s, a, b, c };
  };
  it("neighbours of a country holding over 30% of the land sign a defensive pact", () => {
    const { s, a, b, c } = world();
    expect(HEGEMON_SHARE).toBe(0.3);
    expect(hegemonOf(s)).toBe(a);
    expect(aiCoalition(s, a)).toBe(false);
    expect(aiCoalition(s, b)).toBe(true);
    expect(treatyKind(s, b, c)).toBe("defensive");
    expect(treatyKind(s, b, a)).toBe("none");
  });
  it("fires a nuclear warhead only under existential threat, and not twice in a row", () => {
    const { s, a, b } = world();
    s.empires[b]!.troops = CONFIG.missiles.nukeCost * 3;
    expect(existentialThreat(s, b)).toBe(false);
    expect(botNuke(s, b)).toBe(false);
    s.wars.set(Math.min(a, b) * 4096 + Math.max(a, b), s.tick);
    s.empires[a]!.troops = s.empires[b]!.troops * 5;
    expect(existentialThreat(s, b)).toBe(true);
    expect(botNuke(s, b)).toBe(true);
    expect(s.missiles!.inFlight.some((m) => m.kind === "nuke" && m.owner === b)).toBe(true);
    expect(botNuke(s, b)).toBe(false);
    expect(BOT.nukeGap).toBeGreaterThan(1000);
  });
});
