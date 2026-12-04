// Tiny promise wrapper over IndexedDB. Everything PageMark stores lives on this device.
const NAME = 'pagemark';
const VERSION = 1;
const STORES = ['items', 'folders', 'blobs', 'annots', 'nbpages', 'kv'];
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const s of STORES) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: s === 'kv' ? 'key' : 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(store, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  get: (store, id) => run(store, 'readonly', s => s.get(id)),
  put: (store, value) => run(store, 'readwrite', s => s.put(value)),
  del: (store, id) => run(store, 'readwrite', s => s.delete(id)),
  all: store => run(store, 'readonly', s => s.getAll()),
  clear: store => run(store, 'readwrite', s => s.clear()),
  async kvGet(key, fallback) {
    const r = await db.get('kv', key);
    return r ? r.value : fallback;
  },
  kvSet: (key, value) => db.put('kv', { key, value }),
  /** Delete every nbpages record belonging to a notebook. */
  async delNotebookPages(itemId) {
    const all = await db.all('nbpages');
    await Promise.all(all.filter(p => p.itemId === itemId).map(p => db.del('nbpages', p.id)));
  },
  STORES
};

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* ignore */ }
  return false;
}

export async function storageEstimate() {
  try {
    if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate();
  } catch { /* ignore */ }
  return null;
}
