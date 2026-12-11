import type { GameState } from "./state";
import { capture, godWar, godPeace, currentWars } from "./state";
import { LAND, type Terrain } from "./terrain";
import { civilianDeaths } from "./demographics";
import { FORT_MAX } from "./warfare";

const passable = (t: Terrain, c: number) => t.terrain[c] === LAND && (!t.playable || !!t.playable[c]);

/** God-mode sandbox powers. Pure state edits that reuse the normal capture/blast paths. */
const disk = (s: GameState, cell: number, r: number, fn: (c: number) => void) => {
  const w = s.t.w, h = s.t.h, cx = cell % w, cy = (cell / w) | 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
    for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) fn(y * w + x);
};

export function godPaint(s: GameState, cell: number, id: number, r: number): number {
  if (!s.empires[id]?.alive) return 0;
  let n = 0;
  disk(s, cell, r, (c) => { if (passable(s.t, c) && s.owner[c] !== id) { capture(s, c, id); n++; } });
  return n;
}

export function godAnnex(s: GameState, a: number, b: number): string {
  if (a === b || !s.empires[a]?.alive || !s.empires[b]?.alive) return "Pick two different countries";
  const name = s.empires[b].name;
  for (let c = 0; c < s.owner.length && s.empires[b].alive; c++) if (s.owner[c] === b) capture(s, c, a);
  return `${s.empires[a].name} annexes ${name}`;
}

export function godTroops(s: GameState, id: number, n: number): string {
  const e = s.empires[id];
  if (!e?.alive) return "Pick a country";
  e.troops = Math.max(0, e.troops + n);
  return `${e.name} now has ${Math.round(e.troops).toLocaleString()} troops`;
}

export function godCoins(s: GameState, id: number, n: number | null): string {
  const e = s.empires[id];
  if (!e?.alive) return "Pick a country";
  const coins = s.treasury.coins;
  coins[id] = n === null ? 0 : (coins[id] ?? 0) + n;
  return n === null ? `${e.name} is bankrupt` : `${e.name} receives $${n.toLocaleString()}`;
}

export function godFortify(s: GameState, id: number, on: boolean): string {
  const e = s.empires[id];
  if (!e?.alive) return "Pick a country";
  s.fort ??= new Uint8Array(s.owner.length);
  for (let c = 0; c < s.owner.length; c++) if (s.owner[c] === id) s.fort[c] = on ? FORT_MAX : 0;
  return on ? `${e.name} is fortified everywhere` : `${e.name}'s fortifications are razed`;
}

export function godSmite(s: GameState, cell: number, _by?: number): number {
  let dead = 0; const hit = new Map<number, number>();
  disk(s, cell, 4, (c) => {
    if (!passable(s.t, c)) return;
    dead += civilianDeaths(s, c, 0.8);
    if (s.fort?.[c]) s.fort[c] = 0;
    const o = s.owner[c]; if (o >= 0) hit.set(o, (hit.get(o) ?? 0) + 1);
  });
  for (const [o, n] of hit) { const e = s.empires[o]; if (e) e.troops = Math.max(0, e.troops - e.troops / Math.max(1, e.cells) * n * 0.6); }
  return dead;
}

export function godPlague(s: GameState, cell: number, r: number): number {
  let dead = 0;
  disk(s, cell, r, (c) => { if (passable(s.t, c)) dead += civilianDeaths(s, c, 0.75); });
  const o = s.owner[cell];
  if (o >= 0 && s.empires[o]) s.empires[o].troops *= 0.8;
  return dead;
}

/** Every living country goes to war with every neighbour-less rival pair it can reach: global free-for-all. */
export function godWorldWar(s: GameState): string {
  const alive = s.empires.filter((e) => e.alive && e.cells > 0).map((e) => e.id);
  let n = 0;
  for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
    const before = currentWars(s).length;
    godWar(s, alive[i]!, alive[j]!);
    if (currentWars(s).length > before) n++;
    if (n > 400) break;
  }
  return `World war: ${n} wars declared`;
}

export function godWorldPeace(s: GameState): string {
  let n = 0;
  for (const [a, b] of currentWars(s)) { godPeace(s, a, b); n++; }
  return `${n} wars ended`;
}
