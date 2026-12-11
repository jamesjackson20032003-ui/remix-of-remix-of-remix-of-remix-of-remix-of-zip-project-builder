import { describe, expect, it } from "vitest";
import { createGame } from "./state";
import { ATLANTIC } from "./scenarios";
import { LAND, type Terrain } from "./terrain";
import { completeDevCommand, executeDevCommand, localDevCommand, normalizeDevInput } from "./devCommands";
import { validToolsCode } from "./toolsAccess";

function world() {
  const n = 100;
  const t: Terrain = { w: 10, h: 10, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, initialOwner: Int16Array.from({ length: n }, (_, i) => i < 50 ? 0 : 1) };
  const s = createGame(t, ATLANTIC); s.phase = "play"; s.empires[0]!.name = "France"; s.empires[1]!.name = "United Kingdom"; return s;
}

describe("Tools access and commands", () => {
  it("accepts only the requested Tools code without storing plaintext", () => { expect(validToolsCode(String.fromCharCode(83,117,110,65,110,100,77,111,111,110,84,111,111,108,115))).toBe(true); expect(validToolsCode(" sunandmoontools ")).toBe(true); expect(validToolsCode("SunAndMoonTool")).toBe(false); });
  it("adds k-suffixed troops to the named country", () => { const s = world(), before = s.empires[1]!.troops; const r = executeDevCommand(s, 0, "/troops 500k United Kingdom"); expect(r.error).toBeUndefined(); expect(s.empires[1]!.troops).toBe(before + 500_000); });
  it("forces war and peace between multi-word country names", () => { const s = world(); s.empires[1]!.name = "United Kingdom"; expect(executeDevCommand(s, 0, '/war France "United Kingdom"').error).toBeUndefined(); expect(s.wars.size).toBe(1); expect(executeDevCommand(s, 0, '/peace France "United Kingdom"').error).toBeUndefined(); expect(s.wars.size).toBe(0); });
  it("keeps solo-only country switching out of shared matches", () => { const s = world(); const r = executeDevCommand(s, 0, "/tag United Kingdom", { online: true }); expect(r.error).toBe(true); expect(s.empires[0]!.name).toBe("France"); });
  it("advances exactly the requested bounded days", () => { const s = world(), before = s.tick; executeDevCommand(s, 0, "/day 3"); expect(s.tick).toBe(before + 3); expect(executeDevCommand(s, 0, "/day 366").error).toBe(true); });
  it("heals only the target country's divisions", () => { const s = world(); s.tokens = { divisions: [{ id: 1, army: 1, empire: 0, cell: 1, strength: 1, fighting: false, kind: "infantry", readiness: 0.1, entrenchment: 0, supplied: false, recovering: true, depot: 1, goal: 1, lastUpdate: 0, weight: 1, style: { rough: 1, flank: 0, jitter: 0 }, target: -1, splitAt: 0 }], garrisons: [], nextId: 2 }; executeDevCommand(s, 0, "/heal France"); expect(s.tokens.divisions[0]).toMatchObject({ readiness: 1, supplied: true, recovering: false }); });
  it("completes commands and underscore country identifiers", () => { const s = world(); expect(completeDevCommand("/ann", s)).toBe("/annex "); expect(completeDevCommand("/troops 10 Un", s)).toBe('/troops 10 United_Kingdom '); expect(completeDevCommand('troops 10 United_', s)).toBe('/troops 10 United_Kingdom '); });
  it("normalizes missing and repeated console slashes", () => { expect(normalizeDevInput(' help ')).toBe('/help'); expect(normalizeDevInput('/help')).toBe('/help'); expect(normalizeDevInput('//help')).toBe('/help'); expect(normalizeDevInput(' ')).toBe(''); });
  it("adds troops using training_realm regardless of case", () => {
    const s = world(), realm = s.empires[1]; if (!realm) throw new Error('Missing test country');
    realm.name = 'Training Realm'; const before = realm.troops;
    expect(executeDevCommand(s, 0, '/troops 500k training_realm').error).toBeUndefined();
    expect(executeDevCommand(s, 0, '/troops 500k Training_Realm').error).toBeUndefined();
    expect(realm.troops).toBe(before + 1_000_000);
  });
  it("forces war using underscore country names", () => {
    const s = world(), realm = s.empires[1]; if (!realm) throw new Error('Missing test country'); realm.name = 'Training Realm';
    expect(executeDevCommand(s, 0, '/war France training_realm').error).toBeUndefined(); expect(s.wars.size).toBe(1);
  });
  it("annexes an underscore-named country", () => {
    const s = world(), realm = s.empires[1]; if (!realm) throw new Error('Missing test country'); realm.name = 'Training Realm';
    expect(executeDevCommand(s, 0, '/annex training_realm').error).toBeUndefined(); expect(realm.alive).toBe(false); expect(s.owner.includes(1)).toBe(false);
  });
  it("keeps help and clear local before a world is available", () => {
    expect(localDevCommand('/help', null)?.error).toBeUndefined(); expect(localDevCommand('/help', null)?.text.length).toBeGreaterThan(0);
    expect(localDevCommand('/clear', null)?.clear).toBe(true); expect(localDevCommand('/troops 500k', world())).toBeNull();
  });
  it("balkanizes into connected states with capitals and distinct colours", () => {
    const s = world(); const r = executeDevCommand(s, 0, "/balkanize France 2"); expect(r.error).toBeUndefined();
    expect(s.empires.length).toBeGreaterThanOrEqual(12); const rebels=s.empires.filter((e) => e.revolt); expect(rebels).toHaveLength(1);
    expect(rebels.every((e) => e.cells > 0 && (s.capital[e.id] ?? -1) >= 0)).toBe(true);
    expect(new Set(s.empires.filter((e) => e.alive).map((e) => e.color.join(","))).size).toBe(s.empires.filter((e) => e.alive).length);
  });
});
