import { describe, expect, it } from 'vitest';
import { walkBorders } from './walkBorders';
import type { GameState } from './state';

describe('Walk international walls', () => {
  it('uses exact country edges without duplicate walls or coastal walls', () => {
    const s = { t: { w: 3, h: 2 }, owner: new Int16Array([0, 1, -1, 0, 1, -1]) } as unknown as GameState;
    const before = Array.from(s.owner), edges = walkBorders(s, 20, 20);
    expect(edges).toHaveLength(2);
    expect(edges).toContainEqual({ ax: 20, az: 0, bx: 20, bz: 20, owner: 0 });
    expect(edges).toContainEqual({ ax: 20, az: 20, bx: 20, bz: 40, owner: 0 });
    expect(Array.from(s.owner)).toEqual(before);
  });
  it('updates after conquest and never wraps the last column into the next row', () => {
    const s = { t: { w: 2, h: 2 }, owner: new Int16Array([0, 0, 1, 1]) } as unknown as GameState;
    expect(walkBorders(s, 20, 20)).toHaveLength(2);
    s.owner.fill(0);
    expect(walkBorders(s, 20, 20)).toEqual([]);
  });
});