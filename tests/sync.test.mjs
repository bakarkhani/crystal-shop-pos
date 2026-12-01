import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createSyncEngine } from "../lib/sync.js";

function setup({ sales, authState = { status: "signed_in", offline: false }, online = true, api = {} } = {}) {
  let stored = sales;
  const calls = { insert: [], check: [] };
  const engine = createSyncEngine({
    enabled: true,
    getSalesFn: () => stored,
    markSyncedFn: (ids) => {
      if (Array.isArray(stored)) stored = stored.map((s) => (s && ids.includes(s.id) ? { ...s, synced: true } : s));
    },
    api: {
      insertSalesIgnoringDuplicates: async (batch) => {
        calls.insert.push(batch.map((s) => s.id));
        return api.insert ? api.insert(batch) : { ok: true };
      },
      fetchExistingSaleIds: async (ids) => {
        calls.check.push(ids);
        return api.check ? api.check(ids) : { ok: true, ids };
      },
    },
    getAuthState: () => authState,
    isOnline: () => online,
    storage: null,
  });
  return { engine, calls, get stored() {
    return stored;
  } };
}

const S = (id, synced = false) => ({ id, synced, lines: [], total: 1, amountReceived: 1, change: 0, dateISO: "2026-10-27T10:00:00Z" });

test("never syncs without a verified, online, signed-in session (public visitors)", async () => {
  for (const authState of [{ status: "signed_out" }, { status: "unavailable" }, { status: "unauthorized" }, { status: "loading" }, { status: "signed_in", offline: true }]) {
    const t = setup({ sales: [S("a")], authState });
    const r = await t.engine.syncNow();
    assert.equal(r.ok, false);
    assert.equal(t.calls.insert.length, 0, `no upload for ${JSON.stringify(authState)}`);
  }
  const off = setup({ sales: [S("a")], online: false });
  assert.equal((await off.engine.syncNow()).ok, false);
  assert.equal(off.calls.insert.length, 0);
});

test("uploads only pending, valid sales; marks synced only after confirmation", async () => {
  const t = setup({ sales: [S("a"), null, "junk", S("b", true), S("c")] });
  const r = await t.engine.syncNow();
  assert.equal(r.ok, true);
  assert.deepEqual(t.calls.insert, [["a", "c"]]);
  assert.ok(t.stored.find((s) => s && s.id === "a").synced);
  assert.equal(t.stored[1], null, "corrupted entries preserved");
});

test("unconfirmed sales stay pending; failed insert marks nothing", async () => {
  const t = setup({ sales: [S("a"), S("b")], api: { check: () => ({ ok: true, ids: ["a"] }) } });
  const r = await t.engine.syncNow();
  assert.equal(r.ok, false);
  assert.equal(t.stored.find((s) => s.id === "a").synced, true);
  assert.equal(t.stored.find((s) => s.id === "b").synced, false);
  const f = setup({ sales: [S("a")], api: { insert: () => ({ ok: false, reason: "Permission denied" }) } });
  assert.equal((await f.engine.syncNow()).reason, "Permission denied");
  assert.equal(f.stored[0].synced, false);
  assert.equal(f.engine.getStatus().state, "failed");
});

test("non-array sales data: nothing uploaded, nothing overwritten", async () => {
  const t = setup({ sales: { not: "a list" } });
  assert.equal((await t.engine.syncNow()).ok, false);
  assert.equal(t.calls.insert.length, 0);
  assert.deepEqual(t.stored, { not: "a list" });
});

test("the sync engine has no catalog upload at all", () => {
  const src = fs.readFileSync(new URL("../lib/sync.js", import.meta.url), "utf8");
  assert.ok(!/pushItems|upsertCloudItems|getItems/.test(src), "sync.js must not upload products");
  const app = fs.readFileSync(new URL("../pages/_app.js", import.meta.url), "utf8");
  assert.ok(!/initAutoSync/.test(app), "no unconditional auto-sync on app start");
});

test("insert-only upload: duplicates ignored, never overwritten", () => {
  const src = fs.readFileSync(new URL("../lib/supabase.js", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export async function insertSalesIgnoringDuplicates"));
  assert.match(fn.slice(0, 900), /ignoreDuplicates:\s*true/);
  assert.ok(!/created_by/.test(fn.slice(0, 900)), "created_by is set by the database, not the device");
  assert.ok(!/SERVICE_ROLE|service_role|sb_secret_/i.test(src), "no privileged key in browser code");
});
