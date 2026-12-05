import test from "node:test";
import assert from "node:assert/strict";
import { createOperationQueue } from "../lib/offlineQueue.js";
import { createOperationSync } from "../lib/offlineSync.js";

function memoryStore() {
  const operations = new Map();
  const snapshots = new Map();
  return {
    operations, snapshots,
    getOperation: async (id) => operations.get(id),
    addOperation: async (row) => {
      if (operations.has(row.id)) { const error = new Error("duplicate"); error.name = "ConstraintError"; throw error; }
      operations.set(row.id, structuredClone(row)); return row;
    },
    putOperation: async (row) => { operations.set(row.id, structuredClone(row)); return row; },
    listOperations: async () => [...operations.values()].map((row) => structuredClone(row)),
    getSnapshot: async (key) => snapshots.get(key),
    putSnapshot: async (row) => { snapshots.set(row.key, structuredClone(row)); return row; },
  };
}

const id = "40000000-0000-4000-8000-000000000801";
const request = { operation_id: id, lines: [{ product_variant_id: "40000000-0000-4000-8000-000000000001", quantity: 1 }] };

test("offline queue is idempotent and rejects conflicting operation reuse", async () => {
  const queue = createOperationQueue({ store: memoryStore(), now: () => "2026-12-03T00:00:00.000Z" });
  assert.equal((await queue.enqueue("unknown-operation", request)).ok, false);
  assert.equal((await queue.enqueue("checkout", request)).duplicate, false);
  assert.equal((await queue.enqueue("checkout", { lines: request.lines, operation_id: id })).duplicate, true, "object key order is irrelevant");
  const conflict = await queue.enqueue("checkout", { ...request, payment_method: "cash" });
  assert.equal(conflict.ok, false); assert.equal(conflict.conflict, true);
  assert.equal((await queue.list()).length, 1);
});

test("successful reconnect syncs once and duplicate sync does not replay", async () => {
  const queue = createOperationQueue({ store: memoryStore() });
  await queue.enqueue("checkout", request);
  const calls = [];
  const sync = createOperationSync({ queue, call: async (...args) => { calls.push(args); return { ok: true, result: { sale_id: "sale-1" } }; }, isOnline: () => true });
  assert.deepEqual(await sync.syncNow(), { ok: true, synced: 1, failed: 0 });
  assert.equal((await queue.get(id)).state, "synced");
  assert.equal((await queue.get(id)).result.sale_id, "sale-1");
  assert.equal((await sync.syncNow()).synced, 0);
  assert.equal(calls.length, 1);
});

test("business conflicts need attention while network failures remain retryable", async () => {
  const first = createOperationQueue({ store: memoryStore() });
  await first.enqueue("checkout", request);
  const conflictSync = createOperationSync({ queue: first, call: async () => ({ ok: false, status: 409, reason: "Insufficient stock" }), isOnline: () => true });
  const conflict = await conflictSync.syncNow();
  assert.equal(conflict.ok, false); assert.equal((await first.get(id)).state, "failed");

  const second = createOperationQueue({ store: memoryStore() });
  await second.enqueue("checkout", request);
  const networkSync = createOperationSync({ queue: second, call: async () => ({ ok: false, status: 503, code: "NETWORK", reason: "Network error" }), isOnline: () => true });
  assert.equal((await networkSync.syncNow()).ok, false);
  assert.equal((await second.get(id)).state, "pending");
  assert.equal((await second.get(id)).attempts, 1);
});

test("catalog snapshots and pending operations are included in recovery export", async () => {
  const queue = createOperationQueue({ store: memoryStore(), now: () => "2026-12-03T00:00:00.000Z" });
  await queue.enqueue("checkout", request);
  await queue.saveSnapshot("checkout-catalog", [{ product_variant_id: "v1" }]);
  const data = await queue.exportData();
  assert.equal(data.format, "crystal-shop-pos-offline");
  assert.equal(data.operations.length, 1); assert.equal(data.snapshots.length, 1);
});
