import { describe, expect, it } from 'vitest';
import { DayClock } from './dayClock';

describe('complete-day pacing', () => {
  it('finishes an expensive day and retains the remaining elapsed days', () => {
    const clock = new DayClock(); let now = 0, days = 0;
    clock.add(2000, 10, 1);
    expect(clock.run(2, 4, () => now, () => { now += 30; days++; return true; })).toBe(1);
    expect(days).toBe(1); expect(clock.backlog).toBe(19);
    for (let frame = 0; frame < 19; frame++) clock.run(2, 4, () => now, () => { now += 30; days++; return true; });
    expect(days).toBe(20); expect(clock.backlog).toBe(0);
  });
  it('respects the whole-day catch-up cap even when work is cheap', () => {
    const clock = new DayClock(); clock.add(1000, 10, 2);
    expect(clock.run(2, 4, () => 0, () => true)).toBe(2);
    expect(clock.backlog).toBe(18);
  });
  it('does not carry paused or invalid-world time into resumed play', () => {
    const clock = new DayClock(); clock.add(1000, 10, 1); clock.reset();
    expect(clock.run(2, 4, () => 0, () => true)).toBe(0);
    clock.add(1000, 10, 1); clock.run(2, 4, () => 0, () => false);
    expect(clock.backlog).toBe(0);
  });
});