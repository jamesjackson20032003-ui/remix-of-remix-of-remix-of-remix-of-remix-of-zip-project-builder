// Saved games in IndexedDB: small list records apart from the packed worlds, so menus never read worlds.
// Usable from the page and from the save worker.
import type { CustomMapData } from './customMap';

export const MAX_SAVES = 15; // manual saves; saving refuses when full so the player chooses what to delete
export const MAX_RECENT = 8; // rolling auto-saves, one per playthrough
export const AUTOSAVE_MS = 30_000;

export interface SaveMeta {
  id: string;
  kind: 'manual' | 'auto';
  playId: string; // one playthrough; its auto-save always overwrites the same slot
  name: string;
  scenarioId: string;
  country: string;
  tick: number;
  startDate?: string;
  savedAt: number;
}
export interface SaveData { id: string; bytes: Uint8Array; map?: CustomMapData }

export const autoSaveId = (playId: string) => `auto:${playId}`;
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Ids to remove so the incoming save fits; throws 'full' when a new manual save has no room. */
export function evictions(existing: SaveMeta[], incoming: SaveMeta): string[] {
  const others = existing.filter((m) => m.kind === incoming.kind && m.id !== incoming.id);
  if (incoming.kind === 'manual') {
    if (others.length >= MAX_SAVES) throw new Error('full');
    return [];
  }
  return others.sort((a, b) => b.savedAt - a.savedAt).slice(MAX_RECENT - 1).map((m) => m.id);
}

/** In-game date label: one day per tick from the scenario's start date. */
export function saveDate(meta: Pick<SaveMeta, 'tick' | 'startDate'>): string {
  if (!meta.startDate) return `Day ${meta.tick}`;
  const d = new Date(`${meta.startDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return `Day ${meta.tick}`;
  d.setUTCDate(d.getUTCDate() + meta.tick);
  return `${d.getUTCDate()} ${d.toLocaleString('en', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
}

const DB = 'landgrab-saves', META = 'meta', DATA = 'data';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(META, { keyPath: 'id' }); req.result.createObjectStore(DATA, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('Save failed'));
});
const ask = <T,>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

export async function listSaves(): Promise<SaveMeta[]> {
  const db = await open();
  try { return (await ask(db.transaction(META).objectStore(META).getAll() as IDBRequest<SaveMeta[]>)).sort((a, b) => b.savedAt - a.savedAt); }
  finally { db.close(); }
}
/** One transaction: the limit check, the evictions and both records land together or not at all. */
export async function writeSave(meta: SaveMeta, data: SaveData): Promise<void> {
  const db = await open();
  try {
    const tx = db.transaction([META, DATA], 'readwrite'), finished = done(tx);
    finished.catch(() => undefined);
    const metas = tx.objectStore(META), worlds = tx.objectStore(DATA);
    let drop: string[];
    try { drop = evictions(await ask(metas.getAll() as IDBRequest<SaveMeta[]>), meta); }
    catch (error) { tx.abort(); throw error; }
    for (const id of drop) { metas.delete(id); worlds.delete(id); }
    metas.put(meta); worlds.put(data);
    await finished;
  } finally { db.close(); }
}
export async function readSave(id: string): Promise<{ meta: SaveMeta; data: SaveData } | null> {
  const db = await open();
  try {
    const tx = db.transaction([META, DATA]);
    const [meta, data] = await Promise.all([ask(tx.objectStore(META).get(id) as IDBRequest<SaveMeta | undefined>), ask(tx.objectStore(DATA).get(id) as IDBRequest<SaveData | undefined>)]);
    return meta && data ? { meta, data } : null;
  } finally { db.close(); }
}
export async function deleteSave(id: string): Promise<void> {
  const db = await open();
  try {
    const tx = db.transaction([META, DATA], 'readwrite'), finished = done(tx);
    tx.objectStore(META).delete(id); tx.objectStore(DATA).delete(id);
    await finished;
  } finally { db.close(); }
}
