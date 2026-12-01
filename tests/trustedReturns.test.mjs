import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrustedState } from "../lib/trustedTransactions.js";
import { executeTrustedReturn } from "../lib/trustedReturns.js";

const actor = { userId: "cashier-1", active: true, role: "staff" };
const context = { dataset: "business", actor, now: "2026-11-17T11:00:00.000Z" };
const sale = {
  id: "sale-1", total: "84.00", lines: [
    { id: "line-pack", productId: "p1", productName: "Synthetic pack", sellingUnit: "pack", quantity: 1, unitPriceCents: 6000, lineTotalCents: 6000, unitCostCents: 4000 },
    { id: "line-loose", productId: "p1", productName: "Synthetic pack", sellingUnit: "loose", quantity: 2, unitPriceCents: 1200, lineTotalCents: 2400, unitCostCents: 700 },
  ],
};
function state() {
  return createTrustedState({
    inventory: { p1: { sealedPacks: 0, loosePieces: 0, individualUnits: 0, confirmed: true } },
    registerSessions: { till: { status: "open", balanceCents: 10000 } },
  });
}
function request(overrides = {}) {
  return { operationId: "return-1", saleId: sale.id, actorId: actor.userId, refundMethod: "cash", registerSessionId: "till", reason: "Synthetic customer return", lines: [{ saleLineIndex: 0, sellingUnit: "pack", quantity: 1, condition: "unopened_resellable" }], ...overrides };
}

test("full resellable return restores the original unit pool and historical cost", () => {
  const initial = state(); initial.sales.push(sale);
  const result = executeTrustedReturn(initial, request(), context);
  assert.equal(result.ok, true);
  assert.equal(result.result.refundAmount, "60.00");
  assert.equal(result.nextState.inventory.p1.sealedPacks, 1);
  assert.equal(result.nextState.inventory.p1.loosePieces, 0);
  assert.equal(result.nextState.costPools["p1:pack"].weightedCostCents, 4000);
  assert.equal(result.nextState.cashMovements[0].signedAmountCents, -6000);
  assert.equal(result.nextState.sales[0].lines[0].lineTotalCents, 6000);
});

test("partial returns use immutable historical prices and allocate the final rounding remainder", () => {
  const initial = state(); initial.sales.push({ ...sale, id: "sale-round", total: "1.00", lines: [{ id: "line-round", productId: "p1", productName: "Round item", sellingUnit: "loose", quantity: 3, unitPriceCents: 33, lineTotalCents: 100, unitCostCents: null }] });
  const first = executeTrustedReturn(initial, request({ operationId: "r1", saleId: "sale-round", lines: [{ saleLineIndex: 0, sellingUnit: "loose", quantity: 1, condition: "opened_inspect" }], refundMethod: "bank", registerSessionId: null }), context);
  assert.equal(first.result.refundAmount, "0.33");
  const second = executeTrustedReturn(first.nextState, request({ operationId: "r2", saleId: "sale-round", lines: [{ saleLineIndex: 0, sellingUnit: "loose", quantity: 1, condition: "damaged" }], refundMethod: "bank", registerSessionId: null }), context);
  const third = executeTrustedReturn(second.nextState, request({ operationId: "r3", saleId: "sale-round", lines: [{ saleLineIndex: 0, sellingUnit: "loose", quantity: 1, condition: "unsuitable" }], refundMethod: "bank", registerSessionId: null }), context);
  assert.equal(second.result.refundAmount, "0.33");
  assert.equal(third.result.refundAmount, "0.34");
  assert.equal(first.nextState.inventory.p1.loosePieces, 0);
  assert.equal(third.nextState.returns.reduce((sum, row) => sum + row.refundCents, 0), 100);
});

test("damaged and opened returns refund but never restore sellable stock", () => {
  const initial = state(); initial.sales.push(sale);
  const result = executeTrustedReturn(initial, request({ refundMethod: "bank", registerSessionId: null, lines: [{ saleLineIndex: 1, sellingUnit: "loose", quantity: 2, condition: "damaged" }] }), context);
  assert.equal(result.ok, true);
  assert.equal(result.result.refundAmount, "24.00");
  assert.equal(result.nextState.inventory.p1.loosePieces, 0);
  assert.equal(result.result.record.lines[0].inventoryRestored, false);
  assert.equal(result.nextState.cashMovements.length, 0);
});

test("multiple repeated request lines aggregate before validation", () => {
  const initial = state(); initial.sales.push(sale);
  const result = executeTrustedReturn(initial, request({ refundMethod: "bank", registerSessionId: null, lines: [
    { saleLineIndex: 1, sellingUnit: "loose", quantity: 1, condition: "unopened_resellable" },
    { saleLineIndex: 1, sellingUnit: "loose", quantity: 1, condition: "unopened_resellable" },
  ] }), context);
  assert.equal(result.ok, true);
  assert.equal(result.result.record.lines.length, 1);
  assert.equal(result.result.record.lines[0].quantity, 2);
  assert.equal(result.nextState.inventory.p1.loosePieces, 2);
});

test("return rejects excess quantities, unit mismatch, missing reason, invalid actor and bad cash session atomically", () => {
  const initial = state(); initial.sales.push(sale);
  const before = structuredClone(initial);
  for (const [change, code] of [
    [{ lines: [{ saleLineIndex: 0, sellingUnit: "pack", quantity: 2, condition: "damaged" }] }, "return_quantity_exceeded"],
    [{ lines: [{ saleLineIndex: 0, sellingUnit: "loose", quantity: 1, condition: "damaged" }], refundMethod: "bank", registerSessionId: null }, "selling_unit_mismatch"],
    [{ reason: "" }, "return_reason_required"],
    [{ actorId: "forged" }, "forged_actor"],
    [{ registerSessionId: "closed" }, "invalid_register_session"],
  ]) {
    const result = executeTrustedReturn(initial, request(change), context);
    assert.equal(result.code, code);
    assert.deepEqual(initial, before);
  }
});

test("idempotent retry returns the same refund and conflicting replay is rejected", () => {
  const initial = state(); initial.sales.push(sale);
  const first = executeTrustedReturn(initial, request(), context);
  const retry = executeTrustedReturn(first.nextState, request(), context);
  assert.equal(retry.status, "already_recorded");
  assert.equal(retry.nextState.returns.length, 1);
  const conflict = executeTrustedReturn(first.nextState, request({ lines: [{ saleLineIndex: 0, sellingUnit: "pack", quantity: 1, condition: "damaged" }] }), context);
  assert.equal(conflict.code, "operation_id_reused");
});

test("unauthorized return cannot retrieve another actor's stored result", () => {
  const initial = state(); initial.sales.push(sale);
  const first = executeTrustedReturn(initial, request(), context);
  const other = executeTrustedReturn(first.nextState, request({ actorId: undefined }), { ...context, actor: { ...actor, userId: "other" } });
  assert.equal(other.code, "operation_not_available");
});
