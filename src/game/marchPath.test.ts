import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { flowNeighbors, flowPassable } from "./flow";
import { canTransit, createGame, type GameState } from "./state";
import { marchPath, noise } from "./tokens";
import { warfareDefense } from "./warfare";
import { LAND, type Terrain } from "./terrain";
import type { Scenario } from "./scenarios";

/** The original Map-based search, kept as the reference the fast version must match exactly. */
function referencePath(s: GameState, start: number, goal: number, style: { rough: number; jitter: number }, id: number, crowd?: Map<number, number>, empire = s.owner[start]) {
  if (start === goal) return [start];
  const dist = (a: number, b: number) => Math.abs(a % s.t.w - b % s.t.w) + Math.abs(Math.floor(a / s.t.w) - Math.floor(b / s.t.w));
  const cost = new Map([[start, 0]]), parent = new Map([[start, -1]]), heap: [number, number][] = [[dist(start, goal), start]];
  const push = (x: [number, number]) => { heap.push(x); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length && last) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  let best = start, bestD = dist(start, goal);
  for (let k = 0; heap.length && k < CONFIG.tokens.pathBudget; k++) {
    const [, c] = pop(), d = dist(c, goal);
    if (d < bestD) { best = c; bestD = d; }
    if (c === goal) { best = c; break; }
    const base = cost.get(c)!;
    for (const n of flowNeighbors(s, c)) {
      if (!flowPassable(s, n) || !canTransit(s, s.owner[n], empire)) continue;
      const next = base + 1 + style.rough * CONFIG.tokens.pathRough * (warfareDefense(s, n) - 1)
        + CONFIG.tokens.pathCrowd * (crowd?.get(n) ?? 0) + style.jitter * CONFIG.tokens.pathJitter * noise(id, n);
      if (next >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, next); parent.set(n, c); push([next + dist(n, goal), n]);
    }
  }
  const path = [best];
  while (path[path.length - 1] !== start) { const p = parent.get(path[path.length - 1]); if (p === undefined || p < 0) return [start]; path.push(p); }
  return path.reverse();
}

function world(seed: number) {
  const w = 60, h = 40, n = w * h;
  let r = seed;
  const rand = () => ((r = Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
  const terrain = Uint8Array.from({ length: n }, () => (rand() < 0.12 ? 0 : LAND));
  const river = Uint8Array.from({ length: n }, () => (rand() < 0.05 ? 1 : 0));
  const t: Terrain = { w, h, terrain, initialOwner: Int16Array.from({ length: n }, (_, c) => (c % w < 25 ? 0 : c % w < 45 ? 1 : 2)),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river, ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: "path-test", name: "Path test", map: { src: "", width: w, height: h }, player: { name: "A", color: "#334455" },
    empires: ["A", "B", "C"].map((name) => ({ name, color: "#334455", personality: { aggression: 1, expandBias: 0, naval: 0 } })),
    alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc);
  s.allies.add(0 * 4096 + 1); // A may march through B, never through C
  return { s, rand, n };
}

describe("army route-finding", () => {
  it("picks exactly the same routes as the original search, including partial and blocked routes", () => {
    for (const seed of [1, 7, 42]) {
      const { s, rand, n } = world(seed);
      const crowd = new Map<number, number>();
      for (let i = 0; i < 80; i++) crowd.set(Math.floor(rand() * n), 1 + Math.floor(rand() * 3));
      for (let q = 0; q < 120; q++) {
        const start = Math.floor(rand() * n), goal = Math.floor(rand() * n), id = Math.floor(rand() * 500);
        const style = { rough: rand() * 1.7, flank: 0, jitter: rand() };
        expect(marchPath(s, start, goal, style, id, crowd)).toEqual(referencePath(s, start, goal, style, id, crowd));
      }
    }
  });
});
