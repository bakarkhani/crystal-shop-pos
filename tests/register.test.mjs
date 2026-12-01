import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
const tab = installMemoryStorage();
tab.storage.setItem("crystal_demo_mode_v1", "demo");
globalThis.window = { localStorage: env.storage, sessionStorage: tab.storage };
const { createDemoStorage } = await import("../lib/demoStorage.js");
const { openRegister, closeRegister, addCashMovement, addDemoExpense, expectedCash } = await import("../lib/cashRegister.js");

function reset() { env.reset(); }
test.beforeEach(reset);

test("register opening is idempotent and overlapping sessions are rejected", () => {
  const first = openRegister({ operationId: "open-1", openingCash: 1000 });
  assert.equal(first.ok, true);
  assert.equal(openRegister({ operationId: "open-2", openingCash: 500 }).ok, false);
  assert.equal(openRegister({ operationId: "open-1", openingCash: 1000 }).duplicate, true);
});

test("cash sale/refund/expense movements calculate retained cash", () => {
  const session = openRegister({ operationId: "open", openingCash: 1000 }).session;
  assert.equal(addCashMovement({ operationId: "sale", sessionId: session.id, type: "cash_sale", amount: 2500 }).ok, true);
  assert.equal(addCashMovement({ operationId: "refund", sessionId: session.id, type: "cash_refund", amount: 200 }).ok, true);
  assert.equal(addDemoExpense({ operationId: "expense", category: "Packaging", description: "Boxes", amount: 50, expenseDate: "2026-01-01", paymentMethod: "cash", sessionId: session.id }).ok, true);
  const state = createDemoStorage(env.storage); assert.equal(expectedCash(session, state.read("cashMovements")), 3250);
});

test("external expenses do not change physical cash; deposits and withdrawals do", () => {
  const session = openRegister({ operationId: "open", openingCash: 100 }).session;
  assert.equal(addDemoExpense({ operationId: "external", category: "Rent", description: "External payment", amount: 50, expenseDate: "2026-01-01", paymentMethod: "bank" }).ok, true);
  assert.equal(addCashMovement({ operationId: "deposit", sessionId: session.id, type: "cash_deposit", amount: 20, reason: "Owner deposit" }).ok, true);
  assert.equal(addCashMovement({ operationId: "withdraw", sessionId: session.id, type: "owner_withdrawal", amount: 10, reason: "Owner withdrawal" }).ok, true);
  assert.equal(expectedCash(session, createDemoStorage(env.storage).read("cashMovements")), 110);
});

test("closing requires discrepancy reason and protects closed sessions", () => {
  const session = openRegister({ operationId: "open", openingCash: 100 }).session;
  assert.equal(closeRegister({ operationId: "close-1", sessionId: session.id, countedCash: 90 }).ok, false);
  const closed = closeRegister({ operationId: "close-2", sessionId: session.id, countedCash: 90, discrepancyReason: "Till short" });
  assert.equal(closed.ok, true);
  assert.equal(closed.session.discrepancy, -10);
  assert.equal(addCashMovement({ operationId: "after-close", sessionId: session.id, type: "cash_sale", amount: 10 }).ok, false);
});

test("duplicate expense and cash operations do not duplicate records", () => {
  const session = openRegister({ operationId: "open", openingCash: 100 }).session;
  const first = addDemoExpense({ operationId: "expense", category: "Miscellaneous", description: "Test", amount: 10, expenseDate: "2026-01-01", sessionId: session.id });
  const retry = addDemoExpense({ operationId: "expense", category: "Miscellaneous", description: "Test", amount: 10, expenseDate: "2026-01-01", sessionId: session.id });
  assert.equal(first.ok, true); assert.equal(retry.duplicate, true);
  assert.equal(createDemoStorage(env.storage).read("expenses").length, 1);
});
