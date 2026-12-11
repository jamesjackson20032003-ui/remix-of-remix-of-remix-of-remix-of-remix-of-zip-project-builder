import { describe, expect, it } from "vitest";
import { canInvade, canTransit, capture, createGame, godWar, isAllied, isAtWar, launch, openWar } from "./state";
import { marchPath } from "./tokens";
import { makePuppet } from "./warfare";
import { acceptProposal, aiSeekAlliance, proposePeace, warsOf, alliesOf, breakTreaty, callToArms, declineProposal, expireProposals, proposeAlliance, proposeDefensivePact, proposeNAP } from "./alliances";
import { showsAsCard } from "./events";
import { CONFIG } from "./config";
import { tick } from "./state";
import { applyBlast, launchMissile } from "./missiles";
import { buildTokenSupply } from "./tokenLogistics";
import { advanceConvoy } from "./tokenBases";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

// Four strips: A(0) | B(1) | C(2) | D(3)
function world(alliances: [string, string][] = []) {
  const w = 40, h = 10, n = w * h;
  const side = (c: number) => Math.floor((c % w) / 10);
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => side(c)),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "ally-test", name: "Ally test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B", "C", "D"].map((name) => ({ name, color: "#884422", personality: { aggression: 0, expandBias: 0, naval: 0 } })),
    alliances, initialWars: [["A", "B"]], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true;
  for (let c = 0; c < n; c++) s.owner[c] = side(c);
  for (const e of s.empires) { e.troops = 5000; e.nextThink = 999999; e.cells = s.owner.filter((o) => o === e.id).length; }
  s.capitalAt.fill(-1); s.importantAt.fill(-1); s.culturesOn = false;
  return s;
}
const pk = (a: number, b: number) => Math.min(a, b) * 4096 + Math.max(a, b);

