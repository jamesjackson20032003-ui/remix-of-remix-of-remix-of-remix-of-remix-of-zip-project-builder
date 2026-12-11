import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachSoloSimulation } from './soloWorkerClient';
import type { GameState } from './state';

type Frame = { kind: 'frame'; epoch: number; snapshot: { kind: 'snapshot'; seq: number; base: number; state: Record<string, unknown>; patches: Record<string, never> } };
class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { FakeWorker.instances.push(this); }
}

afterEach(() => { FakeWorker.instances = []; vi.unstubAllGlobals(); });

describe('warm solo worker', () => {
  it('reuses one worker and rejects frames from before a UI order', () => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('window', {});
    const g = { tick: 1, sc: { id: 'test' }, empires: [], flow: { dirty: new Set<number>() } } as unknown as GameState;
    const onUpdate = vi.fn();
    const sim = attachSoloSimulation(g, { onUpdate, onError: vi.fn() });
    const worker = FakeWorker.instances[0];
    if (!sim || !worker) throw new Error('Worker did not start');
    const frame = (epoch: number, tick: number, seq = tick): Frame => ({ kind: 'frame', epoch, snapshot: { kind: 'snapshot', seq, base: 0, state: { tick }, patches: {} } });

    worker.onmessage?.({ data: frame(0, 1) } as MessageEvent);
    sim.suspend();
    worker.onmessage?.({ data: frame(0, 90) } as MessageEvent);
    expect(g.tick).toBe(1);
    sim.restart();
    worker.onmessage?.({ data: frame(0, 91) } as MessageEvent);
    expect(g.tick).toBe(1);
    worker.onmessage?.({ data: frame(1, 2, 1) } as MessageEvent);

    expect(g.tick).toBe(2);
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(worker.postMessage.mock.calls.map(call => call[0].kind)).toEqual(['init', 'suspend', 'init']);
    sim.dispose();
  });
});
