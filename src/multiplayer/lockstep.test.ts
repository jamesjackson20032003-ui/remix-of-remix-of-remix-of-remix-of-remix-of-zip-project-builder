import { describe, expect, it } from 'vitest';
import { createGame, rebuildCapitalIndex, type GameState } from '@/game/state';
import { ATLANTIC } from '@/game/scenarios';
import { CONFIG } from '@/game/config';
import { LAND, type Terrain } from '@/game/terrain';
import { decode, encode } from './codec';
import { LockstepSim, TurnInbox, createRng, worldHash, type Turn } from './lockstep';
import { startWorld } from './rules';

function world(): GameState {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = { w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, initialOwner: Int16Array.from({ length: n }, (_, c) => Math.floor(c % w / 10)) };
  const s = createGame(t, ATLANTIC);
  s.capital = Int32Array.from([152, 165, 175]);
  s.capitalCities = Array.from(s.capital, (cell, i) => ({ cell, name: `Capital ${i}`, x: cell % w, y: Math.floor(cell / w) }));
  s.importantCities = [[], [], []];
  rebuildCapitalIndex(s);
  startWorld(s, [0, 1]);
  for (const e of s.empires) if (e.cells) e.troops = 1000;
  return s;
}
/** A host that has just shared its world, and the keyframe a guest would receive. */
function hosted(seed = 7) {
  const { sc, ...state } = world();
  const host = new LockstepSim();
  host.init(state, sc.id, undefined, undefined, seed);
  const bytes = host.keyframe(true, 1000);
  return { host, bytes };
}
const turns = (from: number, epoch: number, count: number): Turn[] => Array.from({ length: count }, (_, i) => ({
  n: from + i, e: epoch, ticks: i % 3 === 1 ? 2 : 1,
  ...(i === 5 ? { acts: [{ c: 1, a: { type: 'attack', cell: 152, share: 0.25 } }] } : {}),
  ...(i === 40 ? { acts: [{ c: 0, a: { type: 'expand', share: 0.5 } }] } : {}),
}));

describe('lockstep multiplayer', () => {
  it('two players given the same keyframe and the same turns end with the same world', () => {
    const { host, bytes } = hosted();
    const guest = new LockstepSim();
    expect(guest.load(bytes.slice())).toBe('loaded');
    expect(guest.hash()).toBe(host.hash());
    for (const turn of turns(host.turn, host.epoch, 120)) { host.run(turn); guest.run(turn); }
    expect(host.game?.tick).toBeGreaterThan(120);
    expect(guest.game?.tick).toBe(host.game?.tick);
    expect(Array.from(guest.game?.owner ?? [])).toEqual(Array.from(host.game?.owner ?? []));
    expect(guest.game?.empires.map(e => e.troops)).toEqual(host.game?.empires.map(e => e.troops));
    expect(guest.hash()).toBe(host.hash());
  });
  it('a guest that joins mid-game from a later keyframe stays identical', () => {
    const { host, bytes } = hosted();
    const early = new LockstepSim(); early.load(bytes.slice());
    for (const turn of turns(host.turn, host.epoch, 60)) { host.run(turn); early.run(turn); }
    const later = host.keyframe(false, 2000), late = new LockstepSim();
    // Without the map itself the newcomer has to ask for it.
    expect(late.load(later.slice())).toBe('terrain');
    const full = host.keyframe(true, 3000);
    expect(late.load(full.slice())).toBe('loaded');
    expect(early.load(full.slice())).toBe('loaded');
    for (const turn of turns(host.turn, host.epoch, 80)) { host.run(turn); early.run(turn); late.run(turn); }
    expect(late.hash()).toBe(host.hash());
    expect(early.hash()).toBe(host.hash());
  });
  it('orders apply on every copy and report to the country that gave them', () => {
    const { host, bytes } = hosted();
    const guest = new LockstepSim(); guest.load(bytes.slice());
    const turn: Turn = { n: host.turn, e: host.epoch, ticks: 0, acts: [{ c: 1, a: { type: 'attack', cell: 152, share: 0.25 } }] };
    expect(host.run(turn)).toEqual([{ countryId: 1, text: 'Attack ordered' }]);
    expect(guest.run(turn)).toEqual([{ countryId: 1, text: 'Attack ordered' }]);
    expect(guest.game?.offensives.length).toBe(host.game?.offensives.length);
  });
  it('ignores a keyframe older than the one already loaded', () => {
    const { host, bytes } = hosted();
    const guest = new LockstepSim(); guest.load(bytes.slice());
    const newer = host.keyframe(false, 5000);
    expect(guest.load(newer.slice())).toBe('loaded');
    expect(guest.load(bytes.slice())).toBe('stale');
  });
  it('the world fingerprint notices a single differing cell or troop count', () => {
    const { host } = hosted();
    const g = host.game as GameState, before = worldHash(g, 1);
    g.owner[3] = g.owner[3] === 0 ? 1 : 0;
    expect(worldHash(g, 1)).not.toBe(before);
    g.owner[3] = g.owner[3] === 0 ? 1 : 0;
    expect(worldHash(g, 1)).toBe(before);
    (g.empires[0] as { troops: number }).troops += 0.001;
    expect(worldHash(g, 1)).not.toBe(before);
    expect(worldHash(g, 2)).not.toBe(worldHash(g, 1));
  });
  it('leaves Math.random untouched outside the simulation', () => {
    const original = Math.random, { host } = hosted();
    host.run({ n: host.turn, e: host.epoch, ticks: 3 });
    expect(Math.random).toBe(original);
  });
});

