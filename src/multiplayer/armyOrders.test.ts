import { describe, expect, it } from 'vitest';
import { applyAction, startWorld } from './rules';
import { createGame, rebuildCapitalIndex, type GameState } from '@/game/state';
import { syncTokens } from '@/game/tokens';
import { ATLANTIC } from '@/game/scenarios';
import { LAND, type Terrain } from '@/game/terrain';

function world(): GameState {
  const w = 30, h = 10, n = w * h;
  const t: Terrain = { w, h, terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n, initialOwner: Int16Array.from({ length: n }, (_, c) => Math.floor(c % w / 10)) };
  const s = createGame(t, ATLANTIC);
  s.capital = Int32Array.from([152, 165, 175]);
  s.capitalCities = Array.from(s.capital, (cell, i) => ({ cell, name: `Capital ${i}`, x: cell % w, y: Math.floor(cell / w) }));
  s.importantCities = [[], [], []];
  rebuildCapitalIndex(s);
  startWorld(s, [0, 1]);
  for (const e of s.empires) if (e.cells) e.troops = 100000;
  return s;
}
function guestArmy(s: GameState) {
  expect(applyAction(s, 1, { type: 'attack', cell: 152, share: 0.5 })).toBe('Attack ordered');
  const o = s.offensives.find(x => x.from === 1);
  if (!o) throw new Error('Missing army');
  return o;
}

describe('online army orders', () => {
  it('halves the strongest guest division on the host world', () => {
    const s = world(), o = guestArmy(s); syncTokens(s);
    const before = s.tokens?.divisions.filter(d => d.army === o.id) ?? [];
    const strongest = Math.max(...before.map(d => d.strength));
    expect(applyAction(s, 1, { type: 'split', army: o.id })).toBe('Division split in half');
    const after = s.tokens?.divisions.filter(d => d.army === o.id) ?? [];
    expect(after.length).toBe(before.length + 1);
    expect(after.filter(d => d.strength === strongest / 2).length).toBeGreaterThanOrEqual(2);
  });
  it('refuses orders for an army the sender does not own', () => {
    const s = world(), o = guestArmy(s);
    expect(applyAction(s, 0, { type: 'split', army: o.id })).toBe('Choose one of your armies');
    expect(applyAction(s, 0, { type: 'withdraw', army: o.id })).toBe('Choose one of your armies');
    expect(s.offensives).toContain(o);
  });
  it('holds, advances, reinforces and withdraws only the chosen guest army', () => {
    const s = world(), o = guestArmy(s);
    applyAction(s, 1, { type: 'armyOrder', army: o.id, order: 'hold' }); expect(o.order).toBe('hold');
    applyAction(s, 1, { type: 'armyOrder', army: o.id, order: 'advance' }); expect(o.order).toBe('advance');
    const troops = o.troops, reserve = s.empires[1]?.troops ?? 0;
    applyAction(s, 1, { type: 'reinforce', army: o.id, share: 0.25 });
    expect(o.troops).toBeCloseTo(troops + reserve * 0.25);
    applyAction(s, 1, { type: 'withdraw', army: o.id });
    expect(s.offensives.some(x => x.id === o.id)).toBe(false);
  });
});
