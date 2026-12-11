import { describe, expect, it } from 'vitest';
import { ATLANTIC } from '@/game/scenarios';
import { createGame, rebuildCapitalIndex, type GameState } from '@/game/state';
import { LAND, type Terrain } from '@/game/terrain';
import { startWorld } from './rules';
import { AuthoritativeGuest, AuthoritativeHost } from './sync';

function makeWorld(): GameState {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = {
    w, h, terrain: new Uint8Array(n).fill(LAND),
    waterDist: new Uint16Array(n), landDist: new Uint16Array(n),
    river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n),
    continent: new Int32Array(n), continents: [{ id: 0, size: n }],
    shore: new Uint8Array(n), landCount: n,
    initialOwner: Int16Array.from({ length: n }, (_, c) => Math.floor((c % w) / 10)),
  };
  const s = createGame(t, ATLANTIC);
  s.capital = Int32Array.from([152, 165, 175]);
  s.capitalCities = Array.from(s.capital, (cell, i) => ({ cell, name: `Capital ${i}`, x: cell % w, y: Math.floor(cell / w) }));
  s.importantCities = [[], [], []];
  rebuildCapitalIndex(s);
  startWorld(s, [0, 1]);
  for (const e of s.empires) if (e.cells) e.troops = 1000;
  return s;
}

function setupMatch(seed = 11) {
  const { sc, ...state } = makeWorld();
  const host = new AuthoritativeHost();
  host.init(state, sc.id, undefined, undefined, seed);
  const keyframe = host.emitKeyframe(true, 1000);
  const guestA = new AuthoritativeGuest();
  const guestB = new AuthoritativeGuest();
  expect(guestA.loadKeyframe(keyframe.slice())).toBe('loaded');
  expect(guestB.loadKeyframe(keyframe.slice())).toBe('loaded');
  return { host, guestA, guestB };
}

