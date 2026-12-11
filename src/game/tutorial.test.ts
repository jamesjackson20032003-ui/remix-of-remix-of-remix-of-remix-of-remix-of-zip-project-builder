import { describe, expect, it } from "vitest";
import { trainingMap, TUTORIAL } from "./tutorialScenario";
import { buildCustomGrids, SEA_CELL, NEUTRAL } from "./customMap";
import { createGame, openWar, spawnPlayer } from "./state";
import { createLeaderState } from "./leaders";
import { explanationPause, LESSONS, SETTINGS_LESSONS, lessonDone, shouldExplain, type TutorialSignals } from "./tutorial";
import { searchGuide } from "./guide";
import type { Terrain } from "./terrain";

const signals: TutorialSignals = { camera: false, court: false, settings: false, paused: false, built: false };
function game() {
  const map = trainingMap();
  const grids = buildCustomGrids(map), n = map.w * map.h;
  const t: Terrain = {
    w: map.w, h: map.h, terrain: grids.land, initialOwner: grids.owner,
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n),
    ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: grids.land.reduce((a, b) => a + b, 0) }], shore: new Uint8Array(n),
    landCount: grids.land.reduce((a, b) => a + b, 0),
  };
  return createGame(t, TUTORIAL);
}

describe("training scenario and observations", () => {
  it("has three playable realms, a shared frontier, water and unclaimed expansion land", () => {
    const map = trainingMap();
    expect(map.countries).toHaveLength(3);
    expect(map.cells[55 * map.w + 112]).toBe(0);
    expect(map.cells[55 * map.w + 113]).toBe(1);
    expect(map.cells[147 * map.w + 164]).toBe(2);
    expect(map.cells[143 * map.w + 49]).toBe(NEUTRAL);
    expect(map.cells[120 * map.w + 164]).toBe(SEA_CELL);
    for (const [id, c] of map.countries.entries()) {
      expect(c.capital).toBeDefined();
      if (c.capital !== undefined) expect(map.cells[c.capital]).toBe(id);
    }
  });
  it("starts only after choosing a country and preserves a rival selection", () => {
    const g = game();
    expect(lessonDone("start", g, signals)).toBe(false);
    spawnPlayer(g, 147 * g.t.w + 164);
    expect(g.empires[0]?.name).toBe("Island Realm");
    expect(lessonDone("start", g, signals)).toBe(true);
  });
  it("guarantees the special commander through the normal staff factory", () => {
    const g = game(); spawnPlayer(g, 55 * g.t.w + 55);
    g.leaders = createLeaderState(g);
    const stirner = g.leaders.marshals.find((m) => m.stirner);
    expect(stirner?.name).toBe("Max Stirner");
    expect(stirner?.empire).toBe(2);
  });
  it("does not count an AI-only war as the player's declaration", () => {
    const g = game(); spawnPlayer(g, 55 * g.t.w + 55);
    openWar(g, 1, 2);
    expect(lessonDone("war", g, signals)).toBe(false);
    openWar(g, 0, 1);
    expect(lessonDone("war", g, signals)).toBe(true);
  });
  it("requires observed camera, pause, court and settings actions", () => {
    const g = game();
    for (const id of ["camera", "pause", "court", "settings"]) expect(lessonDone(id, g, signals)).toBe(false);
    const observed = { ...signals, camera: true, paused: true, court: true, settings: true };
    for (const id of ["camera", "pause", "court", "settings"]) expect(lessonDone(id, g, observed)).toBe(true);
  });
  it("does not count foreign construction but recognises a successful player build", () => {
    const g = game();
    g.missiles = { nextId: 1, lastLaunch: new Map(), inFlight: [], craters: [], silos: [{ owner: 1, cell: 10, next: 0 }] };
    expect(lessonDone("build", g, signals)).toBe(false);
    expect(lessonDone("build", g, { ...signals, built: true })).toBe(true);
    g.missiles.silos?.push({ owner: 0, cell: 12, next: 0 });
    expect(lessonDone("build", g, signals)).toBe(true);
  });
  it("leaves optional reading steps under manual control", () => {
    const g = game();
    expect(lessonDone("raider", g, signals)).toBe(false);
    expect(lessonDone("finish", g, signals)).toBe(false);
  });
  it("pauses explanatory lessons only after play starts", () => {
    for (const id of ["pause", "alliances", "reserve", "court", "raider", "capitulation", "settings", "display", "modifiers"]) {
      const lesson = LESSONS.find((l) => l.id === id);
      expect(shouldExplain(lesson, "spawn")).toBe(false);
      expect(shouldExplain(lesson, "play")).toBe(true);
      expect(shouldExplain(lesson, "lost")).toBe(false);
    }
    expect(shouldExplain(LESSONS.find((l) => l.id === "army"), "play")).toBe(false);
    expect(shouldExplain(undefined, "play")).toBe(false);
  });
  it("observes actual reserve and layer adjustments separately from opening settings", () => {
    const g = game();
    expect(lessonDone("reserve", g, signals)).toBe(false);
    expect(lessonDone("reserve", g, { ...signals, reserve: true })).toBe(true);
    expect(lessonDone("display", g, { ...signals, settings: true })).toBe(false);
    expect(lessonDone("display", g, { ...signals, display: true })).toBe(true);
  });
  it("recognises diplomacy inspection and capital terms without manufacturing an alliance or capture", () => {
    const g = game();
    expect(lessonDone("alliances", g, signals)).toBe(false);
    expect(lessonDone("alliances", g, { ...signals, diplomacy: true })).toBe(true);
    expect(lessonDone("capitulation", g, signals)).toBe(false);
    g.overlord = new Map([[1, 0]]);
    expect(lessonDone("capitulation", g, signals)).toBe(true);
  });
  it("releases tutorial pauses between lessons and preserves an existing manual pause", () => {
    const first = explanationPause(false, null, true);
    expect(first).toEqual({ paused: true, previous: false });
    const released = explanationPause(first.paused, first.previous, false);
    expect(released).toEqual({ paused: false, previous: null });
    const second = explanationPause(released.paused, released.previous, true);
    expect(explanationPause(second.paused, second.previous, false).paused).toBe(false);
    const manual = explanationPause(true, null, true);
    expect(explanationPause(manual.paused, manual.previous, false).paused).toBe(true);
  });
  it("offers a settings-only sequence without forcing combat or map replacement", () => {
    expect(SETTINGS_LESSONS.map((l) => l.id)).toEqual(["pause", "reserve", "settings", "display", "modifiers"]);
  });
});

describe("guide search", () => {
  it("matches multiple words case-insensitively and excludes unrelated chapters", () => {
    const result = searchGuide("COURT recruitment");
    expect(result.some((c) => c.id === "leaders")).toBe(true);
    expect(result.some((c) => c.id === "multiplayer")).toBe(false);
    expect(searchGuide("unfindable_88211")).toEqual([]);
  });
});