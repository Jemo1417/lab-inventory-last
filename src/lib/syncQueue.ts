export interface SyncQueueItem {
  id?: number;
  type: "ADJUST_QUANTITY" | "ADD_REAGENT" | string;
  payload: any;
  timestamp: string;
}

const DB_NAME = "technolab_pwa_db";
const STORE_NAME = "sync_queue";
const DB_VERSION = 1;

export function openSyncQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not supported"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id", autoIncrement: true });
      }
    };
  });
}

export async function queueOfflineAdjustment(item: { type: string; payload: any }): Promise<number> {
  const db = await openSyncQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.add({
      ...item,
      timestamp: new Date().toISOString(),
    });
    request.onsuccess = () => resolve(request.result as number);
    request.onerror = () => reject(request.error);
  });
}

export async function getQueuedAdjustments(): Promise<SyncQueueItem[]> {
  try {
    const db = await openSyncQueueDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const keys = keysReq.result;
          const items = (request.result || []).map((val: any, idx: number) => ({
            ...val,
            id: keys[idx],
          }));
          resolve(items);
        };
        keysReq.onerror = () => resolve(request.result || []);
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    return [];
  }
}

export async function clearQueueItems(ids: number[]): Promise<void> {
  if (!ids.length) return;
  try {
    const db = await openSyncQueueDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      let completed = 0;
      for (const id of ids) {
        const req = store.delete(id);
        req.onsuccess = () => {
          completed++;
          if (completed === ids.length) resolve();
        };
        req.onerror = () => reject(req.error);
      }
    });
  } catch {}
}
