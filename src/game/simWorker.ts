// Background worker for full-grid scans (city supply regions, country label geometry).
// It only reads copies of the ownership grid, so the game rules stay on the main thread
// and frames never wait for these multi-hundred-millisecond passes on 4x maps.
import { labelsFromGrid, supplyFromGrid } from "./gridAnalysis";
import type { WorkerRequest, WorkerResponse } from "./simWorkerClient";

const ctx = self as unknown as Worker;
let terrain: { w: number; h: number; river: Uint8Array; ford: Uint8Array } | null = null;

ctx.addEventListener("message", (e: MessageEvent<WorkerRequest>) => {
  const m = e.data;
  if (m.type === "terrain") { terrain = { w: m.w, h: m.h, river: m.river, ford: m.ford }; return; }
  if (!terrain || m.owner.length !== terrain.w * terrain.h) return;
  const { w, h } = terrain;
  if (m.type === "labels") {
    const labels = labelsFromGrid(m.owner, w, h, m.names);
    ctx.postMessage({ type: "labels", job: m.job, labels, owner: m.owner } satisfies WorkerResponse, [m.owner.buffer]);
  } else {
    const r = supplyFromGrid(m.owner, w, h, terrain.river, terrain.ford, m.townCells, m.townOwners, m.capitals);
    // Hand the grid back: the main thread compares it with the live grid when applying.
    ctx.postMessage({ type: "supply", job: m.job, owner: m.owner, supplied: r.supplied, cityEncircled: r.cityEncircled } satisfies WorkerResponse,
      [m.owner.buffer, r.supplied.buffer, r.cityEncircled.buffer]);
  }
});