describe("alliances", () => {
  it("NAP blocks ground, god-mode and missile attacks without granting transit or defense", () => {
    const s = world(); proposeNAP(s, 0, 1);
    expect(canInvade(s, 0, 1)).toBe(false);
    expect(canTransit(s, 0, 1)).toBe(false);
    openWar(s, 0, 1); launch(s, 0, 1, 1000); godWar(s, 0, 1);
    expect(s.wars.size).toBe(0);
    expect(typeof launchMissile(s, 0, 15)).toBe("string");
    launch(s, 2, 1, 1000);
    expect(isAtWar(s, 0, 2)).toBe(false);
  });
  it("defensive pact grants access only during a shared defensive war", () => {
    const s = world(); proposeDefensivePact(s, 0, 1);
    expect(canTransit(s, 0, 1)).toBe(false);
    launch(s, 2, 1, 1000);
    expect(isAtWar(s, 0, 2)).toBe(true);
    expect(canTransit(s, 0, 1)).toBe(true);
    expect(canInvade(s, 0, 1)).toBe(false);
  });
  it("total allies join offensive wars but defensive partners do not", () => {
    const s = world(); proposeAlliance(s, 0, 1); launch(s, 0, 2, 1000);
    expect(isAtWar(s, 1, 2)).toBe(true);
    const d = world(); proposeDefensivePact(d, 0, 1); launch(d, 0, 2, 1000);
    expect(isAtWar(d, 1, 2)).toBe(false);
  });
  it("ending a treaty is required before war and repeated declarations emit only one event", () => {
    const s = world(); proposeAlliance(s, 0, 1);
    openWar(s, 0, 1); expect(s.wars.size).toBe(0);
    breakTreaty(s, 0, 1); openWar(s, 0, 1); openWar(s, 0, 1);
    expect(isAtWar(s, 0, 1)).toBe(true);
    expect(s.events.filter((e) => e.type === "war")).toHaveLength(1);
  });
  it("treaty upgrades replace lower tiers and event identities are immutable", () => {
    const s = world(); proposeNAP(s, 0, 1); proposeDefensivePact(s, 0, 1); proposeAlliance(s, 0, 1);
    expect(s.naps.size).toBe(0); expect(s.defensivePacts.size).toBe(0); expect(s.allies.size).toBe(1);
    s.empires[1].name = "Changed"; s.empires[1].color[0] = 0;
    expect(s.events[0].countries[1].name).toBe("B");
    expect(s.events[0].countries[1].color[0]).toBe(136);
  });
  it("missile splash spares NAP infrastructure and neutral bystanders", () => {
    const s = world(); proposeNAP(s, 0, 1); s.fort = new Uint8Array(s.owner.length); s.fort[19] = 1; s.fort[30] = 1;
    applyBlast(s, { id: 1, owner: 0, from: 5, target: 20, launchTick: 0, impactTick: 0 });
    expect(s.fort[19]).toBe(1); expect(s.fort[30]).toBe(1);
    expect(isAtWar(s, 0, 1)).toBe(false); expect(isAtWar(s, 0, 3)).toBe(false);
    expect(isAtWar(s, 0, 2)).toBe(true);
  });
  it("allied supply and convoys cross allied ground without using allied reserves", () => {
    const s = world(); proposeAlliance(s, 0, 1);
    s.capital[0] = 5; s.capital[1] = -1; s.capitalCities = []; s.importantCities = [];
    const supply = buildTokenSupply(s);
    expect(supply.depot[15]).toBe(5);
    const before = s.empires[1].troops;
    expect(advanceConvoy(s, { id: 1, army: 1, empire: 0, division: 1, base: 9, cell: 9, troops: 100, route: [9, 10, 11], cursor: 0, repaths: 0 })).toBe(true);
    expect(s.empires[1].troops).toBe(before);
  });
  it("scenarios start with no alliances and no wars", () => {
    const s = world([["A", "B"]]);
    expect(s.allies.size).toBe(0);
    expect(s.wars.size).toBe(0);
  });
  it("an attacked country's ally joins the war", () => {
    const s = world(); s.allies.add(pk(1, 2));
    launch(s, 3, 2, 1000);
    expect(isAtWar(s, 1, 3)).toBe(true);
  });
  it("calls to arms are not transitive", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.allies.add(pk(0, 1));
    launch(s, 3, 2, 1000);
    expect(isAtWar(s, 0, 3)).toBe(false);
  });
  it("an ally of both sides defends and breaks with the attacker", () => {
    const s = world(); s.allies.add(pk(1, 2)); s.allies.add(pk(1, 3));
    callToArms(s, 3, 2); s.wars.set(pk(3, 2), 0);
    expect(isAllied(s, 1, 3)).toBe(false);
    expect(isAtWar(s, 1, 3)).toBe(true);
  });
  it("cannot ally with a country at war with your ally", () => {
    const s = world(); s.allies.add(pk(0, 1)); s.wars.set(pk(1, 2), 0);
    expect(proposeAlliance(s, 0, 2)).toMatch(/at war/);
    expect(isAllied(s, 0, 2)).toBe(false);
  });
  it("allied armies march through allies and their puppets", () => {
    const s = world(); makePuppet(s, 1, 2); s.allies.add(pk(0, 1));
    expect(canTransit(s, 0, 2)).toBe(true);
    const path = marchPath(s, 5 * 40 + 2, 5 * 40 + 27, { rough: 0, flank: 0, jitter: 0 }, 1);
    expect(path[path.length - 1]).toBe(5 * 40 + 27);
  });
  it("land a puppet captures goes to its overlord", () => {
    const s = world(); makePuppet(s, 1, 2);
    capture(s, 35, 2);
    expect(s.owner[35]).toBe(1);
  });
});

/** Normal play as A, with A and B sharing enemy C so B wants a treaty. */
function playing() {
  const s = world(); s.spectator = false; s.empires[0].isPlayer = true;
  s.wars.set(pk(0, 2), 0); s.wars.set(pk(1, 2), 0);
  return s;
}
const always = () => 0; // seek roll passes; first kind roll < 0.33 picks a non-aggression pact

