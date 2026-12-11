import type { Empire, GameState } from './state';

export const TIMELAPSE_INTERVAL = 10;
export const TIMELAPSE_BYTES = 2 * 1024 * 1024;
export type TimelapseQuality = 'standard' | 'hd' | 'fullhd';
export const TIMELAPSE_QUALITIES: Record<TimelapseQuality, { label: string; w: number; h: number; bytes: number }> = {
  standard: { label: '360p', w: 128, h: 96, bytes: TIMELAPSE_BYTES },
  hd: { label: '720p', w: 320, h: 240, bytes: 12 * 1024 * 1024 },
  fullhd: { label: '1080p', w: 640, h: 480, bytes: 32 * 1024 * 1024 },
};
const QUALITY_KEY = 'landgrab-timelapse-quality';
export function readTimelapseQuality(): TimelapseQuality {
  try { const q = localStorage.getItem(QUALITY_KEY); return q === 'hd' || q === 'fullhd' ? q : 'standard'; } catch { return 'standard'; }
}
export function writeTimelapseQuality(q: TimelapseQuality) { try { localStorage.setItem(QUALITY_KEY, q); } catch { /* storage blocked */ } }
/** Plain, structured-cloneable replay used by the viewer and the saved-replay store. */
export interface ReplayData { scenarioName: string; startDate?: string | undefined; quality: TimelapseQuality; w: number; h: number; worldW: number; worldH: number; frames: ReplayFrame[]; events: ReplayEvent[] }
export interface ReplayCountry { name: string; color: [number, number, number]; cells: number; military: number; civilian: number }
export interface ReplayFrame { tick: number; owner: Int16Array; countries: ReplayCountry[]; wars: number; units: { cell: number; country: number; fighting: boolean }[] }
export interface ReplayEvent { id: number; tick: number; title: string; text: string }
/** Browser-session history, independent of saved/network state. Old frames thin progressively, retaining the opening. */
export class TimelapseRecorder {
  readonly w: number;
  readonly h: number;
  readonly samples: Int32Array;
  readonly frames: ReplayFrame[] = [];
  readonly events: ReplayEvent[] = [];
  private identities = new Map<Empire, number>();
  private lastEvent = 0;
  private nextTick = 0;
  private interval = TIMELAPSE_INTERVAL;
  private readonly budget: number;
  private ownerPool: Int16Array[] = [];
  private frameBytes = 0;
  constructor(readonly world: GameState, readonly quality: TimelapseQuality = 'standard') {
    const q = TIMELAPSE_QUALITIES[quality]; this.budget = q.bytes;
    const scale = Math.min(1, q.w / world.t.w, q.h / world.t.h);
    this.w = Math.max(1, Math.round(world.t.w * scale)); this.h = Math.max(1, Math.round(world.t.h * scale));
    this.samples = Int32Array.from({ length: this.w * this.h }, (_, i) => Math.min(world.t.h - 1, Math.floor((Math.floor(i / this.w) + 0.5) * world.t.h / this.h)) * world.t.w + Math.min(world.t.w - 1, Math.floor((i % this.w + 0.5) * world.t.w / this.w)));
  }
  private size(f: ReplayFrame) { return f.owner.byteLength + f.countries.length * 160 + f.units.length * 32; }
  private retire(f: ReplayFrame) {
    this.frameBytes -= this.size(f);
    if (this.ownerPool.length < 2) this.ownerPool.push(f.owner);
  }
  get bytes() { return this.frameBytes + this.events.length * 512; }
  capture(force = false) {
    const s = this.world;
    if (s.phase === 'spawn') return;
    if (s.nextEventId - 1 > this.lastEvent) for (const e of s.events) if (e.id > this.lastEvent) {
      this.events.push({ id: e.id, tick: e.tick, title: e.title.slice(0, 120), text: e.text.slice(0, 240) });
      this.lastEvent = e.id;
    }
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
    const last = this.frames[this.frames.length - 1];
    // Events remain exact; event storms must not bypass the adaptive frame interval.
    if (!force && (last?.tick === s.tick || s.tick < this.nextTick)) return;
    if (force && last?.tick === s.tick) { this.frames.pop(); this.retire(last); }
    const ids = s.empires.map(e => {
      let id = this.identities.get(e);
      if (id === undefined) { id = this.identities.size; this.identities.set(e, id); }
      return id;
    });
    const countries: ReplayCountry[] = [];
    for (const e of s.empires) countries[ids[e.id] ?? e.id] = { name: e.name, color: [...e.color], cells: e.cells, military: e.militaryCasualties ?? 0, civilian: e.civilianLosses ?? 0 };
    const owner = this.ownerPool.pop() ?? new Int16Array(this.samples.length);
    for (let i = 0; i < this.samples.length; i++) {
      const c = this.samples[i]; if (c === undefined) continue;
      const id = s.owner[c] ?? -1;
      owner[i] = id < 0 ? s.t.terrain[c] === 1 ? -1 : -2 : ids[id] ?? -1;
    }
    const units = (s.tokens?.divisions ?? []).slice(0, 180).map(d => ({ cell: d.cell, country: ids[d.empire] ?? -1, fighting: d.fighting }));
    const frame = { tick: s.tick, owner, countries, wars: s.wars.size, units };
    this.frames.push(frame); this.frameBytes += this.size(frame);
    // High-resolution wartime recording is background work, not a ten-day allocation storm.
    this.nextTick = s.tick + Math.max(this.interval, this.samples.length > 100000 && s.wars.size > 0 ? 40 : TIMELAPSE_INTERVAL);
    while (this.frames.length > 200 || (this.bytes > this.budget && this.frames.length > 2)) {
      // Preserve both endpoints and halve older history, rather than losing the opening to a ring buffer.
      const kept = this.frames.filter((f, i) => {
        if (i === 0 || i === this.frames.length - 1 || i % 2 === 0) return true;
        this.retire(f); return false;
      });
      if (kept.length === this.frames.length) { const removed = this.frames.splice(1, 1)[0]; if (removed) this.retire(removed); } else this.frames.splice(0, this.frames.length, ...kept);
      this.interval = Math.min(1280, this.interval * 2);
    }
  }
}
export function replaySnapshot(r: TimelapseRecorder): ReplayData {
  // Saved/viewer snapshots own their arrays; later recycling cannot alter a replay.
  return { scenarioName: r.world.sc.name, startDate: r.world.sc.startDate, quality: r.quality, w: r.w, h: r.h, worldW: r.world.t.w, worldH: r.world.t.h, frames: r.frames.map(f => ({ ...f, owner: f.owner.slice() })), events: r.events.slice() };
}
export function replayDate(start: string | undefined, tick: number) {
  const date = new Date(`${start ?? '2026-01-01'}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return `Day ${tick}`;
  date.setUTCDate(date.getUTCDate() + tick);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
