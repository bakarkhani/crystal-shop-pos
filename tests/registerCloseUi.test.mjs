import test from "node:test";
import assert from "node:assert/strict";
import { createRegisterCloseAttempt, loadRegisterCloseAttempt, parseRegisterCloseResult, saveRegisterCloseAttempt } from "../lib/registerClose.js";

const operationId = "73000000-0000-0000-0000-000000000001";
const sessionId = "73000000-0000-0000-0000-000000000002";
const memory = () => { const values = new Map(); return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) }; };

test("close attempt validates money and freezes one operation payload", () => {
  const request = createRegisterCloseAttempt({ operationId, sessionId, countedCash: "19.50", reason: " Till short " });
  assert.deepEqual(request, { operation_id: operationId, session_id: sessionId, counted_cash: 19.5, reason: "Till short" });
  assert.equal(Object.isFrozen(request), true);
  assert.throws(() => createRegisterCloseAttempt({ operationId, sessionId, countedCash: "19.501" }), /two decimal/);
  assert.throws(() => createRegisterCloseAttempt({ operationId: "bad", sessionId, countedCash: 1 }), /valid/);
});

test("failed-network recovery reloads the exact operation identity and values", () => {
  const storage = memory();
  const request = createRegisterCloseAttempt({ operationId, sessionId, countedCash: "20.00" });
  saveRegisterCloseAttempt(storage, request);
  assert.deepEqual(loadRegisterCloseAttempt(storage, sessionId), request);
  assert.equal(loadRegisterCloseAttempt(storage, "74000000-0000-0000-0000-000000000001"), null);
});

test("only a matching internally consistent reconciliation is displayed", () => {
  const request = createRegisterCloseAttempt({ operationId, sessionId, countedCash: "19", reason: "Till short" });
  const result = parseRegisterCloseResult({ operation_id: operationId, session_id: sessionId, expected_cash: 20, counted_cash: 19, discrepancy: -1, reason: "Till short", created_at: "2026-11-30T00:00:00Z" }, request);
  assert.equal(result.expectedCash, 20); assert.equal(result.discrepancy, -1);
  assert.throws(() => parseRegisterCloseResult({ operation_id: operationId, session_id: sessionId, expected_cash: 20, counted_cash: 19, discrepancy: 0 }, request), /invalid reconciliation/);
  assert.throws(() => parseRegisterCloseResult({ operation_id: crypto.randomUUID(), session_id: sessionId, expected_cash: 20, counted_cash: 19, discrepancy: -1 }, request), /invalid reconciliation/);
});
