import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { assignCultures, godIncite, godSuppress, godRevolt, rebellionName, resolveRevolts, stepCultures, welcomeBack } from "./cultures";
import { createGame, spawnPlayer, type GameState } from "./state";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

const w = 12;
const h = 8;
const at = (x: number, y: number) => y * w + x;

function cultureFixture() {
  // Identity projection: one cell equals one degree.
  const initialOwner = new Int16Array(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 7; x < w; x++) initialOwner[at(x, y)] = 1;
  const grid = assignCultures(
    w, h, initialOwner,
    [
      { ruler: "UK", cultures: [["Scotland", 2.5, 3.5, 2.6]] },
      { ruler: "France", cultures: [["Brittany", 10.5, 1.5, 1.8]] },
    ],
    ["UK", "France"],
    (x, y) => [x, y],
  );
  const t: Terrain = {
    w, h, terrain: new Uint8Array(w * h).fill(LAND),
    waterDist: new Uint16Array(w * h), landDist: new Uint16Array(w * h),
    river: new Uint8Array(w * h), ford: new Uint8Array(w * h), riverWide: new Uint8Array(w * h),
    continent: new Int32Array(w * h), continents: [{ id: 0, size: w * h }],
    shore: new Uint8Array(w * h), landCount: w * h,
    initialOwner, playable: new Uint8Array(w * h).fill(1), cultureGrid: grid,
  };
  const sc: Scenario = {
    id: "culture-test", name: "Culture test", map: { src: "", width: w, height: h },
    player: { name: "You", color: "#f5c542" },
    empires: [
      { name: "UK", color: "#aa3333", personality: { aggression: 0.5, expandBias: 0, naval: 0 } },
      { name: "France", color: "#3355aa", personality: { aggression: 0.5, expandBias: 0, naval: 0 } },
    ],
    alliances: [], winShare: 0.7,
    aiSpawn: { minRegion: 1, minDistance: 1 }, startTroops: 500,
  };
  const s = createGame(t, sc);
  return { s, grid };
}

/** Choose France as the player, leaving the UK as AI empire 1. */
function playAsFrance(s: GameState) {
  expect(spawnPlayer(s, at(9, 3))).toBeNull();
  s.phase = "play";
}

describe("culture grid", () => {
  it("assigns the nearest seed within radius and the ruler's core culture elsewhere", () => {
    const { grid } = cultureFixture();
    const scot = grid.names.indexOf("Scotland");
    const uk = grid.names.indexOf("UK");
    const brittany = grid.names.indexOf("Brittany");
    expect(grid.origin[scot]).toBe("UK");
    expect(grid.origin[uk]).toBe("");
    expect(grid.grid[at(2, 3)]).toBe(scot);
    expect(grid.grid[at(3, 4)]).toBe(scot);
    expect(grid.grid[at(6, 7)]).toBe(uk); // outside the seed radius
    expect(grid.grid[at(10, 1)]).toBe(brittany);
  });
});

describe("unrest and revolts", () => {
  it("disables unrest and both automatic and manual revolutions", () => {
    const { s } = cultureFixture();
    playAsFrance(s);
    const cs = s.cultures;
    if (!cs) throw new Error("Missing culture fixture");
    cs.unrest.fill(CONFIG.cultureRevoltAt);
    s.culturesOn = false;
    const owners = Array.from(s.owner);
    const unrest = Array.from(cs.unrest);
    stepCultures(s); resolveRevolts(s); godIncite(s, 1); godRevolt(s, 1);
    expect(Array.from(s.owner)).toEqual(owners);
    expect(Array.from(cs.unrest)).toEqual(unrest);
    expect(s.empires).toHaveLength(2);
  });
  it("disables generic revolutions on maps without culture data", () => {
    const { s } = cultureFixture();
    s.cultures = null; s.culturesOn = false;
    const owners = Array.from(s.owner);
    godRevolt(s, 0);
    expect(Array.from(s.owner)).toEqual(owners);
    expect(s.empires).toHaveLength(2);
  });
  it("keeps original identities or a country-based rebel identity", () => {
    expect(rebellionName("Scotland", "UK")).toBe("Scotland");
    expect(rebellionName(null, "France")).toBe("France Rebels");
    expect(rebellionName(null, "France Rebels")).toBe("France Rebels");
  });
  it("grows unrest in minority cultures and decays it on core culture", () => {
    const { s } = cultureFixture();
    playAsFrance(s);
    const cs = s.cultures!;
    const scot = cs.grid.names.indexOf("Scotland");
    const core = cs.grid.names.indexOf("UK");
    for (let i = 0; i < 120; i++) stepCultures(s);
    expect(cs.unrest[at(2, 3)]).toBeGreaterThan(0); // Scotland under the UK
    const before = cs.unrest[at(5, 3)];
    for (let i = 0; i < 120; i++) stepCultures(s);
    expect(cs.unrest[at(5, 3)]).toBeLessThanOrEqual(before); // core culture stays calm
    expect(cs.grid.grid[at(5, 3)]).toBe(core);
  });

  it("spawns a rebel country when a whole region is ready", () => {
    const { s } = cultureFixture();
    playAsFrance(s);
    const cs = s.cultures!;
    const scot = cs.grid.names.indexOf("Scotland");
    for (let c = 0; c < w * h; c++)
      if (cs.grid.grid[c] === scot && s.owner[c] === 1) cs.unrest[c] = CONFIG.cultureRevoltAt;
    resolveRevolts(s);
    const rebel = s.empires.find((e) => e.name === "Scotland");
    expect(rebel?.alive).toBe(true);
    expect(rebel!.culture).toBe(scot);
    expect(s.owner[at(2, 3)]).toBe(rebel!.id);
    expect(cs.unrest[at(2, 3)]).toBe(0);
    expect(s.messages.some((m) => m.text.includes("Scotland revolts against UK"))).toBe(true);
    // The rebel state absorbs further unrest next door.
    for (let i = 0; i < 120; i++) stepCultures(s);
    for (let c = 0; c < w * h; c++)
      if (cs.grid.grid[c] === scot && s.owner[c] === 1) cs.unrest[c] = CONFIG.cultureRevoltAt;
    resolveRevolts(s);
    expect(s.empires.filter((e) => e.name === "Scotland")).toHaveLength(1);
  });
});

describe("liberation and god actions", () => {
  it("the original owner recaptures its culture without unrest", () => {
    const { s } = cultureFixture();
    playAsFrance(s);
    const cs = s.cultures!;
    s.owner[at(2, 3)] = 1;
    cs.unrest[at(2, 3)] = 50;
    welcomeBack(s, at(2, 3), 1);
    expect(cs.unrest[at(2, 3)]).toBe(0);
    // A foreign ruler keeps the unrest.
    cs.unrest[at(3, 3)] = 50;
    welcomeBack(s, at(3, 3), 0);
    expect(cs.unrest[at(3, 3)]).toBe(50);
  });

  it("incites and calms unrest in a country", () => {
    const { s } = cultureFixture();
    playAsFrance(s);
    const cs = s.cultures!;
    const scot = cs.grid.names.indexOf("Scotland");
    expect(godIncite(s, 1)).toContain("minorities");
    expect(cs.unrest[at(2, 3)]).toBe(CONFIG.cultureRevoltAt);
    expect(godSuppress(s, 1)).toContain("calms");
    expect(cs.unrest[at(2, 3)]).toBe(0);
  });
});