describe('turn inbox', () => {
  const t = (n: number, e = 1): Turn => ({ n, e, ticks: 1 });
  it('runs turns in order even when they arrive shuffled or repeated', () => {
    const inbox = new TurnInbox(), ran: number[] = [];
    let next = 0;
    for (const n of [2, 0, 0, 1, 4, 3, 2]) inbox.add(t(n), next, 1);
    for (let turn = inbox.take(next, 1); turn; turn = inbox.take(next, 1)) { ran.push(turn.n); next = turn.n + 1; }
    expect(ran).toEqual([0, 1, 2, 3, 4]);
    expect(inbox.size).toBe(0);
  });
  it('waits at a missing turn and reports the gap', () => {
    const inbox = new TurnInbox();
    inbox.add(t(5), 3, 1); inbox.add(t(4), 3, 1);
    expect(inbox.take(3, 1)).toBeUndefined();
    expect(inbox.gap(3, 1)).toBe(true);
    inbox.add(t(3), 3, 1);
    expect(inbox.gap(3, 1)).toBe(false);
    expect(inbox.take(3, 1)?.n).toBe(3);
  });
  it('never runs turns from another keyframe and drops old ones after a reload', () => {
    const inbox = new TurnInbox();
    inbox.add(t(3, 1), 3, 2);
    expect(inbox.size).toBe(0);
    inbox.add(t(3, 3), 3, 2); inbox.add(t(4, 2), 3, 2);
    expect(inbox.take(3, 2)).toBeUndefined();
    expect(inbox.ahead(2)).toBe(true);
    inbox.prune(3, 3);
    expect(inbox.size).toBe(1);
    expect(inbox.take(3, 3)?.e).toBe(3);
  });
  it('rejects malformed turns', () => {
    const inbox = new TurnInbox();
    for (const bad of [null, {}, { n: -1, e: 1, ticks: 1 }, { n: 0, e: 1, ticks: 99 }, { n: 0, e: 1, ticks: 1.5 }]) inbox.add(bad, 0, 1);
    expect(inbox.size).toBe(0);
  });
});

describe('shared randomness and settings', () => {
  it('the same seed gives the same sequence and the state resumes it', () => {
    const a = createRng(42), b = createRng(42);
    const first = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(first);
    const c = createRng(0); c.state = a.state;
    expect(c.next()).toBe(a.next());
    expect(first.every(v => v >= 0 && v < 1)).toBe(true);
  });
  it('unlimited settings survive the trip to other players', () => {
    expect(decode<{ max: number; low: number }>(encode({ max: Infinity, low: -Infinity }))).toEqual({ max: Infinity, low: -Infinity });
    expect(decode<typeof CONFIG>(encode(CONFIG)).fortMaxCells).toBe(CONFIG.fortMaxCells);
  });
});
