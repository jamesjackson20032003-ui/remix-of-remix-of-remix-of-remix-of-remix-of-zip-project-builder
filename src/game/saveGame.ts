// Saving and resuming whole solo worlds. The world is the same packed form multiplayer keyframes use;
// the scenario is re-resolved by id (or from the stored studio map) when a save is opened.
import { decode, encode } from '@/multiplayer/codec';
import { customScenario, type CustomMapData } from './customMap';
import { scenarioById, type Scenario } from './scenarios';
import { restoreReferences } from './soloWorkerClient';
import { autoSaveId, newId, readSave, writeSave, type SaveMeta } from './saveStore';
import type { GameState } from './state';
import type { SaveReply, SaveRequest } from './save.worker';

let worker: Worker | null | undefined, seq = 0;
const waiting = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();
function saver(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./save.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<SaveReply>) => {
      const w = waiting.get(event.data.seq);
      waiting.delete(event.data.seq);
      if (event.data.error) w?.reject(new Error(event.data.error)); else w?.resolve();
    };
    worker.onerror = () => { worker = null; for (const w of waiting.values()) w.reject(new Error('Save failed')); waiting.clear(); };
  } catch { worker = null; }
  return worker;
}

export function describeSave(g: GameState, kind: SaveMeta['kind'], playId: string): SaveMeta {
  const country = g.spectator ? 'Spectating' : g.empires[0]?.name ?? 'Unknown';
  return {
    id: kind === 'auto' ? autoSaveId(playId) : `m:${newId()}`, kind, playId,
    name: g.sc.custom ? g.sc.name || 'Custom map' : g.sc.name, scenarioId: g.sc.id, country, tick: g.tick,
    ...(g.sc.startDate ? { startDate: g.sc.startDate } : {}), savedAt: Date.now(),
  };
}

/** Stores the world as it is right now. Rejects with 'full' when all manual slots are taken. */
export function saveGame(g: GameState, kind: SaveMeta['kind'], playId: string): Promise<SaveMeta> {
  const meta = describeSave(g, kind, playId);
  const { sc, stamp: _stamp, stampN: _stampN, ...state } = g;
  const map = sc.custom as CustomMapData | undefined;
  const w = saver();
  if (!w) return writeSave(meta, { id: meta.id, bytes: encode(state), ...(map ? { map } : {}) }).then(() => meta);
  return new Promise<void>((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    try { w.postMessage({ seq: id, meta, state, ...(map ? { map } : {}) } satisfies SaveRequest); }
    catch (error) { waiting.delete(id); reject(error instanceof Error ? error : new Error('Save failed')); }
  }).then(() => meta);
}

export interface ResumedGame { meta: SaveMeta; game: GameState; scenario: Scenario }

/** Rebuilds a playable world from a stored save, or null when it (or its map) no longer exists. */
export async function loadGame(id: string): Promise<ResumedGame | null> {
  const saved = await readSave(id);
  if (!saved) return null;
  const scenario = saved.data.map ? customScenario(saved.data.map) : scenarioById(saved.meta.scenarioId);
  if (!scenario) return null;
  const state = decode<Omit<GameState, 'sc' | 'stamp' | 'stampN'>>(saved.data.bytes);
  const game = { ...state, sc: scenario, stamp: new Int32Array(state.t.w * state.t.h), stampN: 0 } as GameState;
  restoreReferences(game);
  return { meta: saved.meta, game, scenario };
}
