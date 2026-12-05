// Single-device authoritative store. IndexedDB is the durable source; the
// in-memory document is only a synchronous working copy for existing pure
// transaction modules.
export const LOCAL_DB_NAME = "crystal-shop-pos-local";
export const LOCAL_DB_VERSION = 1;
export const LOCAL_STATE_KEY = "document";

export const emptyLocalState = () => ({
  app: "crystal-shop-pos-local", version: 1, items: [], sales: [], inventory: [],
  movements: [], returns: [], costPools: [], expenses: [], registerSessions: [],
  cashMovements: [], expenseCategories: [], suppliers: [], purchaseInvoices: [],
  supplierPayments: [], operations: {},
});

let documentState = emptyLocalState();
let ready = false;
let dbPromise = null;
let persistPromise = Promise.resolve();

const clone = (value) => {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
};

function supported() { return typeof window !== "undefined" && !!window.indexedDB; }

function openDb() {
  if (!supported()) return Promise.reject(new Error("IndexedDB is unavailable."));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("state")) request.result.createObjectStore("state");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Local database could not be opened."));
  });
  return dbPromise;
}

function persist(value) {
  if (!supported()) return Promise.resolve(false);
  persistPromise = persistPromise.then(() => openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("state", "readwrite");
    tx.objectStore("state").put(clone(value), LOCAL_STATE_KEY);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error("Local database write failed."));
    tx.onabort = () => reject(tx.error || new Error("Local database write was aborted."));
  })));
  return persistPromise;
}

export function isLocalDatabaseReady() { return ready; }
export function getLocalState() { return clone(documentState); }
export function getLocalPersistence() { return persistPromise; }

export async function hydrateLocalDatabase() {
  if (!supported()) return { ok: false, reason: "IndexedDB is unavailable." };
  try {
    const db = await openDb();
    const stored = await new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readonly");
      const request = tx.objectStore("state").get(LOCAL_STATE_KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (stored && stored.app === "crystal-shop-pos-local" && stored.version === 1) documentState = { ...emptyLocalState(), ...clone(stored) };
    else {
      // One-time migration from the legacy local document only. No seed data
      // is created in local-only mode.
      try {
        const legacy = window.localStorage?.getItem("crystal_demo_workspace_v1");
        if (legacy) {
          const parsed = JSON.parse(legacy);
          if (parsed?.app === "crystal-shop-pos-demo" && parsed.version === 1) documentState = { ...emptyLocalState(), ...parsed, app: "crystal-shop-pos-local" };
        }
      } catch { /* preserve an empty local database if legacy data is unreadable */ }
      await persist(documentState);
    }
    ready = true;
    window.dispatchEvent(new CustomEvent("crystal-local-ready"));
    return { ok: true };
  } catch (error) { return { ok: false, reason: error.message || "Local database could not be opened." }; }
}

export function replaceLocalState(next) {
  const candidate = { ...emptyLocalState(), ...clone(next), app: "crystal-shop-pos-local", version: 1 };
  documentState = candidate;
  return { ok: true, persisted: persist(candidate), state: getLocalState() };
}

export function localTransaction(mutator) {
  const current = getLocalState();
  const next = mutator(current);
  if (!next || typeof next !== "object") throw new Error("Local transaction rejected.");
  return replaceLocalState(next);
}

export async function exportLocalState() {
  await getLocalPersistence();
  return getLocalState();
}
