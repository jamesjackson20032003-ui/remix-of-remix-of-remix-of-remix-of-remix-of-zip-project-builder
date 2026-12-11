import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  game: { tick: 0 },
  step: vi.fn(),
  next: vi.fn(() => ({ kind: 'snapshot', seq: 1, base: 0, state: { tick: 0 }, patches: {} })),
  garrisons: vi.fn(),
}));
vi.mock('@/game/config', () => ({ CONFIG: { ticksPerSec: 10 } }));
vi.mock('./rules', () => ({ startWorld: vi.fn() }));
vi.mock('@/game/tokens', () => ({ syncGarrisons: mocks.garrisons }));
vi.mock('./snapshots', () => ({ SnapshotWriter: class { next = mocks.next; } }));
vi.mock('./sync', () => ({
  AuthoritativeHost: class {
    game = mocks.game;
    init() {}
    emitKeyframe() { return new Uint8Array([1]); }
    stats() { return {}; }
    step = mocks.step;
  },
  AuthoritativeGuest: class {},
}));

afterEach(() => { delete (mocks.game as { tokens?: unknown }).tokens; vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); vi.clearAllMocks(); });

describe('multiplayer worker pacing', () => {
  it('caps delayed beats at two days and keeps immediate orders available', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let now = 0;
    vi.stubGlobal('performance', { now: () => now });
    mocks.step.mockImplementation((ticks: number) => {
      mocks.game.tick += ticks;
      return { bytes: new Uint8Array([1]), packet: { snapshot: { kind: 'snapshot', seq: 1, base: 0, state: { tick: mocks.game.tick }, patches: {} } }, notices: [] };
    });
    const worker = { postMessage: vi.fn(), onmessage: undefined as ((event: MessageEvent) => void) | undefined };
    vi.stubGlobal('self', worker); await import('./sim.worker');
    const send = (data: unknown) => worker.onmessage?.({ data } as MessageEvent);
    send({ kind: 'init' }); send({ kind: 'play', playing: true, speed: 2 });
    for (let i = 0; i < 8; i++) { now += 2000; vi.advanceTimersByTime(16); }
    expect(mocks.step).toHaveBeenCalledTimes(8);
    expect(mocks.step.mock.calls.map(call => call[0])).toEqual(Array(8).fill(2));
    send({ kind: 'action', countryId: 0, action: { type: 'attack', cell: 1 } });
    expect(mocks.step).toHaveBeenLastCalledWith(0, [{ c: 0, a: { type: 'attack', cell: 1 } }], 2);
    send({ kind: 'play', playing: false, speed: 2 }); now += 5000;
    send({ kind: 'play', playing: true, speed: 2 }); now += 16; vi.advanceTimersByTime(16);
    expect(mocks.step).toHaveBeenCalledTimes(9);
    vi.clearAllTimers();
  });
  it('batches 2x ticks, reuses host diffs, and sends orders immediately', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    let seq = 1;
    mocks.game.tick = 0;
    mocks.step.mockImplementation((ticks: number) => {
      mocks.game.tick += ticks;
      const snapshot = { kind: 'snapshot', seq: ++seq, base: seq - 1, state: { tick: mocks.game.tick }, patches: {} };
      return { bytes: new Uint8Array([seq]), packet: { snapshot }, notices: [] };
    });
    const worker = { postMessage: vi.fn(), onmessage: undefined as ((event: MessageEvent) => void) | undefined };
    vi.stubGlobal('self', worker);
    await import('./sim.worker');
    const send = (data: unknown) => worker.onmessage?.({ data } as MessageEvent);
    send({ kind: 'init' });
    send({ kind: 'play', playing: true, speed: 2 });
    vi.advanceTimersByTime(1000);
    expect(mocks.step).toHaveBeenCalledTimes(15);
    expect(mocks.game.tick).toBe(19);
    expect(mocks.next).toHaveBeenCalledTimes(1);

    const calls = mocks.step.mock.calls.length;
    send({ kind: 'action', countryId: 0, action: { type: 'attack', cell: 1 } });
    expect(mocks.step).toHaveBeenCalledTimes(calls + 1);
    expect(mocks.step).toHaveBeenLastCalledWith(0, [{ c: 0, a: { type: 'attack', cell: 1 } }], 2);

    send({ kind: 'refresh' });
    vi.advanceTimersByTime(200);
    const frames = worker.postMessage.mock.calls.map(call => call[0]).filter(message => message.kind === 'frame');
    expect(frames.length).toBeGreaterThan(3);
    for (let i = 1; i < frames.length; i++) {
      const frame = frames[i], previous = frames[i - 1];
      if (!frame || !previous) throw new Error('Missing screen frame');
      expect(frame.snapshot.seq).toBe(previous.snapshot.seq + 1);
      expect(frame.snapshot.base).toBe(frame.snapshot.base === 0 ? 0 : previous.snapshot.seq);
    }
    expect(mocks.next).toHaveBeenCalledTimes(2);
    vi.clearAllTimers();
  });
  it('rebuilds border display units in the worker and sends them with screen frames', async () => {
    const tokens = { garrisons: [{ empire: 0, enemy: 1, cell: 4, strength: 50 }], guards: [], nextId: 1 };
    Object.assign(mocks.game, { tokens });
    const worker = { postMessage: vi.fn(), onmessage: undefined as ((event: MessageEvent) => void) | undefined };
    vi.stubGlobal('self', worker);
    await import('./sim.worker');
    worker.onmessage?.({ data: { kind: 'init' } } as MessageEvent);
    expect(mocks.garrisons).toHaveBeenCalledWith(mocks.game, tokens);
    const frame = worker.postMessage.mock.calls.map(call => call[0]).find(message => message.kind === 'frame');
    expect(frame.snapshot.screenTokens).toEqual({ garrisons: tokens.garrisons, guards: tokens.guards });
    vi.clearAllTimers();
  });
});