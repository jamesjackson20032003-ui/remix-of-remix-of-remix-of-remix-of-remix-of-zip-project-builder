/** Confirmed waypoints only: rendering runs on browser time, never advances combat. */
export interface MotionPoint { x: number; y: number }
/** Readiness motion stays inside the occupied cell; it never advances a battle. */
export function combatReadiness(point: MotionPoint, id: number, now: number, fighting: boolean): MotionPoint {
  if (!fighting || now === 0) return point;
  const phase = now / 340 + id * 2.399;
  return { x: point.x + Math.sin(phase) * 0.12, y: point.y + Math.sin(phase * 0.73) * 0.12 };
}
interface Waypoint extends MotionPoint { at: number }
interface Track { tick: number; lastAt: number; movedAt: number; points: Waypoint[] }

export class UnitMotion {
  private tracks = new Map<string, Track>();
  private tick = -1;
  private world: object | null = null;
  private packetAt = -1;
  private packetMs = 100;
  private delay: number;
  /** Solo play: stretch each step over the unit's own marching pace so it never rests between steps. */
  private continuous = false;
  /** A playback buffer absorbs packet jitter; never predicts unconfirmed movement. */
  constructor(private readonly baseDelay = 100) { this.delay = baseDelay; }

  begin(world: object, tick: number, now = 0, networked = false) {
    if (this.world !== world || tick < this.tick) {
      this.tracks.clear();
      this.packetAt = -1;
      this.packetMs = this.baseDelay;
      this.delay = this.baseDelay;
    }
    if (networked && now > 0 && tick !== this.tick) {
      if (this.packetAt >= 0 && tick > this.tick) {
        const interval = now - this.packetAt;
        if (interval >= 8 && interval <= 1000) {
          this.packetMs += (interval - this.packetMs) * 0.25;
          // Follow the measured packet cadence rather than starving a fixed 100ms buffer.
          this.delay = Math.max(this.baseDelay, Math.min(240, this.packetMs * 1.5));
        }
      }
      this.packetAt = now;
    } else if (!networked) {
      this.delay = this.baseDelay;
      this.packetAt = -1;
    }
    this.continuous = !networked && now > 0;
    this.world = world;
    this.tick = tick;
  }

  sampleGrid(key: string, tick: number, now: number, cell: number, width: number, cells?: ArrayLike<number>, cursor?: number): MotionPoint {
    const point = (c: number) => ({ x: c % width + 0.5, y: Math.floor(c / width) + 0.5 });
    const track = this.tracks.get(key), last = track?.points[track.points.length - 1];
    let route: MotionPoint[] | undefined;
    if (track && last && track.tick !== tick && cells && cursor !== undefined) {
      const from = Math.floor(last.y) * width + Math.floor(last.x);
      const end = Math.min(cursor, cells.length - 1);
      if (cells[end] === cell) {
        // Only already traversed cells; never read ahead into an unconfirmed march.
        for (let i = end - 1; i >= Math.max(0, end - 64); i--) {
          if (cells[i] !== from) continue;
          route = [];
          for (let j = i + 1; j <= end; j++) {
            const c = cells[j];
            if (c !== undefined) route.push(point(c));
          }
          break;
        }
      }
    }
    return this.sample(key, tick, now, point(cell), route);
  }

  sample(key: string, tick: number, now: number, target: MotionPoint, route?: readonly MotionPoint[]): MotionPoint {
    let track = this.tracks.get(key);
    if (!track || now === 0) {
      track = { tick, lastAt: now, movedAt: -1, points: [{ ...target, at: now }] };
      this.tracks.set(key, track);
      return target;
    }
    const last = track.points[track.points.length - 1];
    if (!last) return target;
    if (tick !== track.tick) {
      // Teleports/recovery snapshots must not draw a column crossing unrelated land.
      if (Math.hypot(last.x - target.x, last.y - target.y) > 40) {
        track.points = [{ ...target, at: now }];
      } else if (this.continuous) {
        if (last.x !== target.x || last.y !== target.y) {
          const tickMs = Math.max(16, now - track.lastAt), since = now - track.movedAt;
          // Marching: the step lasts as long as the previous one took. Fresh start: one tick.
          const span = track.movedAt >= 0 && since <= 1500 ? Math.max(tickMs, since) : Math.min(tickMs, 600);
          const steps = route?.length ? route : [target];
          const start = Math.min(Math.max(last.at, now), now + 600);
          if (last.at < start) track.points.push({ x: last.x, y: last.y, at: start });
          for (let i = 0; i < steps.length; i++) {
            const point = steps[i];
            if (point) track.points.push({ ...point, at: start + span * (i + 1) / steps.length });
          }
          if (track.points.length > 128) track.points.splice(0, track.points.length - 128);
          track.movedAt = now;
        }
      } else {
        const steps = route?.length ? route : [target];
        const start = track.lastAt;
        for (let i = 0; i < steps.length; i++) {
          const point = steps[i];
          if (point) track.points.push({ ...point, at: start + (now - start) * (i + 1) / steps.length });
        }
        // Bounded history even when a tab is suspended or routes are unexpectedly large.
        if (track.points.length > 128) track.points.splice(0, track.points.length - 128);
      }
      track.tick = tick;
      track.lastAt = now;
    }
    const time = this.continuous ? now : now - this.delay;
    while (track.points.length > 2 && (track.points[1]?.at ?? Infinity) <= time) track.points.shift();
    const a = track.points[0], b = track.points[1];
    if (!a) return target;
    if (!b) return a;
    const f = Math.max(0, Math.min(1, (time - a.at) / Math.max(1, b.at - a.at)));
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  retain(keys: ReadonlySet<string>) {
    for (const key of this.tracks.keys()) if (!keys.has(key)) this.tracks.delete(key);
  }
}