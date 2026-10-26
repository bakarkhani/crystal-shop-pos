// Watches for connectivity and pushes anything unsynced to Supabase
// automatically — no button press needed. Also runs once right after
// login/page-load in case the device came back online while the app
// was closed.

import { getSales, markSalesSynced, getItems } from "./store";
import { supabaseEnabled, pushSalesToSupabase, pushItemsToSupabase } from "./supabase";

let syncing = false;
let listenersAttached = false;
const subscribers = new Set();

function notify(status) {
  subscribers.forEach((cb) => {
    try {
      cb(status);
    } catch (e) {
      console.error("sync subscriber error", e);
    }
  });
}

export function onSyncStatus(callback) {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}

export async function syncNow() {
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured" };
  if (syncing) return { ok: false, reason: "Already syncing" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "Offline" };
  }

  syncing = true;
  notify({ state: "syncing" });

  try {
    const unsynced = getSales().filter((s) => !s.synced);
    let salesPushed = 0;

    if (unsynced.length > 0) {
      const res = await pushSalesToSupabase(unsynced);
      if (res.ok) {
        markSalesSynced(unsynced.map((s) => s.id));
        salesPushed = unsynced.length;
      } else {
        notify({ state: "error", reason: res.reason });
        return { ok: false, reason: res.reason };
      }
    }

    // Best-effort: keep the cloud catalog current so other devices see
    // any local price edits.
    await pushItemsToSupabase(getItems());

    notify({ state: "done", salesPushed, at: new Date().toISOString() });
    return { ok: true, salesPushed };
  } catch (e) {
    notify({ state: "error", reason: String(e) });
    return { ok: false, reason: String(e) };
  } finally {
    syncing = false;
  }
}

export function pendingSalesCount() {
  return getSales().filter((s) => !s.synced).length;
}

// Call once from _app.js. Safe to call multiple times — only attaches once.
export function initAutoSync() {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;

  window.addEventListener("online", () => {
    syncNow();
  });

  // Also try on load/tab-focus, in case connectivity returned while the
  // tab was closed or backgrounded (the 'online' event won't have fired).
  if (navigator.onLine) {
    syncNow();
  }
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigator.onLine) {
      syncNow();
    }
  });

  // Gentle periodic retry in case a push failed for a reason other than
  // being offline (e.g. a transient Supabase error).
  setInterval(() => {
    if (navigator.onLine) syncNow();
  }, 5 * 60 * 1000);
}