describe("AI treaty offers to the player", () => {
  it("an AI proposes to the player instead of signing automatically", () => {
    const s = playing();
    aiSeekAlliance(s, 1, always);
    expect(s.naps.size + s.defensivePacts.size + s.allies.size).toBe(0);
    expect(s.proposals?.get(1)?.kind).toBe("nap");
    expect(s.events.at(-1)?.type).toBe("proposal");
  });
  it("accepting signs the offered treaty and clears the offer", () => {
    const s = playing(); aiSeekAlliance(s, 1, always);
    expect(acceptProposal(s, 1)).toMatch(/sign/);
    expect(s.naps.has(pk(0, 1))).toBe(true);
    expect(s.proposals?.has(1)).toBe(false);
  });
  it("declining starts a 900-tick cooldown before that AI may offer again", () => {
    const s = playing(); aiSeekAlliance(s, 1, always);
    declineProposal(s, 1);
    expect(CONFIG.alliances.proposalCooldown).toBe(900);
    aiSeekAlliance(s, 1, always);
    expect(s.proposals?.has(1)).toBe(false);
    s.tick += 900;
    aiSeekAlliance(s, 1, always);
    expect(s.proposals?.has(1)).toBe(true);
  });
  it("offers expire after 250 ticks and expiry runs inside the game tick", () => {
    const s = playing(); aiSeekAlliance(s, 1, always);
    expect(CONFIG.alliances.proposalTicks).toBe(250);
    s.tick += 250; expireProposals(s);
    expect(s.proposals?.has(1)).toBe(true);
    s.tick += 1; tick(s);
    expect(s.proposals?.has(1)).toBe(false);
  });
  it("acceptance re-validates: an offer from a country now at war with you is refused", () => {
    const s = playing(); aiSeekAlliance(s, 1, always);
    s.wars.set(pk(0, 1), s.tick);
    expect(acceptProposal(s, 1)).toMatch(/at war/);
    expect(s.naps.has(pk(0, 1))).toBe(false);
  });
  it("observers never receive offers", () => {
    const s = playing(); s.spectator = true; s.empires[0].isPlayer = false;
    aiSeekAlliance(s, 1, always);
    expect(s.proposals?.size ?? 0).toBe(0);
  });
});

describe("event pop-up filter", () => {
  it("only player-relevant events become cards; AI-only events stay in the ticker", () => {
    const s = playing();
    openWar(s, 3, 2); // AI vs AI, not a partner of the player
    const aiWar = s.events.at(-1)!;
    expect(showsAsCard(s, aiWar)).toBe(false);
    expect(s.messages.at(-1)?.text).toBe(aiWar.text);
    breakTreaty(s, 0, 1); s.wars.delete(pk(0, 3)); openWar(s, 0, 3);
    expect(showsAsCard(s, s.events.at(-1)!)).toBe(true);
    aiSeekAlliance(s, 1, always);
    expect(showsAsCard(s, s.events.at(-1)!)).toBe(true);
    expect(showsAsCard(s, { id: 999, tick: 0, type: "era", title: "New era", text: "", countries: [] })).toBe(true);
  });
  it("calls to arms by the player's partners become cards", () => {
    const s = playing(); s.wars.clear();
    s.allies.add(pk(0, 1)); s.allies.add(pk(1, 2));
    openWar(s, 3, 2);
    const call = s.events.find((e) => e.title === "Defensive call answered")!;
    expect(call.countries.map((c) => c.id)).toContain(1);
    expect(showsAsCard(s, call)).toBe(true);
  });

});

describe("peace and country dossier", () => {
  it("making peace ends the war, recalls armies and starts a 90s truce", () => {
    const s = world(); openWar(s, 0, 1); launch(s, 0, 1, 1000);
    expect(warsOf(s, 1)).toContain(0);
    const text = proposePeace(s, 0, 1);
    expect(text).toMatch(/Peace signed/);
    expect(isAtWar(s, 0, 1)).toBe(false);
    expect(warsOf(s, 0)).not.toContain(1);
    expect(s.offensives.some((o) => (o.from === 0 && o.target === 1) || (o.from === 1 && o.target === 0))).toBe(false);
    expect(s.truces?.get(pk(0, 1))).toBe(s.tick + 900);
  });

  it("peace is refused when not at war or while a god-mode war is locked", () => {
    const s = world();
    expect(proposePeace(s, 0, 2)).toBe("You are not at war with C");
    s.godWarUntil = new Map([[pk(0, 1), s.tick + 50]]); openWar(s, 0, 1);
    expect(proposePeace(s, 0, 1)).toMatch(/can end in/);
    expect(isAtWar(s, 0, 1)).toBe(true);
  });

  it("dossier lists allies and wars of a country once each", () => {
    const s = world(); s.allies.add(pk(1, 2)); openWar(s, 1, 3); openWar(s, 0, 1);
    expect(alliesOf(s, 1)).toEqual([2]);
    expect(warsOf(s, 1).sort()).toEqual([0, 3]);
  });
});
