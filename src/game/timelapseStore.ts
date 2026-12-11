import type { ReplayData } from './timelapse';

export const MAX_SAVED_TIMELAPSES = 5;
export interface SavedTimelapse { id: string; savedAt: number; data: ReplayData }
const DB = 'landgrab-timelapses', STORE = 'replays';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close()) as Promise<T>;
}
export async function listTimelapses(): Promise<SavedTimelapse[]> {
  const all = await run<SavedTimelapse[]>('readonly', s => s.getAll() as IDBRequest<SavedTimelapse[]>);
  return all.sort((a, b) => b.savedAt - a.savedAt);
}
/** Saves a replay; refuses once five are stored so the player chooses what to delete. */
export async function saveTimelapse(data: ReplayData): Promise<SavedTimelapse> {
  if ((await listTimelapses()).length >= MAX_SAVED_TIMELAPSES) throw new Error('full');
  const rec: SavedTimelapse = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, savedAt: Date.now(), data };
  await run('readwrite', s => s.put(rec));
  return rec;
}
export async function deleteTimelapse(id: string) { await run('readwrite', s => s.delete(id)); }
