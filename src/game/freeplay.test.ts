import { describe, expect, it } from "vitest";
import { createGame, spawnPlayer, tick } from "./state";
import { FREEPLAY, settleCountry, findSettlementSite } from "./freeplay";
import { FREEPLAY_SCENARIOS, scenarioById, ATLANTIC } from "./scenarios";
import { LAND, type Terrain } from "./terrain";
import { evictions, MAX_RECENT, MAX_SAVES, type SaveMeta } from "./saveStore";

function land(w = 120, h = 90): Terrain {
  const n = w * h, terrain = new Uint8Array(n).fill(LAND);
  return {
    rowLat: new Float32Array(h), w, h, terrain, waterDist: new Uint16Array(n).fill(9), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, setupWarnings: [],
  } as unknown as Terrain;
}
const sc = { ...ATLANTIC, id: "test:freeplay", freeplay: true, randomNames: false, aiSpawn: { minRegion: 10, minDistance: 20 } };

describe("freeplay", () => {
  it("offers a freeplay version of real maps, resolvable by id", () => {
    expect(FREEPLAY_SCENARIOS.length).toBeGreaterThan(10);
    for (const f of FREEPLAY_SCENARIOS) { expect(f.freeplay).toBe(true); expect(scenarioById(f.id)).toBe(f); }
  });
  it("starts unclaimed and the player founds a country on open land", () => {
    const s = createGame(land(), sc);
    expect(s.owner.every((o) => o === -1)).toBe(true);
    expect(spawnPlayer(s, 45 * 120 + 60)).toBeNull();
    expect(s.phase).toBe("play");
    expect(s.empires[0]!.cells).toBeGreaterThan(0);
    expect(s.empires.filter((e) => e.alive && !e.isPlayer).length).toBeGreaterThanOrEqual(FREEPLAY.minFounders - 1);
  });
  it("keeps founding countries on free land, away from existing borders", () => {
    const s = createGame(land(), sc);
    spawnPlayer(s, 45 * 120 + 60);
    const before = s.empires.length, owned = s.owner.slice();
    const id = settleCountry(s);
    expect(id).toBe(before);
    const cap = s.capital[id]!;
    expect(owned[cap]).toBe(-1);
    for (let c = 0; c < owned.length; c++) if (owned[c]! >= 0) expect(Math.hypot((c % 120) - (cap % 120), Math.floor(c / 120) - Math.floor(cap / 120))).toBeGreaterThan(FREEPLAY.buffer - 3);
    for (let i = 0; i < FREEPLAY.every * 3; i++) tick(s);
    expect(s.empires.length).toBeGreaterThan(before + 1);
  });
  it("stops when no free land or no slot is left", () => {
    const s = createGame(land(), sc);
    spawnPlayer(s, 45 * 120 + 60);
    s.owner.fill(0);
    expect(findSettlementSite(s)).toBe(-1);
    expect(settleCountry(s)).toBe(-1);
  });
});

describe("save limits", () => {
  const meta = (id: string, kind: SaveMeta["kind"], savedAt: number): SaveMeta => ({ id, kind, playId: id, name: "m", scenarioId: "x", country: "c", tick: 1, savedAt });
  it("refuses a 16th manual save", () => {
    const full = Array.from({ length: MAX_SAVES }, (_, i) => meta(`m${i}`, "manual", i));
    expect(() => evictions(full, meta("new", "manual", 99))).toThrow("full");
    expect(evictions(full.slice(1), meta("new", "manual", 99))).toEqual([]);
  });
  it("auto-saves overwrite their own playthrough and never use manual slots", () => {
    const full = Array.from({ length: MAX_SAVES }, (_, i) => meta(`m${i}`, "manual", i));
    expect(evictions([...full, meta("auto:a", "auto", 5)], meta("auto:a", "auto", 9))).toEqual([]);
  });
  it("drops the oldest recently played game beyond the limit", () => {
    const recent = Array.from({ length: MAX_RECENT }, (_, i) => meta(`auto:${i}`, "auto", i + 1));
    expect(evictions(recent, meta("auto:new", "auto", 99))).toEqual(["auto:0"]);
  });
});
