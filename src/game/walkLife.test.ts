import { describe, expect, it } from 'vitest';
import { architectureFor, localWarMarkers, streetPoint, walkDamage } from './walkLife';
import type { GameState } from './state';
function state(): GameState {
  return { t: { w: 8, h: 8 }, owner: Int16Array.from({ length: 64 }, (_, i) => i % 8 < 4 ? 0 : 1), empires: [{ troops: 100 }, { troops: 100 }], capital: new Int32Array(), offensives: [], wars: new Map(), tick: 10 } as unknown as GameState;
}
describe('read-only walk connection', () => {
  it('keeps flying missiles visible beyond local scenery and reserves their own budget', () => {
    const s = state();
    s.missiles = { nextId: 2, lastLaunch: new Map(), silos: [], sams: [], craters: [], inFlight: [{ id: 1, from: 18, target: 22, owner: 0, launchTick: 0, impactTick: 20 }] };
    const m = localWarMarkers(s, 30000, 30000).find((m) => m.kind === 'missile');
    expect(m).toMatchObject({ x: 90, z: 50, altitude: 558 });
  });
  it('shows real silos, SAMs, launches and distinguishes nuclear from conventional impacts', () => {
    const s = state();
    s.missiles = { nextId: 3, lastLaunch: new Map(), silos: [{ cell: 18, owner: 0, next: 0 }], sams: [{ cell: 19, owner: 0, next: 0 }],
      inFlight: [{ id: 1, from: 18, target: 22, owner: 0, kind: 'nuke', launchTick: 0, impactTick: 20 }],
      craters: [{ cell: 20, x: 4.5, y: 2.5, radius: 3, owner: 0, tick: 5, kind: 'nuke' }, { cell: 21, x: 5.5, y: 2.5, radius: 1, owner: 0, tick: 6 }] };
    const before = JSON.stringify(s.missiles), markers = localWarMarkers(s, 50, 50);
    expect(markers.some((m) => m.kind === 'silo')).toBe(true); expect(markers.some((m) => m.kind === 'sam')).toBe(true);
    expect(markers.some((m) => m.kind === 'launch')).toBe(true);
    expect(markers.find((m) => m.kind === 'missile')).toMatchObject({ x: 90, z: 50, weapon: 'nuke' });
    expect(markers.find((m) => m.kind === 'impact' && m.weapon === 'nuke')).toMatchObject({ age: 5, radius: 60 });
    expect(markers.some((m) => m.kind === 'impact' && m.weapon === 'conventional')).toBe(true);
    expect(JSON.stringify(s.missiles)).toBe(before);
  });
  it('turns peaceful border posts into fronts only during war without changing land', () => {
    const s = state(), original = Array.from(s.owner);
    expect(localWarMarkers(s, 80, 80).some((m) => m.kind === 'border')).toBe(true);
    s.wars.set(1, 10);
    expect(localWarMarkers(s, 80, 80).some((m) => m.kind === 'front')).toBe(true);
    expect(Array.from(s.owner)).toEqual(original);
  });
  it('reads moving divisions at confirmed game positions', () => {
    const s = state();
    s.tokens = { divisions: [{ id: 3, empire: 0, cell: 18, goal: 19, strength: 12, fighting: false }], garrisons: [], nextId: 4 } as unknown as NonNullable<GameState['tokens']>;
    expect(localWarMarkers(s, 50, 50).find((m) => m.key === 'division-3')).toMatchObject({ x: 50, z: 50, moving: true });
    s.tokens.divisions[0].cell = 19;
    expect(localWarMarkers(s, 50, 50).find((m) => m.key === 'division-3')?.x).toBe(70);
  });
  it('keeps bombardment damage geographic across occupation', () => {
    const s = state(); expect(walkDamage(s, 0)).toBe(0);
    s.demography = { devastation: new Map([[0, { until: 20 }]]) } as unknown as NonNullable<GameState['demography']>;
    expect(walkDamage(s, 0)).toBe(1); s.owner[0] = 1; expect(walkDamage(s, 0)).toBe(1);
    s.tick = 20; expect(walkDamage(s, 0)).toBe(0);
  });
  it('chooses regional silhouettes and safe street lanes', () => {
    expect(architectureFor('Qing Empire', 0)).toBe('eastern'); expect(architectureFor('Egypt', 4)).toBe('adobe'); expect(architectureFor('Norway', 3)).toBe('alpine');
    expect(streetPoint(40, 40, 0)).toEqual({ x: 40, z: 66 }); expect(streetPoint(40, 40, 1)).toEqual({ x: 66, z: 40 });
  });
});
