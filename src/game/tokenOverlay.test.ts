import { describe, expect, it } from "vitest";
import { createGame, godWar, setCombatMode, type GameState } from "./state";
import { syncTokens } from "./tokens";
import { drawTokenDepots } from "./tokenOverlay";
import type { Palette, View } from "./render";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

function fixture(): GameState {
  const w = 40, h = 20, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => (c % w < 20 ? 0 : 1)),
    terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n),
    continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "overlay-test", name: "Overlay test", map: { src: "", width: w, height: h },
    player: { name: "A", color: "#334455" },
    empires: ["A", "B"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = "play"; s.spectator = true;
  for (const e of s.empires) { e.troops = 5000; e.nextThink = 999999; }
  s.empires[0].isPlayer = true; s.capitalAt.fill(-1); s.importantAt.fill(-1); s.culturesOn = false;
  setCombatMode(s, "tokens"); godWar(s, 0, 1); syncTokens(s);
  return s;
}

/** Records every string the overlay writes, ignoring the rest of the canvas API. */
function stubCtx() {
  const drawn: string[] = [];
  const target: Record<string | symbol, unknown> = {
    fillText: (t: unknown) => { drawn.push(String(t)); },
    strokeText: (t: unknown) => { drawn.push(String(t)); },
  };
  const ctx = new Proxy(target, {
    get: (o, k) => (k in o ? (o[k] as (...a: unknown[]) => void) : () => {}),
    set: (o, k, v) => { o[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, drawn };
}

const palette = { label: "#eee", halo: "#000", capital: "#fc0", occupied: "#f00" } as unknown as Palette;
const view: View = { scale: 2, ox: 0, oy: 0 };
const reserveLines = (drawn: string[]) => drawn.filter((t) => t.toLowerCase().includes("reserve"));

describe("city reserve text", () => {
  it("writes the reserve line under cities when the layer is on", () => {
    const s = fixture();
    expect((s.tokens?.supply?.depots ?? []).length).toBeGreaterThan(0);
    const { ctx, drawn } = stubCtx();
    drawTokenDepots(ctx, s, view, 1, palette, true);
    expect(reserveLines(drawn).length).toBeGreaterThan(0);
  });

  it("writes no reserve line when the layer is off", () => {
    const s = fixture();
    const { ctx, drawn } = stubCtx();
    drawTokenDepots(ctx, s, view, 1, palette, false);
    expect(reserveLines(drawn)).toEqual([]);
  });
});
