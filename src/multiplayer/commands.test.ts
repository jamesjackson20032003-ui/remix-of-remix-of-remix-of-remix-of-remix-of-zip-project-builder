import { describe, expect, it } from 'vitest';
import { applyAction, startWorld } from './rules';
import { createGame, isAtWar, openWar, rebuildCapitalIndex, type GameState } from '@/game/state';
import { createLeaderState, stepLeaders } from '@/game/leaders';
import { ATLANTIC } from '@/game/scenarios';
import { LAND, type Terrain } from '@/game/terrain';

function world(): GameState {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = { w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, initialOwner: Int16Array.from({ length: n }, (_, c) => Math.floor(c % w / 10)) };
  const s = createGame(t, ATLANTIC);
  s.capital = Int32Array.from([152, 165, 175]);
  s.capitalCities = Array.from(s.capital, (cell, i) => ({ cell, name: `Capital ${i}`, x: cell % w, y: Math.floor(cell / w) }));
  s.importantCities = [[], [{ cell: 78, name: 'Guest city', x: 18, y: 2 }], []];
  rebuildCapitalIndex(s);
  startWorld(s, [0, 1]);
  for (const e of s.empires) if (e.cells) e.troops = 1000;
  s.leaders = createLeaderState(s);
  return s;
}
function ruler(s: GameState, id: number) { const r = s.leaders?.rulers[id]; if (!r) throw new Error('Missing ruler'); return r; }
function marshal(s: GameState, id: number) { const m = s.leaders?.marshals.find(m => m.empire === id); if (!m) throw new Error('Missing general'); return m; }

describe('multiplayer offensives', () => {
  for (const combat of ['tokens', 'fronts'] as const) it(`declares war and launches the guest offensive atomically in ${combat}`, () => {
    const s = world(); startWorld(s, [0, 1], { rebellions: true, chaos: false, missiles: true, combat });
    const hostTroops = s.empires[0]?.troops;
    expect(applyAction(s, 1, { type: 'attack', cell: 152, share: 0.25 })).toBe('Attack ordered');
    expect(isAtWar(s, 1, 0)).toBe(true);
    expect(s.offensives.find(o => o.from === 1 && o.target === 0)?.troops).toBe(250);
    expect(s.empires[1]?.troops).toBe(750);
    expect(s.empires[0]?.troops).toBe(hostTroops);
  });
  it('reports insufficient troops without opening a war', () => {
    const s = world(), guest = s.empires[1]; if (!guest) throw new Error('Missing guest'); guest.troops = 0;
    expect(applyAction(s, 1, { type: 'attack', cell: 152 })).toBe('Not enough troops for an offensive');
    expect(isAtWar(s, 1, 0)).toBe(false); expect(s.offensives).toHaveLength(0);
  });
});
describe('multiplayer court and command', () => {
  it('moves only the guest court and the order survives simulation ticks', () => {
    const s = world(), hostCity = ruler(s, 0).city;
    applyAction(s, 1, { type: 'court', cell: 78 }); expect(ruler(s, 1).manual).toBe(true);
    for (let i = 0; i < 30; i++) { s.tick++; stepLeaders(s); }
    expect(ruler(s, 1).city).toBe(78); expect(ruler(s, 0).city).toBe(hostCity);
  });
  it('rejects another country’s city', () => {
    const s = world(), city = ruler(s, 1).city;
    expect(applyAction(s, 1, { type: 'court', cell: 152 })).toBe('That city is not yours'); expect(ruler(s, 1).city).toBe(city);
  });
  it('sends the guest royal guard to a war front', () => {
    const s = world(); openWar(s, 1, 0); applyAction(s, 1, { type: 'rulerFront', target: 0 });
    expect(ruler(s, 1).front).toBe(0); expect(ruler(s, 1).status).toBe('campaigning'); expect(ruler(s, 0).front).toBe(-1);
  });
  it('assigns own generals to fronts and reserve', () => {
    const s = world(), m = marshal(s, 1); openWar(s, 1, 0);
    applyAction(s, 1, { type: 'marshalFront', marshal: m.id, front: 0 }); expect(m.front).toBe(0); expect(m.auto).toBe(false);
    applyAction(s, 1, { type: 'marshalFront', marshal: m.id, front: -1 }); expect(m.front).toBe(-1);
  });
  it('toggles only the guest general’s automatic orders', () => {
    const s = world(), m = marshal(s, 1), host = marshal(s, 0), hostAuto = host.auto;
    applyAction(s, 1, { type: 'marshalAuto', marshal: m.id, on: false }); expect(m.auto).toBe(false);
    applyAction(s, 1, { type: 'marshalAuto', marshal: m.id, on: true }); expect(m.auto).toBe(true); expect(host.auto).toBe(hostAuto);
  });
  it('validates ownership for front, auto and map orders', () => {
    const s = world(), host = marshal(s, 0), before = structuredClone(host);
    expect(applyAction(s, 1, { type: 'marshalFront', marshal: host.id, front: -1 })).toBe('Choose one of your generals');
    expect(applyAction(s, 1, { type: 'marshalAuto', marshal: host.id, on: false })).toBe('Choose one of your generals');
    expect(applyAction(s, 1, { type: 'leaderMove', leader: { kind: 'marshal', id: host.id }, cell: 78 })).toBe('Choose one of your leaders');
    expect(applyAction(s, 1, { type: 'leaderMove', leader: { kind: 'ruler', id: 0 }, cell: 78 })).toBe('Choose one of your leaders'); expect(host).toEqual(before);
  });
  it('routes own ruler and general map orders through the host', () => {
    const s = world(), m = marshal(s, 1);
    applyAction(s, 1, { type: 'leaderMove', leader: { kind: 'ruler', id: 1 }, cell: 78 }); expect(ruler(s, 1).dest).toBe(78);
    applyAction(s, 1, { type: 'leaderMove', leader: { kind: 'marshal', id: m.id }, cell: 79 }); expect(m.goal).toBe(79); expect(m.auto).toBe(false);
  });
});
