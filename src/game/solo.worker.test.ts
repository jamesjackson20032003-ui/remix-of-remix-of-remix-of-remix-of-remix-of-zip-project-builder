import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  tick: vi.fn((g: { tick: number }) => { g.tick++; }),
  flow: vi.fn(() => 0),
}));
vi.mock('@/game/config', () => ({ CONFIG: { ticksPerSec: 10, maxFlipsPerFrame: 100, flowPaces: { Steady: 1 } } }));
vi.mock('@/game/scenarios', () => ({ scenarioById: (id: string) => (id === 'test' ? { id: 'test', name: 'Test' } : undefined) }));
vi.mock('@/game/state', () => ({ tick: mocks.tick }));
vi.mock('@/game/flow', () => ({ flowStep: mocks.flow, flowStepsPerSecond: () => 10 }));
vi.mock('@/multiplayer/snapshots', () => ({
  SnapshotWriter: class {
    next(g: { tick: number }) { return { kind: 'snapshot', seq: g.tick + 1, base: 0, state: { tick: g.tick }, patches: {} }; }
  },
}));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); vi.clearAllMocks(); });

describe('solo background simulation', () => {
  it('paces complete days and Flow in its worker, and stops cleanly when paused', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    const worker = { postMessage: vi.fn(), onmessage: undefined as ((event: MessageEvent) => void) | undefined };
    vi.stubGlobal('self', worker);
    await import('./solo.worker');
    const send = (data: unknown) => worker.onmessage?.({ data } as MessageEvent);
    const game = {
      t: { w: 1, h: 1 }, tick: 0, phase: 'play', combatMode: 'flow',
      flow: { dirty: new Set<number>() },
    };
    send({ kind: 'init', state: game, scenarioId: 'test' });
    send({ kind: 'play', playing: true, speed: 2, pace: 'Steady' });
    vi.advanceTimersByTime(1024);
    expect(mocks.tick).toHaveBeenCalledTimes(20);
    expect(mocks.flow).toHaveBeenCalled();
    const frames = worker.postMessage.mock.calls.map(call => call[0] as { snapshot?: { state?: { tick?: number } } }).filter(message => message.snapshot);
    expect(frames.at(-1)?.snapshot?.state?.tick).toBe(20);
    expect(worker.postMessage).toHaveBeenCalled();
    const calls = mocks.tick.mock.calls.length;
    send({ kind: 'play', playing: false, speed: 2, pace: 'Steady' });
    vi.advanceTimersByTime(1000);
    expect(mocks.tick).toHaveBeenCalledTimes(calls);
    send({ kind: 'suspend' });
    send({ kind: 'play', playing: true, speed: 2, pace: 'Steady' });
    vi.advanceTimersByTime(1000);
    expect(mocks.tick).toHaveBeenCalledTimes(calls);
    send({ kind: 'init', state: game, scenarioId: 'test', epoch: 2 });
    send({ kind: 'play', playing: true, speed: 1, pace: 'Steady' });
    vi.advanceTimersByTime(128);
    expect(mocks.tick).toHaveBeenCalledTimes(calls + 1);
    const last = worker.postMessage.mock.calls.map(call => call[0]).filter(message => message.kind === 'frame').at(-1);
    expect(last.epoch).toBe(2);
    vi.clearAllTimers();
  });
});
