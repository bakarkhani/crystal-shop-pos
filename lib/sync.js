// Cloud writes are disabled in the application instance below. The injectable
// manual engine remains for isolated tests/future reconciliation; it never
// registers automatic replay. Catalog data is never part of sales sync.

import { getBusinessSales, markSalesSynced } from "./store";
import { supabaseEnabled, CLOUD_WRITES_ENABLED, insertSalesIgnoringDuplicates, fetchExistingSaleIds } from "./supabase";
import { auth } from "./auth";

export const SYNC_STATUS_KEY = "crystal_sync_status";

export function createSyncEngine({ enabled, getSalesFn, markSyncedFn, api, getAuthState, isOnline, storage, now = () => new Date().toISOString() }) {
  let syncing = false;
  let started = false;
  let cleanup = [];
  const subscribers = new Set();
  let status = { state: "idle", reason: "", at: null, lastOkAt: null };
  try {
    const saved = storage && JSON.parse(storage.getItem(SYNC_STATUS_KEY) || "null");
    if (saved && typeof saved === "object") status = { ...status, lastOkAt: saved.lastOkAt || null };
  } catch {
    /* ignore unreadable status */
  }

  function pendingSales() {
    const sales = getSalesFn();
    if (!Array.isArray(sales)) return null;
    return sales.filter((s) => s !== null && typeof s === "object" && !s.synced && s.id);
  }

  function publish(next) {
    status = { ...status, ...next, at: now() };
    try {
      if (storage) storage.setItem(SYNC_STATUS_KEY, JSON.stringify({ state: status.state, reason: status.reason, at: status.at, lastOkAt: status.lastOkAt }));
    } catch {
      /* status persistence is best-effort */
    }
    const payload = { ...status, pending: pendingCount() };
    subscribers.forEach((cb) => {
      try {
        cb(payload);
      } catch (e) {
        console.error("sync subscriber error", e);
      }
    });
  }

  function pendingCount() {
    const p = pendingSales();
    return p ? p.length : 0;
  }

  async function syncNow() {
    if (!enabled) return { ok: false, reason: "Cloud uploads are disabled pending security verification" };
    const a = getAuthState();
    if (a.status !== "signed_in") {
      publish({ state: "blocked", reason: "Sign in to upload sales" });
      return { ok: false, reason: "Not signed in" };
    }
    if (a.offline) {
      publish({ state: "blocked", reason: "Account not verified online yet" });
      return { ok: false, reason: "Account not verified online" };
    }
    if (!isOnline()) {
      publish({ state: "blocked", reason: "Offline" });
      return { ok: false, reason: "Offline" };
    }
    if (syncing) return { ok: false, reason: "Already syncing" };
    const pending = pendingSales();
    if (!pending) {
      publish({ state: "failed", reason: "Saved sales data is not a list of sales" });
      return { ok: false, reason: "Saved sales data is not a list of sales" };
    }
    if (pending.length === 0) {
      publish({ state: "ok", reason: "", lastOkAt: now() });
      return { ok: true, uploaded: 0 };
    }

    syncing = true;
    publish({ state: "syncing", reason: "" });
    try {
      let confirmed = 0;
      for (let i = 0; i < pending.length; i += 50) {
        const batch = pending.slice(i, i + 50);
        const ins = await api.insertSalesIgnoringDuplicates(batch);
        if (!ins.ok) {
          publish({ state: "failed", reason: ins.reason });
          return { ok: false, reason: ins.reason, uploaded: confirmed };
        }
        const check = await api.fetchExistingSaleIds(batch.map((s) => s.id));
        if (!check.ok) {
          publish({ state: "failed", reason: check.reason });
          return { ok: false, reason: check.reason, uploaded: confirmed };
        }
        const found = new Set(check.ids);
        const ids = batch.filter((s) => found.has(s.id)).map((s) => s.id);
        markSyncedFn(ids);
        confirmed += ids.length;
        if (ids.length < batch.length) {
          const reason = `${batch.length - ids.length} sale(s) could not be confirmed in the cloud`;
          publish({ state: "failed", reason });
          return { ok: false, reason, uploaded: confirmed };
        }
      }
      publish({ state: "ok", reason: "", lastOkAt: now() });
      return { ok: true, uploaded: confirmed };
    } catch (e) {
      publish({ state: "failed", reason: "Network error" });
      return { ok: false, reason: "Network error" };
    } finally {
      syncing = false;
    }
  }

  // Automatic replay is intentionally disabled.
  function start(win) {
    // Offline records require explicit reconciliation, never automatic replay.
    return;
  }

  function stop() {
    cleanup.forEach((fn) => fn());
    cleanup = [];
    started = false;
  }

  return {
    syncNow,
    start,
    stop,
    pendingCount,
    getStatus: () => ({ ...status, pending: pendingCount() }),
    subscribe(cb) {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
  };
}

export const syncEngine = createSyncEngine({
  enabled: supabaseEnabled && CLOUD_WRITES_ENABLED,
  getSalesFn: getBusinessSales,
  markSyncedFn: markSalesSynced,
  api: { insertSalesIgnoringDuplicates, fetchExistingSaleIds },
  getAuthState: () => auth.getState(),
  isOnline: () => typeof navigator === "undefined" || navigator.onLine !== false,
  storage: null,
});

// Kept for existing callers.
export const syncNow = () => syncEngine.syncNow();
export const pendingSalesCount = () => syncEngine.pendingCount();
export const onSyncStatus = (cb) => syncEngine.subscribe(cb);
