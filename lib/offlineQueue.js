const DB_NAME = "crystal-shop-pos-offline";
const DB_VERSION = 1;
const OPERATION_STORE = "operations";
const SNAPSHOT_STORE = "snapshots";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUEUEABLE_OPERATIONS = new Set([
  "opening-stock", "receive-stock", "open-pack", "adjust-inventory", "checkout", "return",
  "create-supplier", "update-supplier", "archive-supplier", "create-purchase-draft",
  "update-purchase-draft", "finalize-purchase", "supplier-payment", "create-expense-category",
  "archive-expense-category", "record-expense", "open-register", "cash-adjustment", "close-register",
]);

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

export function operationFingerprint(operation, request) {
  return JSON.stringify(stable({ operation, request }));
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed."));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction was aborted."));
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed."));
  });
}

export function createIndexedDbOfflineStore({ indexedDBImpl = globalThis.indexedDB, name = DB_NAME } = {}) {
  let databasePromise;
  function database() {
    if (!indexedDBImpl) return Promise.reject(new Error("Offline storage is unavailable in this browser."));
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDBImpl.open(name, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(OPERATION_STORE)) db.createObjectStore(OPERATION_STORE, { keyPath: "id" });
          if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) db.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Offline database could not be opened."));
        request.onblocked = () => reject(new Error("Offline database upgrade is blocked by another tab."));
      });
    }
    return databasePromise;
  }
  async function withStore(storeName, mode, work) {
    const db = await database();
    const transaction = db.transaction(storeName, mode);
    const done = transactionDone(transaction);
    const result = await work(transaction.objectStore(storeName));
    await done;
    return result;
  }
  return {
    getOperation: (id) => withStore(OPERATION_STORE, "readonly", (store) => requestResult(store.get(id))),
    addOperation: (record) => withStore(OPERATION_STORE, "readwrite", (store) => requestResult(store.add(record))),
    putOperation: (record) => withStore(OPERATION_STORE, "readwrite", (store) => requestResult(store.put(record))),
    listOperations: () => withStore(OPERATION_STORE, "readonly", (store) => requestResult(store.getAll())),
    getSnapshot: (key) => withStore(SNAPSHOT_STORE, "readonly", (store) => requestResult(store.get(key))),
    putSnapshot: (record) => withStore(SNAPSHOT_STORE, "readwrite", (store) => requestResult(store.put(record))),
  };
}

export function createOperationQueue({ store, now = () => new Date().toISOString() }) {
  if (!store) throw new Error("An offline store is required.");
  async function enqueue(operation, request) {
    if (!QUEUEABLE_OPERATIONS.has(operation) || !request || typeof request !== "object" || Array.isArray(request)
        || !UUID.test(request.operation_id || "")) return { ok: false, reason: "A valid operation and operation ID are required." };
    const fingerprint = operationFingerprint(operation, request);
    const existing = await store.getOperation(request.operation_id);
    if (existing) {
      if (existing.fingerprint !== fingerprint) return { ok: false, conflict: true, reason: "This operation ID already belongs to a different request." };
      return { ok: true, duplicate: true, record: existing };
    }
    const at = now();
    const record = {
      id: request.operation_id, operation, request, fingerprint,
      state: "pending", attempts: 0, createdAt: at, updatedAt: at,
      lastError: "", result: null,
    };
    if (store.addOperation) {
      try { await store.addOperation(record); }
      catch (error) {
        if (error?.name !== "ConstraintError") throw error;
        const raced = await store.getOperation(request.operation_id);
        if (raced?.fingerprint === fingerprint) return { ok: true, duplicate: true, record: raced };
        return { ok: false, conflict: true, reason: "This operation ID already belongs to a different request." };
      }
    } else await store.putOperation(record);
    return { ok: true, duplicate: false, record };
  }
  async function update(id, changes) {
    const current = await store.getOperation(id);
    if (!current) return null;
    const next = { ...current, ...changes, updatedAt: now() };
    await store.putOperation(next);
    return next;
  }
  async function list(states) {
    const records = await store.listOperations();
    const accepted = states ? new Set(states) : null;
    return records.filter((row) => !accepted || accepted.has(row.state)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  return {
    enqueue,
    list,
    get: (id) => store.getOperation(id),
    markPending: (id, reason = "") => update(id, { state: "pending", lastError: reason }),
    markFailed: (id, reason) => update(id, { state: "failed", lastError: reason || "Synchronization needs attention." }),
    markSynced: (id, result) => update(id, { state: "synced", lastError: "", result: result || null, syncedAt: now() }),
    async incrementAttempt(id) {
      const current = await store.getOperation(id);
      if (!current) return null;
      return update(id, { state: "syncing", attempts: (current.attempts || 0) + 1 });
    },
    async retry(id) {
      const current = await store.getOperation(id);
      if (!current || current.state === "synced") return { ok: false, reason: "This operation cannot be retried." };
      return { ok: true, record: await update(id, { state: "pending", lastError: "" }) };
    },
    async saveSnapshot(key, value) {
      if (typeof key !== "string" || !key) throw new Error("A snapshot key is required.");
      const record = { key, value, updatedAt: now() };
      await store.putSnapshot(record);
      return record;
    },
    async loadSnapshot(key) {
      const record = await store.getSnapshot(key);
      return record || null;
    },
    async exportData() {
      return { format: "crystal-shop-pos-offline", version: 1, exportedAt: now(), operations: await list(), snapshots: await Promise.all(["checkout-catalog"].map((key) => store.getSnapshot(key))).then((rows) => rows.filter(Boolean)) };
    },
  };
}

let browserQueue;
export function getBrowserOperationQueue() {
  if (typeof window === "undefined" || !window.indexedDB) return null;
  if (!browserQueue) browserQueue = createOperationQueue({ store: createIndexedDbOfflineStore({ indexedDBImpl: window.indexedDB }) });
  return browserQueue;
}
