import { describe, expect, it } from 'vitest';
import { TimelapseRecorder, replayDate, replaySnapshot, TIMELAPSE_BYTES } from './timelapse';
import { createGame, spectate, capture } from './state';
import { EUROPE_1939 } from './scenarios';
import { LAND, type Terrain } from './terrain';
import { switchCountry } from './switchCountry';
import { emitEvent } from './events';
function fixture(w = 24, h = 12) {
  const n = w * h;
  const terrain: Terrain = { w, h, initialOwner: Int16Array.from({ length: n }, (_, c) => c % w < w / 2 ? 0 : 1), terrain: new Uint8Array(n).fill(LAND), waterDist: new Uint16Array(n), landDist: new Uint16Array(n), river: new Uint8Array(n), ford: new Uint8Array(n), riverWide: new Uint8Array(n), continent: new Int32Array(n), continents: [{ id: 0, size: n }], shore: new Uint8Array(n), landCount: n };
  const s = createGame(terrain, { ...EUROPE_1939, empires: EUROPE_1939.empires.slice(0, 2), alliances: [], initialWars: [] });
  spectate(s); return s;
}
describe('session timelapse', () => {
  it('samples large wartime replays every forty days while retaining the latest forced frame', () => {
    const s = fixture(640, 480), r = new TimelapseRecorder(s, 'fullhd');
    s.wars.set(1, 0); r.capture();
    s.tick = 10; r.capture(); s.tick = 39; r.capture();
    expect(r.frames.map(f => f.tick)).toEqual([0]);
    s.tick = 40; r.capture();
    expect(r.frames.map(f => f.tick)).toEqual([0, 40]);
    s.tick = 45; r.capture(true);
    expect(r.frames.at(-1)?.tick).toBe(45);
  });
  it('reuses retired territory arrays without changing an opened replay', () => {
    const s = fixture(), r = new TimelapseRecorder(s); r.capture();
    const buffer = r.frames[0]?.owner; if (!buffer) throw new Error('missing replay frame');
    const saved = replaySnapshot(r), before = saved.frames[0]?.owner.slice();
    capture(s, 13, 0); r.capture(true);
    expect(r.frames[0]?.owner).toBe(buffer);
    expect(saved.frames[0]?.owner).toEqual(before);
    expect(saved.frames[0]?.owner[13]).toBe(1);
    expect(r.bytes).toBe(r.frames.reduce((sum, f) => sum + f.owner.byteLength + f.countries.length * 160 + f.units.length * 32, r.events.length * 512));
  });
  it('records every ten days without mutating live ownership', () => {
    const s = fixture(), r = new TimelapseRecorder(s); r.capture(); s.tick = 9; r.capture(); expect(r.frames).toHaveLength(1);
    s.tick = 10; capture(s, 13, 0); r.capture();
    expect(r.frames.map(f => f.tick)).toEqual([0, 10]); expect(r.frames[0]?.owner[13]).toBe(1); expect(r.frames[1]?.owner[13]).toBe(0); expect(s.owner[13]).toBe(0);
  });
  it('records wars immediately without allocating extra territory frames', () => {
    const s = fixture(), r = new TimelapseRecorder(s); r.capture(); s.tick = 3; emitEvent(s, 'war', 'War declared', 'A attacks B', [0, 1]); r.capture(); r.capture();
    expect(r.frames.map(f => f.tick)).toEqual([0]); expect(r.events).toHaveLength(1);
    for (let tick = 4; tick <= 30; tick++) { s.tick = tick; emitEvent(s, 'war', 'War', 'Another war', [0, 1]); r.capture(); }
    expect(r.frames.map(f => f.tick)).toEqual([0, 10, 20, 30]);
    expect(r.events).toHaveLength(28);
  });
  it('refreshes the latest same-day territory when the viewer opens', () => {
    const s = fixture(), r = new TimelapseRecorder(s); r.capture(); capture(s, 13, 0); r.capture(true);
    expect(r.frames).toHaveLength(1); expect(r.frames[0]?.owner[13]).toBe(0);
  });
  it('keeps country identity when switching the player', () => {
    const s = fixture(), r = new TimelapseRecorder(s); s.spectator = false; r.capture(); switchCountry(s, 1); s.tick = 10; r.capture();
    expect(r.frames[1]?.owner).toEqual(r.frames[0]?.owner); expect(r.frames[1]?.countries[0]?.name).toBe(r.frames[0]?.countries[0]?.name);
  });
  it('bounds long histories to two MB and 200 frames while preserving the opening and latest day', () => {
    const s = fixture(256, 192), r = new TimelapseRecorder(s);
    for (let tick = 0; tick < 4000; tick += 10) { s.tick = tick; r.capture(true); }
    expect(r.bytes).toBeLessThanOrEqual(TIMELAPSE_BYTES); expect(r.frames.length).toBeLessThanOrEqual(200);
    expect(r.frames[0]?.tick).toBe(0); expect(r.frames.at(-1)?.tick).toBe(3990); expect(r.w).toBe(128); expect(r.h).toBe(96);
  });
  it('derives the recorded date at one day per tick', () => { expect(replayDate('1939-09-01', 10)).toBe('11 Sept 1939'); });
});
