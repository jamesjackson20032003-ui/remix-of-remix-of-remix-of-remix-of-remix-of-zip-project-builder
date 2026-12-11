import { describe, expect, it } from "vitest";
import { NEUTRAL, customScenario, exportCustomMap, importCustomMap, removeCountry, type CustomMapData } from "./customMap";
import { addAlliance, detachColony, relationOf, setMember, setRelation } from "./customDiplomacy";
import { canInvade, capture, createGame, hasNAP, isAtWar, spawnPlayer, type GameState } from "./state";
import { factionOf, factionColor } from "./factions";
import { switchCountry } from "./switchCountry";
import { LAND, type Terrain } from "./terrain";

function mapOf(row: number[], countries: number): CustomMapData {
  return {
    version: 1, id: "t", name: "Test", updated: 1, w: row.length, h: 1, cells: Int16Array.from(row),
    countries: Array.from({ length: countries }, (_, i) => ({ name: `C${i}`, color: "#336699", aggression: 0 })),
    startDate: "2026-01-01", winShare: 0.7,
  };
}
function play(m: CustomMapData, pickCell = 0): GameState {
  const n = m.w * m.h;
  const t: Terrain = { w: m.w, h: m.h, initialOwner: Int16Array.from(m.cells), terrain: new Uint8Array(n).fill(LAND),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const s = createGame(t, customScenario(m));
  expect(spawnPlayer(s, pickCell)).toBeNull();
  s.culturesOn = false;
  return s;
}
const id = (s: GameState, name: string) => s.empires.findIndex((e) => e.name === name);

describe("studio alliances", () => {
  it("members of one alliance start allied and can never declare war on each other", () => {
    const m = mapOf([0, 0, 1, 1, 2, 2], 3);
    const a = addAlliance(m, { name: "NATO" });
    setMember(m, a, 0, true); setMember(m, a, 1, true);
    const s = play(m, 4);
    expect(canInvade(s, id(s, "C0"), id(s, "C1"))).toBe(false);
    expect(factionOf(s, id(s, "C0"))?.name).toBe("NATO");
  });

  it("a war between two members of the same alliance is refused", () => {
    const m = mapOf([0, 1], 2);
    const a = addAlliance(m); setMember(m, a, 0, true); setMember(m, a, 1, true);
    expect(setRelation(m, 0, 1, "war")).toMatch(/same alliance/);
    expect(m.relations ?? []).toEqual([]);
  });

  it("joining an alliance removes the country from its old one and drops pacts with new allies", () => {
    const m = mapOf([0, 1, 2], 3);
    const a = addAlliance(m), b = addAlliance(m);
    setMember(m, a, 0, true); setRelation(m, 0, 1, "war");
    setMember(m, b, 1, true); setMember(m, b, 0, true);
    expect(m.alliances![a]!.members).toEqual([]);
    expect(relationOf(m, 0, 1)).toBeUndefined();
  });

  it("colonies cannot join alliances, and a member turned colony leaves its alliance", () => {
    const m = mapOf([0, 1, 2], 3);
    const a = addAlliance(m);
    setMember(m, a, 1, true); setRelation(m, 1, 2, "nap");
    m.countries[1]!.colonyOf = 0; detachColony(m, 1);
    expect(m.alliances![a]!.members).toEqual([]);
    expect(m.relations).toEqual([]);
    expect(setMember(m, a, 1, true)).toMatch(/colony/);
  });

  it("deleting a country keeps alliance members and relations pointing at the right countries", () => {
    const m = mapOf([0, 1, 2, 3], 4);
    const a = addAlliance(m); setMember(m, a, 2, true); setMember(m, a, 3, true);
    m.alliances![a]!.leader = 3;
    setRelation(m, 1, 3, "defensive");
    removeCountry(m, 0);
    expect(m.alliances![a]!.members).toEqual([1, 2]);
    expect(m.alliances![a]!.leader).toBe(2);
    expect(m.relations).toEqual([{ a: 0, b: 2, kind: "defensive" }]);
    expect(m.cells[0]).toBe(NEUTRAL);
  });

  it("map files keep alliances and reject hand-edited allied wars", () => {
    const m = mapOf([0, 1, 2], 3);
    const a = addAlliance(m, { name: "Axis", color: "#aa0000" }); setMember(m, a, 0, true); setMember(m, a, 1, true);
    m.alliances![a]!.land = "leader"; m.alliances![a]!.landTo = 1; m.alliances![a]!.ruler = { name: "Supreme", traits: ["blitz"] };
    m.relations = [{ a: 0, b: 1, kind: "war" }, { a: 1, b: 2, kind: "nap" }];
    const back = importCustomMap(exportCustomMap(m));
    expect(back.alliances![0]).toMatchObject({ name: "Axis", members: [0, 1], land: "leader", landTo: 1, ruler: { name: "Supreme", traits: ["blitz"] } });
    expect(back.relations).toEqual([{ a: 1, b: 2, kind: "nap" }]);
  });

  it("starting pacts and wars survive the player picking a different country", () => {
    const m = mapOf([0, 0, 1, 1, 2, 2], 3);
    setRelation(m, 0, 1, "nap"); setRelation(m, 1, 2, "war");
    const s = play(m, 4); // C2 becomes slot 0
    expect(hasNAP(s, id(s, "C0"), id(s, "C1"))).toBe(true);
    expect(hasNAP(s, id(s, "C2"), id(s, "C1"))).toBe(false);
    expect(isAtWar(s, id(s, "C1"), id(s, "C2"))).toBe(true);
  });

  it("'one country takes it all' gives a member's capture to the chosen country", () => {
    const m = mapOf([0, 0, 1, 1, 2, 2], 3);
    const a = addAlliance(m); setMember(m, a, 0, true); setMember(m, a, 1, true);
    m.alliances![a]!.land = "leader"; m.alliances![a]!.landTo = 0;
    const s = play(m, 4);
    capture(s, 4, id(s, "C1"));
    expect(s.owner[4]).toBe(id(s, "C0"));
  });

  it("'alliance territory' gives the tile to the member holding the neighbouring ground", () => {
    const m = mapOf([0, 0, 2, 2, 1, 1], 3);
    const a = addAlliance(m); setMember(m, a, 0, true); setMember(m, a, 1, true);
    m.alliances![a]!.land = "alliance";
    const s = play(m, 2);
    capture(s, 2, id(s, "C1")); // taken by C1 but touching C0's land
    expect(s.owner[2]).toBe(id(s, "C0"));
  });

  it("'each member keeps it' leaves the land with whoever took it", () => {
    const m = mapOf([0, 0, 1, 1, 2, 2], 3);
    const a = addAlliance(m); setMember(m, a, 0, true); setMember(m, a, 1, true);
    const s = play(m, 4);
    capture(s, 4, id(s, "C1"));
    expect(s.owner[4]).toBe(id(s, "C1"));
  });

  it("an alliance's own colour is used for every member in one-colour view", () => {
    const m = mapOf([0, 1, 2], 3);
    const a = addAlliance(m, { color: "#102030" }); setMember(m, a, 0, true); setMember(m, a, 1, true);
    const s = play(m, 2);
    expect(factionColor(s, id(s, "C1"))).toEqual([16, 32, 48]);
    expect(factionColor(s, id(s, "C2"))).toBeUndefined();
  });

  it("the supreme leader becomes ruler of the leading country", () => {
    const m = mapOf([0, 1, 1, 2], 3);
    const a = addAlliance(m); setMember(m, a, 0, true); setMember(m, a, 1, true);
    m.alliances![a]!.ruler = { name: "Marshal Unity" };
    const sc = customScenario(m);
    expect(sc.empires[1]!.leaders?.ruler?.name).toBe("Marshal Unity"); // C1 has the most land
    expect(sc.empires[0]!.leaders).toBeUndefined();
  });

  it("switching country mid-game keeps each country's reputation", () => {
    const m = mapOf([0, 1, 2], 3);
    const s = play(m, 0);
    s.trust = new Map([[0, 10], [1, 90]]);
    switchCountry(s, 1);
    expect(s.trust.get(id(s, "C1"))).toBe(90);
    expect(s.trust.get(id(s, "C0"))).toBe(10);
  });
});
