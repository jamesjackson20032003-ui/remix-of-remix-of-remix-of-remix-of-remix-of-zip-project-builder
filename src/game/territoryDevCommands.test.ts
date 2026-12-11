import { describe, expect, it } from 'vitest';
import { canInvade, createGame, openWar, type GameState } from './state';
import { LAND, type Terrain } from './terrain';
import type { Scenario } from './scenarios';
import { executeDevCommand } from './devCommands';
import { peaceKey } from './peace';
import { createTokenState } from './tokens';
import { createLeaderState } from './leaders';
import { applyAction } from '../multiplayer/rules';

function world(): GameState {
  const w = 20, h = 10, n = w * h;
  const t: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < 10 ? 0 : 1), terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const sc: Scenario = { id: 'territory-test', name: 'Test', map: { src: '', width: w, height: h }, player: { name: 'Germany', color: '#334455' }, empires: ['Germany', 'France'].map(name => ({ name, color: '#884422', personality: { aggression: 0, expandBias: 0, naval: 0 } })), alliances: [], startTroops: 500, winShare: 1, aiSpawn: { minDistance: 1, minRegion: 1 } };
  const s = createGame(t, sc); s.phase = 'play'; s.capital.set([0, 19]);
  for (const e of s.empires) { e.nextThink = 999999; e.isPlayer = e.id === 0; }
  return s;
}
describe('territory Tools', () => {
  it('buffers two cells deep on both frontier sides and razes forts', () => {
    const s = world(); s.fort = new Uint8Array(200).fill(5);
    expect(executeDevCommand(s, 0, '/buffer Germany France 2').error).toBeUndefined();
    expect([...s.owner].filter(id => id === -1)).toHaveLength(40);
    expect([s.owner[7], s.owner[8], s.owner[9], s.owner[10], s.owner[11], s.owner[12]]).toEqual([0, -1, -1, -1, -1, 1]);
    expect(s.fort[9]).toBe(0); expect(s.fort[7]).toBe(5);
    expect(executeDevCommand(s, 0, '/buffer France 6').error).toBe(true);
  });
  it('rings only the named country and preserves the other side', () => {
    const s = world(); executeDevCommand(s, 0, '/buffer France 1');
    expect([...s.owner].filter(id => id === -1)).toHaveLength(10);
    expect(s.owner[9]).toBe(0); expect(s.owner[10]).toBe(-1);
  });
  it('partitions exactly 30% under the actor with a capital and proportional reserve', () => {
    const s = world(), old = s.empires[1]; if (!old) throw new Error('Missing France');
    const before = old.troops; expect(executeDevCommand(s, 0, '/partition France').error).toBeUndefined();
    const puppet = s.empires[2]; expect(puppet).toMatchObject({ name: 'Puppet France', cells: 30, troops: before * 0.3 });
    expect(old).toMatchObject({ name: 'Free France', cells: 70, troops: before * 0.7 });
    expect(s.overlord?.get(2)).toBe(0); expect(s.owner[s.capital[2] ?? -1]).toBe(2);
    expect(s.capitalCities).toHaveLength(3); expect(s.treasury.coins).toHaveLength(3);
    expect(s.owner[19]).toBe(1);
  });
  it('supports spectator overlords and rejects invalid shares without mutation', () => {
    const s = world(); expect(executeDevCommand(s, -1, '/partition France 30').error).toBe(true);
    for (const share of [0, 100, 2]) expect(executeDevCommand(s, 0, `/partition France ${share}`).error).toBe(true);
    expect(s.empires).toHaveLength(2);
    expect(executeDevCommand(s, -1, '/partition France 40 Germany').error).toBeUndefined(); expect(s.empires[2]?.cells).toBe(40);
  });
  it('reunifies without combat losses and pools reserve, land, population and coins', () => {
    const s = world(); executeDevCommand(s, 0, '/partition France');
    const p = s.empires[2], f = s.empires[1]; if (!p || !f) throw new Error('Missing split');
    const troops = p.troops + f.troops, population = (p.population ?? 0) + (f.population ?? 0);
    s.treasury.coins[2] = 25; const coins = s.treasury.coins[1] ?? 0;
    expect(executeDevCommand(s, 0, '/reunify Puppet_France Free_France').error).toBeUndefined();
    expect(f.name).toBe('France'); expect(f.cells).toBe(100); expect(f.troops).toBeCloseTo(troops);
    expect(f.population).toBeCloseTo(population); expect(s.treasury.coins[1]).toBe(coins + 25);
    expect(p.alive).toBe(false); expect(s.overlord?.has(2)).toBe(false); expect(s.owner.includes(2)).toBe(false);
  });
  it('releases a puppet when no free twin survives', () => {
    const s = world(); executeDevCommand(s, 0, '/puppet France');
    expect(executeDevCommand(s, 0, '/reunify Puppet_France').error).toBeUndefined(); expect(s.overlord?.has(1)).toBe(false); expect(s.empires[1]?.name).toBe('France');
  });
  it('neutralizes a radius-1 disk, retaining civilians and clearing local counters', () => {
    const s = world(); s.tokens = createTokenState(); s.tokens.guards = [{ empire: 0, enemy: 1, cell: 45, strength: 20 }];
    s.leaders = createLeaderState(s); const r = s.leaders.rulers[0]; if (r) r.cell = 45;
    s.fort = new Uint8Array(200).fill(5); const people = s.demography?.people[45];
    expect(executeDevCommand(s, 0, '/neutralize 5 2 1').error).toBeUndefined();
    expect([...s.owner].filter(id => id === -1)).toHaveLength(5); expect(s.fort[45]).toBe(0);
    expect(s.tokens.guards).toEqual([]); expect(s.demography?.people[45]).toBe(people);
    if (r) expect(s.owner[r.cell]).toBe(0);
    expect(executeDevCommand(s, 0, '/neutralize 20 2 1').error).toBe(true);
  });
  it('unclaim releases a whole country and triggers defeat cleanup', () => {
    const s = world(); expect(executeDevCommand(s, 0, '/unclaim France').error).toBeUndefined();
    expect(s.empires[1]?.alive).toBe(false); expect(s.owner.includes(1)).toBe(false); expect([...s.owner].filter(id => id === -1)).toHaveLength(100);
  });
  it('ends war and enforces exactly 300 days, with zero removing the lock', () => {
    const s = world(); openWar(s, 0, 1); s.tick = 50;
    expect(executeDevCommand(s, 0, '/truce Germany France 300').error).toBeUndefined();
    expect(s.wars.size).toBe(0); expect(s.truces?.get(peaceKey(0, 1))).toBe(350);
    s.tick = 349; expect(canInvade(s, 0, 1)).toBe(false); s.tick = 350; expect(canInvade(s, 0, 1)).toBe(true);
    executeDevCommand(s, 0, '/truce France 10'); expect(canInvade(s, 0, 1)).toBe(false);
    executeDevCommand(s, 0, '/truce France 0'); expect(canInvade(s, 0, 1)).toBe(true);
  });
  it('applies new commands through the existing shared Tools action', () => {
    const s = world(); expect(applyAction(s, 0, { type: 'tools', command: '/partition France 30 Germany' })).toContain('Puppet France'); expect(s.empires[2]?.cells).toBe(30);
  });
});