describe('host-authoritative multiplayer sync', () => {
  it('keeps host and multiple guests on the exact same tick, borders and troops via compact deltas', () => {
    const { host, guestA, guestB } = setupMatch();
    for (let i = 0; i < 40; i++) {
      const acts = i === 5 ? [{ c: 1, a: { type: 'attack', cell: 152, share: 0.25 } }] : [];
      const stepped = host.step(i % 2 === 0 ? 1 : 2, acts, 1.5, 10_000 + i * 100);
      expect(stepped).not.toBeNull();
      const resA = guestA.receiveDelta(stepped!.bytes.slice(), 10_020 + i * 100);
      const resB = guestB.receiveDelta(stepped!.bytes.slice(), 10_045 + i * 100);
      expect(resA.applied).toBe(1);
      expect(resB.applied).toBe(1);
    }
    expect(host.game?.tick).toBe(60);
    expect(guestA.game?.tick).toBe(60);
    expect(guestB.game?.tick).toBe(60);
    expect(Array.from(guestA.game?.owner ?? [])).toEqual(Array.from(host.game?.owner ?? []));
    expect(Array.from(guestB.game?.owner ?? [])).toEqual(Array.from(host.game?.owner ?? []));
    expect(guestA.game?.empires.map(e => e.troops)).toEqual(host.game?.empires.map(e => e.troops));
    expect(guestB.game?.empires.map(e => e.troops)).toEqual(host.game?.empires.map(e => e.troops));
    expect(guestA.stats()).toMatchObject({ role: 'guest', serverTick: 60, clientTick: 60, ticksBehind: 0, status: 'synced', gameSpeed: 1.5 });
  });

  it('applies out-of-order and duplicate deltas in sequence without drift', () => {
    const { host, guestA } = setupMatch();
    const d1 = host.step(1, [], 1, 1000)!.bytes;
    const d2 = host.step(2, [], 1, 1100)!.bytes;
    const d3 = host.step(1, [], 1, 1200)!.bytes;

    // d3 and d2 arrive before d1
    const r3 = guestA.receiveDelta(d3.slice(), 1210);
    expect(r3.applied).toBe(0);
    expect(r3.gapFrom).toBe(2);
    expect(guestA.stats().status).toBe('catching-up');
    expect(guestA.game?.tick).toBe(0); // never advances ahead of missing delta

    const r2 = guestA.receiveDelta(d2.slice(), 1220);
    expect(r2.applied).toBe(0);
    expect(r2.gapFrom).toBe(2);

    // d1 arrives -> drains d1, d2, d3 in order
    const r1 = guestA.receiveDelta(d1.slice(), 1230);
    expect(r1.applied).toBe(3);
    expect(r1.gapFrom).toBeNull();
    expect(guestA.game?.tick).toBe(host.game?.tick);
    expect(guestA.stats().status).toBe('synced');

    // Duplicate d2 is ignored cleanly
    expect(guestA.receiveDelta(d2.slice(), 1240).applied).toBe(0);
    expect(guestA.game?.tick).toBe(host.game?.tick);
  });

  it('recovers small drops via delta replay and long disconnects via keyframe catch-up', () => {
    const { host, guestA } = setupMatch();
    const first = host.step(1, [], 1, 1000)!;
    expect(guestA.receiveDelta(first.bytes.slice(), 1010).applied).toBe(1);

    // Drop two deltas, deliver the fourth
    host.step(1, [], 1, 1100);
    host.step(1, [], 1, 1200);
    const fourth = host.step(1, [], 1, 1300)!;
    const gapRes = guestA.receiveDelta(fourth.bytes.slice(), 1310);
    expect(gapRes.gapFrom).toBe(3);
    const replayed = host.replayFrom(gapRes.gapFrom!);
    expect(replayed?.length).toBe(3);
    for (const bytes of replayed!) guestA.receiveDelta(bytes.slice(), 1320);
    expect(guestA.game?.tick).toBe(host.game?.tick);
    expect(guestA.stats().status).toBe('synced');

    // Simulate disconnect: host runs 25 steps while guest is offline
    let latest!: Uint8Array;
    for (let i = 0; i < 70; i++) latest = host.step(1, [], 1, 2000 + i * 100)!.bytes;
    const reconnectRes = guestA.receiveDelta(latest.slice(), 5000);
    expect(reconnectRes.needResync).toBe(true);
    expect(guestA.stats().status).toBe('resyncing');

    // Host sends keyframe -> guest snaps straight to current serverTick and resumes deltas
    const kf = host.emitKeyframe(false, 5000);
    expect(guestA.loadKeyframe(kf.slice())).toBe('loaded');
    expect(guestA.game?.tick).toBe(host.game?.tick);
    expect(guestA.stats()).toMatchObject({ ticksBehind: 0, status: 'synced' });

    const next = host.step(2, [], 1, 5100)!;
    expect(guestA.receiveDelta(next.bytes.slice(), 5120).applied).toBe(1);
    expect(guestA.game?.tick).toBe(host.game?.tick);
  });

  it('rejects unauthorized non-player actions and propagates valid player actions to guests', () => {
    const { host, guestA } = setupMatch();
    // Country 2 is AI (isPlayer === false), so actions targeting it as actor are rejected
    const bad = host.step(0, [{ c: 2, a: { type: 'attack', cell: 152, share: 0.25 } }], 1, 1000)!;
    expect(bad.notices).toEqual([{ countryId: 2, text: 'Order unavailable' }]);
    expect(host.game?.offensives.length).toBe(0);

    const good = host.step(0, [{ c: 1, a: { type: 'attack', cell: 152, share: 0.25 } }], 1, 1050)!;
    expect(good.notices).toEqual([{ countryId: 1, text: 'Attack ordered' }]);
    expect(host.game?.offensives.length).toBe(1);

    // Guest receives both deltas and matches authoritative offensives
    guestA.receiveDelta(bad.bytes.slice(), 1010);
    const applied = guestA.receiveDelta(good.bytes.slice(), 1060);
    expect(applied.notices).toEqual([{ countryId: 1, text: 'Attack ordered' }]);
    expect(guestA.game?.offensives.length).toBe(1);
  });

  it('supports seamless host migration from a synced guest', () => {
    const { host, guestA, guestB } = setupMatch();
    for (let i = 0; i < 10; i++) {
      const d = host.step(1, [], 1, 1000 + i * 100)!;
      guestA.receiveDelta(d.bytes.slice(), 1020 + i * 100);
      guestB.receiveDelta(d.bytes.slice(), 1030 + i * 100);
    }
    // Host leaves -> guestA is promoted to authoritative host
    const promoted = new AuthoritativeHost();
    const kf = promoted.adoptFromGuest(guestA);
    expect(guestB.loadKeyframe(kf.slice())).toBe('loaded');

    const next = promoted.step(3, [], 2, 2500)!;
    expect(guestB.receiveDelta(next.bytes.slice(), 2520).applied).toBe(1);
    expect(guestB.game?.tick).toBe(13);
    expect(promoted.game?.tick).toBe(13);
  });
});