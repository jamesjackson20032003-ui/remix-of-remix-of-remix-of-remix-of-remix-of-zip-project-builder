import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame, godWar, setCombatMode, tick, tickPhases, type GameState } from "./state";
import type { CombatMode } from "./flow";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

function seeded(seed: number) {
  let r = seed;
  return () => ((r = Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
}

function world(mode: CombatMode) {
  const w = 48, h = 24, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => (c % w < 16 ? 0 : c % w < 32 ? 1 : 2)),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "phases-test", name: "Phases test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B", "C"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true; s.culturesOn = false;
  for (const e of s.empires) e.troops = 6000;
  setCombatMode(s, mode);
  godWar(s, 0, 1); godWar(s, 1, 2);
  return s;
}

const snapshot = (s: GameState) => ({
  tick: s.tick, owner: Array.from(s.owner), troops: s.empires.map((e) => Math.round(e.troops * 1000)),
  divisions: (s.tokens?.divisions ?? []).map((d) => [d.id, d.cell, Math.round(d.strength * 1000)]),
});

afterEach(() => vi.restoreAllMocks());

describe("game days split into frame-sized phases", () => {
  for (const mode of ["tokens", "fronts", "flow"] as const) {
    it(`${mode}: stepping every phase pause separately gives exactly the same game as whole days`, () => {
      vi.spyOn(Math, "random").mockImplementation(seeded(5));
      const whole = world(mode);
      const before = snapshot(whole);
      for (let d = 0; d < 40; d++) tick(whole);
      const expected = snapshot(whole);
      expect(expected.troops).not.toEqual(before.troops); // the days really simulated something

      vi.spyOn(Math, "random").mockImplementation(seeded(5));
      const stepped = world(mode);
      let pauses = 0;
      for (let d = 0; d < 40; d++) {
        for (const phase of tickPhases(stepped) ?? []) {
          const it = phase();
          if (it) while (!it.next().done) pauses++;
        }
      }
      expect(snapshot(stepped)).toEqual(expected);
      expect(expected.tick).toBe(40);
      if (mode === "tokens") expect(pauses).toBeGreaterThan(40); // the heavy Tokens work really is split
    });
  }
});
