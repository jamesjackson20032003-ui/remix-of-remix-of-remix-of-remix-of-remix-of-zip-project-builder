import { maxZoom } from '@/game/viewport';

export interface Camera { scale: number; ox: number; oy: number }
export interface Point { x: number; y: number }
export function zoomAt(view: Camera, from: Point, to: Point, next: number, fit: number, cells: number): Camera {
  const scale = Math.min(maxZoom(fit, cells), Math.max(fit * 0.7, next));
  return { scale, ox: to.x - (from.x - view.ox) / view.scale * scale, oy: to.y - (from.y - view.oy) / view.scale * scale };
}
export function wheelScale(scale: number, delta: number, mode: number): number {
  return scale * Math.exp(-delta * (mode === 1 ? 16 : mode === 2 ? 100 : 1) * 0.0018);
}
/** Tracks a whole gesture, so lifting one finger after a pinch cannot become a tap. */
export class MapGesture {
  points = new Map<number, Point>();
  moved = 0;
  pinch: { d: number; midpoint: Point } | null = null;
  down(id: number, p: Point) {
    if (!this.points.size) this.moved = 0;
    this.points.set(id, p);
    if (this.points.size > 1) this.moved = 999;
    this.pinch = this.measure();
  }
  measure() {
    const [a, b] = [...this.points.values()];
    if (!a || !b || this.points.size !== 2) return null;
    return { d: Math.hypot(a.x - b.x, a.y - b.y), midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  move(id: number, p: Point, view: Camera, fit: number, cells: number): Camera {
    const previous = this.points.get(id);
    if (!previous) return view;
    this.points.set(id, p);
    if (this.points.size === 1) {
      const dx = p.x - previous.x, dy = p.y - previous.y;
      this.moved += Math.abs(dx) + Math.abs(dy);
      return this.moved > 6 ? { ...view, ox: view.ox + dx, oy: view.oy + dy } : view;
    }
    const next = this.measure(), old = this.pinch;
    this.pinch = next;
    return next && old && old.d > 0 ? zoomAt(view, old.midpoint, next.midpoint, view.scale * next.d / old.d, fit, cells) : view;
  }
  up(id: number, cancelled = false): Point | null {
    const p = this.points.get(id);
    if (cancelled) this.moved = 999;
    this.points.delete(id);
    this.pinch = this.measure();
    return p && !cancelled && this.moved <= 6 && this.points.size === 0 ? p : null;
  }
}