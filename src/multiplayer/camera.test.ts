import { describe, expect, it } from 'vitest';
import { MapGesture, wheelScale, zoomAt } from './camera';
import { maxZoom } from '@/game/viewport';
describe('multiplayer navigation parity', () => {
  it('keeps the world point under the wheel cursor', () => {
    const v = { scale: 2, ox: 10, oy: 20 }, p = { x: 80, y: 90 };
    const n = zoomAt(v, p, p, 4, 1, 100);
    expect((p.x - n.ox) / n.scale).toBe(35);
    expect((p.y - n.oy) / n.scale).toBe(35);
  });
  it('uses normal-play zoom limits', () => {
    const p = { x: 0, y: 0 }, v = { scale: 1, ox: 0, oy: 0 };
    expect(zoomAt(v, p, p, 0, 2, 5_120_000).scale).toBe(1.4);
    expect(zoomAt(v, p, p, 10000, 2, 5_120_000).scale).toBe(maxZoom(2, 5_120_000));
  });
  it('scales wheel deltas rather than jumping per event', () => {
    expect(wheelScale(1, 1, 1)).toBeCloseTo(wheelScale(1, 16, 0));
    expect(wheelScale(1, 1, 0)).toBeCloseTo(Math.exp(-0.0018));
    expect(wheelScale(1, 100, 0)).toBeLessThan(wheelScale(1, 1, 0));
  });
  it('pinches and pans together without dispatching a tap', () => {
    const gesture = new MapGesture();
    gesture.down(1, { x: 0, y: 0 }); gesture.down(2, { x: 100, y: 0 });
    const n = gesture.move(2, { x: 200, y: 0 }, { scale: 1, ox: 0, oy: 0 }, 1, 100);
    expect(n.scale).toBe(2); expect(n.ox).toBe(0);
    expect(gesture.up(2)).toBeNull(); expect(gesture.up(1)).toBeNull();
  });
  it('never dispatches a cancelled or dragged gesture', () => {
    const gesture = new MapGesture();
    gesture.down(1, { x: 10, y: 10 }); expect(gesture.up(1, true)).toBeNull();
    gesture.down(2, { x: 10, y: 10 }); gesture.move(2, { x: 18, y: 10 }, { scale: 1, ox: 0, oy: 0 }, 1, 100);
    expect(gesture.up(2)).toBeNull();
    gesture.down(3, { x: 20, y: 30 }); expect(gesture.up(3)).toEqual({ x: 20, y: 30 });
  });
});