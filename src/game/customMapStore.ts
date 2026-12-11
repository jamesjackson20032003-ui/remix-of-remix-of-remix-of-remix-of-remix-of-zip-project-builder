// Browser storage for studio maps (IndexedDB: grids are too large for localStorage).
import type { CustomMapData } from "./customMap";

const DB = "landgrab-studio", STORE = "maps";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Storage unavailable"));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Storage failed"));
    });
  } finally { db.close(); }
}

export const saveMap = (m: CustomMapData) => run("readwrite", (s) => s.put(m)).then(() => undefined);
export const deleteMap = (id: string) => run("readwrite", (s) => s.delete(id)).then(() => undefined);
export const loadMap = (id: string) => run<CustomMapData | undefined>("readonly", (s) => s.get(id));
export async function listMaps(): Promise<CustomMapData[]> {
  if (typeof indexedDB === "undefined") return [];
  const all = await run<CustomMapData[]>("readonly", (s) => s.getAll());
  return all.sort((a, b) => b.updated - a.updated);
}
