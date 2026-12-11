import { afterEach, describe, expect, it, vi } from "vitest";
import { attachSimWorker, type WorkerRequest, type WorkerResponse } from "./simWorkerClient";
import type { GameState } from "./state";

class ScanWorker {
  static current: ScanWorker | null = null;
  messages: WorkerRequest[] = [];
  listeners = new Map<string, (event: MessageEvent<WorkerResponse>) => void>();
  constructor() { ScanWorker.current = this; }
  postMessage(message: WorkerRequest) { this.messages.push(message); }
  addEventListener(type: string, listener: (event: MessageEvent<WorkerResponse>) => void) { this.listeners.set(type, listener); }
  terminate() {}
  finish(message: WorkerResponse) { this.listeners.get("message")?.({ data: message } as MessageEvent<WorkerResponse>); }
}

afterEach(() => { vi.unstubAllGlobals(); ScanWorker.current = null; });

describe("scan worker ownership recycling", () => {
  it("reuses returned label grids without transferring or mutating the live world", () => {
    vi.stubGlobal("Worker", ScanWorker);
    const game = { owner: new Int16Array([0, 1, 1, 0]), empires: [{ name: "A" }, { name: "B" }], t: { w: 2, h: 2, river: new Uint8Array(4), ford: new Uint8Array(4) } } as unknown as GameState;
    const labels = vi.fn(), client = attachSimWorker(game, labels), worker = ScanWorker.current;
    if (!client || !worker) throw new Error("Worker missing");
    client.requestLabels();
    const first = worker.messages.at(-1);
    if (first?.type !== "labels") throw new Error("Label request missing");
    expect(first.owner).not.toBe(game.owner);
    expect([...first.owner]).toEqual([0, 1, 1, 0]);
    client.invalidate();
    worker.finish({ type: "labels", job: first.job, labels: [], owner: first.owner });
    expect(labels).not.toHaveBeenCalled();
    game.owner[1] = 0;
    client.requestLabels();
    const second = worker.messages.at(-1);
    if (second?.type !== "labels") throw new Error("Second label request missing");
    expect(second.owner).toBe(first.owner);
    expect([...second.owner]).toEqual([0, 0, 1, 0]);
    second.owner[0] = 9;
    expect(game.owner[0]).toBe(0);
    worker.finish({ type: "labels", job: second.job, labels: [], owner: second.owner });
    expect(labels).toHaveBeenCalledOnce();
    client.dispose();
  });

  it("keeps in-flight grids exclusive and copies the newest world for queued work", () => {
    vi.stubGlobal("Worker", ScanWorker);
    const game = { owner: new Int16Array([0, 1]), empires: [{ name: "A" }], t: { w: 2, h: 1, river: new Uint8Array(2), ford: new Uint8Array(2) } } as unknown as GameState;
    const client = attachSimWorker(game, () => {}), worker = ScanWorker.current;
    if (!client || !worker) throw new Error("Worker missing");
    client.requestLabels();
    const first = worker.messages.at(-1);
    if (first?.type !== "labels") throw new Error("Request missing");
    game.owner[1] = 3;
    client.requestLabels();
    expect(worker.messages).toHaveLength(2);
    expect(first.owner[1]).toBe(1);
    worker.finish({ type: "labels", job: first.job, labels: [], owner: first.owner });
    const second = worker.messages.at(-1);
    if (second?.type !== "labels") throw new Error("Queued request missing");
    expect(second.owner[1]).toBe(3);
    expect(second.owner).not.toBe(game.owner);
    client.dispose();
  });
});