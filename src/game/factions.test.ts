import { describe, expect, it } from "vitest";
import { canInvade, createGame, isAtWar, openWar } from "./state";
import { breakTreaty, proposeTreaty } from "./alliances";
import { factionLeaderMap, factionOf, factionsOf, sendSubsidy, trustOf, unifiedLabelInput } from "./factions";
import { labelsFromGrid } from "./gridAnalysis";
import { paletteFor } from "./glMap";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

function world(alliances: [string, string][] = []) {
  const w = 40, h = 10, n = w * h, side = (c: number) => Math.floor((c % w) / 10);
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => side(c)),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "f", name: "F", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B", "C", "D"].map((name, i) => ({ name, color: ["#110000", "#002200", "#000033", "#444444"][i]!, personality: { aggression: 0, expandBias: 0, naval: 0 } })),
    alliances, startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play";
  for (let c = 0; c < n; c++) s.owner[c] = side(c);
  for (const e of s.empires) { e.troops = 1000; e.nextThink = 999999; e.cells = 100; }
  return s;
}
const pk = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);

describe("factions", () => {
  it("unified view merges neighbouring allies into a single faction label", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.empires[2]!.troops = 9000;
    const inp = unifiedLabelInput(s);
    const labels = labelsFromGrid(inp.owner, s.t.w, s.t.h, inp.names);
    expect(labels.map((l) => l.id).sort()).toEqual([0, 2, 3]);
    expect(labels.find((l) => l.id === 2)!.name.toLowerCase()).toBe(factionsOf(s)[0]!.name.toLowerCase());
    expect(s.owner[15]).toBe(1);
  });
  it("coalition members cannot declare war on each other, even without a direct alliance", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.allies.add(pk(2, 3));
    expect(canInvade(s, 1, 3)).toBe(false);
    openWar(s, 1, 3);
    expect(isAtWar(s, 1, 3)).toBe(false);
    expect(canInvade(s, 0, 3)).toBe(true);
  });
  it("one-colour setting off keeps each member's own colour in the unified view", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.empires[2]!.troops = 9000;
    const pal = paletteFor(s, true, false);
    expect([...pal.rgba.slice(4, 7)]).toEqual([...s.empires[1]!.color]);
    expect(pal.blocs[1]).toBe(2);
  });
  it("chains total alliances into one faction led by its strongest member", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.allies.add(pk(2, 3)); s.empires[3]!.troops = 9000;
    const f = factionsOf(s);
    expect(f).toHaveLength(1);
    expect(f[0]!.members).toEqual([1, 2, 3]);
    expect(f[0]!.leader).toBe(3);
    expect(factionOf(s, 0)).toBeNull();
    expect([...factionLeaderMap(s)]).toEqual([0, 3, 3, 3]);
  });
  it("unified display paints members in the leader's colour but keeps the sim untouched", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.empires[2]!.troops = 9000;
    const pal = paletteFor(s, true);
    expect([...pal.rgba.slice(4, 7)]).toEqual([...s.empires[2]!.color]);
    expect(pal.blocs[1]).toBe(2);
    expect([...paletteFor(s, false).rgba.slice(4, 7)]).toEqual([...s.empires[1]!.color]);
    expect(s.empires[1]!.color).not.toEqual(s.empires[2]!.color);
  });
  it("breaking an alliance costs 20 reputation and very low trust blocks new pacts", () => {
    const s = world(); s.allies.add(pk(0, 1));
    breakTreaty(s, 0, 1);
    expect(trustOf(s, 0)).toBe(30);
    s.trust!.set(0, 20);
    expect(proposeTreaty(s, 0, 2, "defensive")).toMatch(/does not trust/);
  });
  it("a subsidy moves 10% of the treasury to the partner", () => {
    const s = world(); s.treasury.coins[0] = 1000; s.treasury.coins[1] = 0;
    sendSubsidy(s, 0, 1, true);
    expect(s.treasury.coins[0]).toBe(900);
    expect(s.treasury.coins[1]).toBe(100);
    expect(sendSubsidy(s, 0, 2, false)).toMatch(/treaty/);
  });
});

describe("reputation recovery", () => {
  it("drifts one point toward neutral every 60 days", async () => {
    const { recoverTrust } = await import("./factions");
    const s = { tick: 60, trust: new Map([[0, 10], [1, 90], [2, 50]]) } as unknown as Parameters<typeof recoverTrust>[0];
    recoverTrust(s);
    expect([...s.trust!.values()]).toEqual([11, 89, 50]);
    (s as { tick: number }).tick = 61; recoverTrust(s);
    expect(s.trust!.get(0)).toBe(11);
  });
});
