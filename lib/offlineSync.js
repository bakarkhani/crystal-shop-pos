import { getBrowserOperationQueue } from "./offlineQueue.js";
import { callTrustedOperation } from "./supabase.js";

export const OFFLINE_SYNC_ENABLED = process.env.NEXT_PUBLIC_POS_OFFLINE_SYNC_ENABLED === "true";

export function createOperationSync({ queue, call, isOnline = () => true, enabled = true }) {
  let running = false;
  let cleanup = [];
  let status = { state: enabled ? "idle" : "disabled", pending: 0, failed: 0, reason: "" };
  const listeners = new Set();
  async function publish(changes = {}) {
    const rows = queue ? await queue.list(["pending", "syncing", "failed"]) : [];
    status = { ...status, ...changes, pending: rows.filter((row) => row.state !== "failed").length, failed: rows.filter((row) => row.state === "failed").length };
    listeners.forEach((listener) => listener({ ...status }));
    return status;
  }
  async function syncNow() {
    if (!enabled || !queue) return { ok: false, reason: "Offline synchronization is not configured." };
    if (!isOnline()) { await publish({ state: "offline", reason: "Waiting for a network connection." }); return { ok: false, reason: "Offline" }; }
    if (running) return { ok: false, reason: "Synchronization is already running." };
    running = true;
    await publish({ state: "syncing", reason: "" });
    let synced = 0;
    try {
      const pending = await queue.list(["pending", "syncing"]);
      for (const record of pending) {
        await queue.incrementAttempt(record.id);
        const response = await call(record.operation, record.request);
        if (response?.ok) { await queue.markSynced(record.id, response.result); synced += 1; continue; }
        const reason = response?.reason || "Synchronization failed.";
        if ([409, 422].includes(response?.status)) {
          await queue.markFailed(record.id, reason);
          continue;
        }
        await queue.markPending(record.id, reason);
        await publish({ state: "failed", reason });
        return { ok: false, reason, synced };
      }
      const final = await publish({ state: "idle", reason: "" });
      return { ok: final.failed === 0, synced, failed: final.failed };
    } catch {
      await publish({ state: "failed", reason: "Offline operations remain safely queued." });
      return { ok: false, reason: "Offline operations remain safely queued.", synced };
    } finally { running = false; }
  }
  function start(win) {
    if (!enabled || !queue || !win || cleanup.length) return;
    const online = () => { syncNow(); };
    const visible = () => { if (win.document?.visibilityState === "visible" && isOnline()) syncNow(); };
    win.addEventListener("online", online);
    win.document?.addEventListener("visibilitychange", visible);
    cleanup = [() => win.removeEventListener("online", online), () => win.document?.removeEventListener("visibilitychange", visible)];
    publish({ state: isOnline() ? "idle" : "offline" });
  }
  function stop() { cleanup.forEach((fn) => fn()); cleanup = []; }
  return { syncNow, start, stop, refresh: () => publish(), getStatus: () => ({ ...status }), subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}

let singleton;
export function getOperationSync() {
  if (typeof window === "undefined") return null;
  if (!singleton) singleton = createOperationSync({ queue: getBrowserOperationQueue(), call: callTrustedOperation, isOnline: () => navigator.onLine !== false, enabled: OFFLINE_SYNC_ENABLED });
  return singleton;
}
