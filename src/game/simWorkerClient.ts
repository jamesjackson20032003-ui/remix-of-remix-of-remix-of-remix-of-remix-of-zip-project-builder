// Main-thread side of simWorker.ts. Copies of the ownership grid are transferred to the
// worker (no shared memory needed); results come back a few frames later. When workers are
// unavailable (old browsers, the single-file HTML export) callers fall back to synchronous scans.
import { applyCitySupply, supplyInputs, supplyOffload } from "./capitalBattles";
import type { LabelTarget } from "./gridAnalysis";
import type { GameState } from "./state";

export type WorkerRequest =
  | { type: "terrain"; w: number; h: number; river: Uint8Array; ford: Uint8Array }
  | { type: "labels"; job: number; owner: Int16Array; names: string[] }
  | { type: "supply"; job: number; owner: Int16Array; townCells: Int32Array; townOwners: Int32Array; capitals: Int32Array };

export type WorkerResponse =
  | { type: "labels"; job: number; labels: LabelTarget[]; owner: Int16Array }
  | { type: "supply"; job: number; owner: Int16Array; supplied: Uint8Array; cityEncircled: Uint8Array };

export interface SimWorker {
  /** Ask for fresh label geometry; false means no worker (compute synchronously instead). */
  requestLabels(input?: { owner: Int16Array; names: string[] } | null): boolean;
  /** Drop results computed before an ID-changing edit (country switch, rename). */
  invalidate(): void;
  dispose(): void;
}

export function attachSimWorker(g: GameState, onLabels: (labels: LabelTarget[]) => void): SimWorker | null {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./simWorker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
  let alive = true, epoch = 0;
  let labelJob = 0, labelBusy = false, labelQueued = false;
  let supplyJob = 0, supplyBusy = false;
  const jobEpoch = new Map<number, number>();
  let nextJob = 1;
  // One returned ownership grid per job type; never reuse live or still-transferred memory.
  let labelOwner: Int16Array | null = null, supplyOwner: Int16Array | null = null;
  const copyOwner = (source: Int16Array, spare: Int16Array | null) => {
    const copy = spare?.length === source.length ? spare : new Int16Array(source.length);
    copy.set(source);
    return copy;
  };

  let labelInput: { owner: Int16Array; names: string[] } | null = null;
  const sendLabels = () => {
    labelBusy = true; labelQueued = false;
    labelJob = nextJob++;
    jobEpoch.set(labelJob, epoch);
    const inp = labelInput; labelInput = null;
    const owner = inp ? inp.owner : copyOwner(g.owner, labelOwner);
    labelOwner = null;
    worker.postMessage({ type: "labels", job: labelJob, owner, names: inp ? inp.names : g.empires.map((e) => e.name) } satisfies WorkerRequest, [owner.buffer]);
  };
  const offload = (s: GameState) => {
    if (!alive) return false;
    if (supplyBusy) return true; // previous scan still running: keep its result coming
    supplyBusy = true;
    supplyJob = nextJob++;
    jobEpoch.set(supplyJob, epoch);
    const owner = copyOwner(s.owner, supplyOwner);
    supplyOwner = null;
    const inputs = supplyInputs(s);
    worker.postMessage({ type: "supply", job: supplyJob, owner, ...inputs } satisfies WorkerRequest,
      [owner.buffer, inputs.townCells.buffer, inputs.townOwners.buffer, inputs.capitals.buffer]);
    return true;
  };
  const fail = () => {
    if (!alive) return;
    alive = false;
    supplyOffload.delete(g);
    worker.terminate();
  };

  worker.addEventListener("error", fail);
  worker.addEventListener("message", (e: MessageEvent<WorkerResponse>) => {
    const m = e.data;
    const fresh = jobEpoch.get(m.job) === epoch;
    jobEpoch.delete(m.job);
    if (m.type === "labels") {
      labelBusy = false;
      labelOwner = m.owner;
      if (fresh && m.job === labelJob) onLabels(m.labels);
      if (labelQueued && alive) sendLabels();
    } else {
      supplyBusy = false;
      if (fresh && m.job === supplyJob) applyCitySupply(g, m, m.owner);
      supplyOwner = m.owner;
    }
  });
  worker.postMessage({ type: "terrain", w: g.t.w, h: g.t.h, river: g.t.river.slice(), ford: g.t.ford.slice() } satisfies WorkerRequest);
  supplyOffload.set(g, offload);

  return {
    requestLabels(input) {
      if (!alive) return false;
      labelInput = input ?? null;
      if (labelBusy) labelQueued = true;
      else sendLabels();
      return true;
    },
    invalidate() { epoch++; },
    dispose() { fail(); },
  };
}
