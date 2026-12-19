/** Keeps one unsent recording in IndexedDB so a failed upload can be retried. It never leaves this device. */
const DB_NAME = "pp-voice";
const STORE = "pending";
const KEY = "audio";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no indexeddb"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function savePendingAudio(blob: Blob): Promise<void> {
  await withStore("readwrite", (s) => s.put(blob, KEY));
}

export async function loadPendingAudio(): Promise<Blob | null> {
  const v = await withStore<unknown>("readonly", (s) => s.get(KEY));
  return v instanceof Blob ? v : null;
}

export async function clearPendingAudio(): Promise<void> {
  await withStore("readwrite", (s) => s.delete(KEY));
}
