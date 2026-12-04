export const AFC_IDB_NAME = 'afc_training_db_v3';
export const AFC_IDB_VERSION = 1;

export const AFC_IDB_STORES = [
  { name: 'app_meta', keyPath: 'key' },
  { name: 'clubs', keyPath: 'id' },
  { name: 'seasons', keyPath: 'id' },
  { name: 'teams', keyPath: 'id' },
  { name: 'players', keyPath: 'id' },
  { name: 'team_rosters', keyPath: 'id' },
  { name: 'player_evaluations', keyPath: 'id' },
  { name: 'sessions', keyPath: 'id' },
  { name: 'attendance', keyPath: 'id' },
  { name: 'lineups', keyPath: 'id' },
  { name: 'drill_library', keyPath: 'id' },
  { name: 'sync_queue', keyPath: 'id' }
] as const;

let afcDbPromise: Promise<IDBDatabase | null> | null = null;

export function openAfcDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (afcDbPromise) return afcDbPromise;
  afcDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(AFC_IDB_NAME, AFC_IDB_VERSION);
      req.onupgradeneeded = (e) => {
        const idb = (e.target as IDBOpenDBRequest).result;
        AFC_IDB_STORES.forEach(st => {
          if (!idb.objectStoreNames.contains(st.name)) {
            idb.createObjectStore(st.name, { keyPath: st.keyPath });
          }
        });
      };
      req.onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return afcDbPromise;
}

export async function idbGet<T = any>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const idb = await openAfcDatabase();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGetAll<T = any>(storeName: string): Promise<T[]> {
  const idb = await openAfcDatabase();
  if (!idb) return [];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbPutBatch(storeName: string, records: unknown[], clearFirst?: boolean): Promise<boolean> {
  const idb = await openAfcDatabase();
  if (!idb) return false;
  const items = Array.isArray(records) ? records : [];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readwrite');
      const st = tx.objectStore(storeName);
      if (clearFirst) st.clear();
      items.forEach(rec => { if (rec) st.put(rec); });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(storeName: string, key: IDBValidKey): Promise<boolean> {
  const idb = await openAfcDatabase();
  if (!idb) return false;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function getCurrentSeasonId(): string {
  const now = new Date();
  const yr = now.getFullYear();
  return now.getMonth() >= 7 ? (yr + '-' + (yr + 1)) : ((yr - 1) + '-' + yr);
}
