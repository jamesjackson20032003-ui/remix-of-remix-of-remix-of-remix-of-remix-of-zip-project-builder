import { describe, expect, it } from 'vitest';
import { combatReadiness, UnitMotion } from './unitMotion';

describe('confirmed multiplayer waypoint playback', () => {
  it('keeps combat readiness inside the occupied cell without mutating position', () => {
    const point = Object.freeze({ x: 3.5, y: 5.5 });
    const a = combatReadiness(point, 7, 1000, true), b = combatReadiness(point, 7, 1200, true);
    expect(a).not.toEqual(b);
    for (const p of [a, b]) { expect(Math.floor(p.x)).toBe(3); expect(Math.floor(p.y)).toBe(5); }
    expect(combatReadiness(point, 7, 0, true)).toBe(point);
    expect(combatReadiness(point, 7, 1200, false)).toBe(point);
    expect(point).toEqual({ x: 3.5, y: 5.5 });
  });
  it('moves between browser frames with an unchanged simulation tick', () => {
    const motion = new UnitMotion();
    motion.sample('d1', 1, 1000, { x: 0, y: 0 });
    motion.sample('d1', 2, 1100, { x: 10, y: 0 });
    expect(motion.sample('d1', 2, 1150, { x: 10, y: 0 }).x).toBe(5);
    expect(motion.sample('d1', 2, 1175, { x: 10, y: 0 }).x).toBe(7.5);
  });
  it('follows confirmed bends instead of cutting across the route', () => {
    const motion = new UnitMotion();
    motion.sample('d1', 1, 1000, { x: 0, y: 0 });
    motion.sample('d1', 2, 1100, { x: 10, y: 10 }, [{ x: 0, y: 10 }, { x: 10, y: 10 }]);
    expect(motion.sample('d1', 2, 1150, { x: 10, y: 10 })).toMatchObject({ x: 0, y: 10 });
  });
  it('stops at the last confirmed position during a pause or network stall', () => {
    const motion = new UnitMotion();
    motion.sample('d1', 1, 1000, { x: 0, y: 0 });
    motion.sample('d1', 2, 1100, { x: 10, y: 0 });
    expect(motion.sample('d1', 2, 9000, { x: 10, y: 0 })).toMatchObject({ x: 10, y: 0 });
  });
  it('uses only the confirmed part of a division or transport grid route', () => {
    const motion = new UnitMotion();
    motion.sampleGrid('d1', 1, 1000, 0, 10);
    motion.sampleGrid('d1', 2, 1100, 11, 10, [0, 10, 11, 12], 2);
    expect(motion.sampleGrid('d1', 2, 1150, 11, 10)).toMatchObject({ x: 0.5, y: 1.5 });
    expect(motion.sampleGrid('d1', 2, 9000, 11, 10)).toMatchObject({ x: 1.5, y: 1.5 });
  });
  it('does not jump when multiple ticks arrive together', () => {
    const motion = new UnitMotion();
    motion.sample('d1', 1, 1000, { x: 0, y: 0 });
    expect(motion.sample('d1', 8, 1100, { x: 14, y: 0 }).x).toBe(0);
    expect(motion.sample('d1', 8, 1150, { x: 14, y: 0 }).x).toBe(7);
  });
  it('clears tracks on a new world, rewind, and removal', () => {
    const motion = new UnitMotion(), world = {};
    motion.begin(world, 10);
    motion.sample('d1', 10, 1000, { x: 0, y: 0 });
    motion.begin(world, 1);
    expect(motion.sample('d1', 1, 1100, { x: 10, y: 0 }).x).toBe(10);
    motion.retain(new Set());
    expect(motion.sample('d1', 1, 1150, { x: 20, y: 0 }).x).toBe(20);
    motion.begin({}, 1);
    expect(motion.sample('d1', 1, 1200, { x: 30, y: 0 }).x).toBe(30);
  });
  it('adapts its online buffer to late packets instead of freezing at the last waypoint', () => {
    const motion = new UnitMotion(), world = {};
    const draw = (tick: number, now: number, x: number) => {
      motion.begin(world, tick, now, true);
      return motion.sample('d1', tick, now, { x, y: 0 });
    };
    draw(1, 1000, 0); draw(2, 1100, 10); draw(3, 1210, 20); draw(4, 1330, 30); draw(5, 1450, 40); draw(6, 1600, 50);
    const before = draw(6, 1605, 50).x, after = draw(6, 1615, 50).x;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(40);
  });
  it('renders immediately with reduced motion and never mutates input', () => {
    const motion = new UnitMotion(), point = Object.freeze({ x: 10, y: 0 });
    motion.sample('d1', 1, 1000, { x: 0, y: 0 });
    expect(motion.sample('d1', 2, 0, point)).toEqual(point);
  });
  it('solo: keeps a marching unit moving every frame between its steps', () => {
    const motion = new UnitMotion(), world = {};
    const draw = (tick: number, now: number, x: number) => { motion.begin(world, tick, now); return motion.sample('d1', tick, now, { x, y: 0 }).x; };
    draw(1, 1000, 0);
    draw(2, 1100, 1); // first step: one tick long
    draw(3, 1200, 1); draw(4, 1300, 1);
    expect(draw(5, 1400, 2)).toBe(1); // next step 300 ms later: glides for 300 ms, not 100
    expect(draw(5, 1550, 2)).toBeCloseTo(1.5);
    expect(draw(6, 1650, 2)).toBeCloseTo(1 + 250 / 300);
    expect(draw(7, 1700, 3)).toBeCloseTo(2);
    expect(draw(7, 1850, 3)).toBeCloseTo(2.5);
    expect(draw(7, 9000, 3)).toBe(3); // paused or halted: rests on the confirmed cell
  });
});