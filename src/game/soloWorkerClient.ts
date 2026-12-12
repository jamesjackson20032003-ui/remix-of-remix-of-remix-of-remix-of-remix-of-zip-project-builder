import type { CustomMapData } from './customMap';
import type { FlowPace } from './flow';
import type { GameState } from './state';
import { SnapshotReader, type Snapshot } from '@/multiplayer/snapshots';
import type { SoloWorkerRequest } from './solo.worker';

export interface SoloSimulation {
  /** Pause/resume and pacing are mirrored without resetting accumulated wall time on unchanged frames. */
  play(playing: boolean, speed: number, pace: FlowPace): void;
  /** Immediately reject old frames and stop ticks before a synchronous UI order mutates the visible state. */
  suspend(): void;
  /** Reuse this worker with the mutated state; only frames from the new epoch may update the screen. */
  restart(): void;
  dispose(): void;
}

type Options = {
  onUpdate: (full: boolean) => void;
  onError: (text: string) => void;
};

/** Restores object identity after structured cloning a delta that did not also carry every country. */
export function restoreReferences(g: GameState) {
  for (const scar of g.demography?.devastation?.values() ?? []) {
    const attacker = g.empires[scar.attacker.id];
    if (attacker) scar.attacker = attacker;
  }
  for (const bloc of g.blocs ?? []) {
    bloc.members = new Set([...bloc.members].flatMap(member => {
      const empire = g.empires[member.id];
      return empire ? [empire] : [];
    }));
    bloc.leader = g.empires[bloc.leader.id] ?? bloc.leader;
    bloc.landTo = g.empires[bloc.landTo.id] ?? bloc.landTo;
  }
}

/**
 * Runs ordinary solo ticks and Flow combat away from the display thread. The visible GameState object
 * stays stable for all existing controls and renderers; incoming patches replace only its contents.
 */
export function attachSoloSimulation(g: GameState, options: Options): SoloSimulation | null {
  let worker: Worker;
  try { worker = new Worker(new URL('./solo.worker.ts', import.meta.url), { type: 'module' }); }
  catch { return null; }

  let alive = true, suspended = false, epoch = 0;
  let reader = new SnapshotReader();
  let lastPlay = '';
  const dispose = () => {
    if (!alive) return;
    alive = false; suspended = true;
    worker.terminate();
  };
  worker.onerror = () => { if (alive) { options.onError('Background simulation unavailable — using the normal game loop'); dispose(); } };
  worker.onmessage = (event: MessageEvent) => {
    if (!alive) return;
    const message = event.data;
    if (message.kind === 'error') { options.onError(String(message.text)); dispose(); return; }
    if (message.kind !== 'frame' || suspended || message.epoch !== epoch) return;
    const started = performance.now();
    const snapshot = message.snapshot as Snapshot;
    const state = reader.apply(snapshot);
    if (!state) { options.onError('Background simulation could not synchronize — using the normal game loop'); dispose(); return; }
    const ownerPatch = snapshot.base === 0 ? undefined : snapshot.patches['owner'];
    Object.assign(g, state);
    restoreReferences(g);
    const full = snapshot.base === 0 || Object.hasOwn(snapshot.state, 'owner');
    if (ownerPatch) for (const cell of ownerPatch.indices) g.flow.dirty.add(cell);
    options.onUpdate(full);
    if (import.meta.env.DEV) {
      const probe = (window as unknown as { __soloMessages?: { count: number; totalMs: number; maxMs: number; lastMs: number; full: number } });
      const ms = performance.now() - started;
      const stats = probe.__soloMessages ?? { count: 0, totalMs: 0, maxMs: 0, lastMs: 0, full: 0 };
      stats.count++; stats.totalMs += ms; stats.maxMs = Math.max(stats.maxMs, ms); stats.lastMs = ms; if (full) stats.full++;
      probe.__soloMessages = stats;
    }
  };

  // Terrain and the scenario are the bulk of the payload and never change during play, so only the
  // first hand-over carries them; later restarts send just the live state.
  let sentTerrain: GameState['t'] | null = null, sentScenario = '';
  const sendInit = () => {
    const { sc, stamp: _stamp, stampN: _stampN, t, ...rest } = g;
    const warm = sentTerrain === t && sentScenario === sc.id;
    const request: SoloWorkerRequest = {
      kind: 'init', epoch, state: warm ? rest : { ...rest, t }, scenarioId: sc.id,
      ...(!warm && sc.custom ? { map: sc.custom as CustomMapData } : {}),
    };
    { const rows: [string, number][] = []; const walk = (o: Record<string, unknown>, pre: string, depth: number) => { for (const [k, v] of Object.entries(o)) { const a = performance.now(); try { structuredClone(v); } catch { /* */ } const ms = performance.now() - a; rows.push([pre + k, ms]); if (ms > 8 && depth < 2 && v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) walk(v as Record<string, unknown>, pre + k + '.', depth + 1); } }; walk(rest as Record<string, unknown>, '', 0); rows.sort((x, y) => y[1] - x[1]); console.log('PROBE keys ' + g.t.w + 'x' + g.t.h + ' ' + rows.slice(0, 16).map((r) => r[0] + ':' + r[1].toFixed(0)).join(' ')); }
    const p0 = performance.now(); worker.postMessage(request); console.log('PROBE post', (performance.now() - p0).toFixed(0));
    sentTerrain = t; sentScenario = sc.id;
    return warm;
  };
  try { sendInit(); }
  catch { dispose(); return null; }

  return {
    play(playing, speed, pace) {
      if (!alive || suspended) return;
      const key = `${playing}|${speed}|${pace}`;
      if (key === lastPlay) return;
      lastPlay = key;
      worker.postMessage({ kind: 'play', playing, speed, pace } satisfies SoloWorkerRequest);
    },
    suspend() {
      if (!alive || suspended) return;
      suspended = true;
      worker.postMessage({ kind: 'suspend' } satisfies SoloWorkerRequest);
    },
    restart() {
      if (!alive || !suspended) return;
      suspended = false; epoch++; lastPlay = ''; reader = new SnapshotReader();
      try {
        // A warm hand-over is not echoed back: the worker continues from this world, so the reader starts on it too.
        if (sendInit()) { reader.seed(g, 1, true); options.onUpdate(true); }
      }
      catch { options.onError('Background simulation unavailable — using the normal game loop'); dispose(); }
    },
    dispose,
  };
}
