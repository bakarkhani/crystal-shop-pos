import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrustedState } from "../lib/trustedTransactions.js";
import {
  archiveTrustedSupplier,
  createTrustedPurchaseDraft,
  createTrustedSupplier,
  finalizeTrustedPurchase,
  modifyTrustedPurchaseDraft,
  recordTrustedSupplierPayment,
  trustedSupplierStatement,
} from "../lib/trustedPurchases.js";

const owner = { userId: "owner-1", active: true, role: "owner" };
const cashier = { userId: "cashier-1", active: true, role: "staff" };
const ownerContext = { dataset: "business", actor: owner, now: "2026-11-17T12:00:00.000Z" };
const cashierContext = { dataset: "business", actor: cashier, now: "2026-11-17T12:00:00.000Z" };
const product = { id: "p1", name: "Synthetic product", active: true, piecesPerPack: 10 };
function base() {
  return createTrustedState({
    catalog: { p1: product },
    registerSessions: { till: { status: "open", balanceCents: 100000 } },
  });
}
function supplier(state) {
  return createTrustedSupplier(state, { operationId: "supplier-1", name: "Synthetic Supplier", reference: "SUP-1" }, ownerContext);
}
function draft(state, overrides = {}) {
  return createTrustedPurchaseDraft(state, {
    operationId: "draft-1", supplierId: "supplier-supplier-1", invoiceReference: "INV-1",
    lines: [{ productId: "p1", sellingUnit: "pack", quantity: 2, unitCostCents: 7000 }],
    ...overrides,
  }, ownerContext);
}
function finalize(state, overrides = {}) {
  return finalizeTrustedPurchase(state, { operationId: "finalize-1", purchaseId: "purchase-draft-1", amountPaidCents: 14000, paymentMethod: "bank", ...overrides }, ownerContext);
}

test("owner supplier and draft contracts preserve historical snapshots and drafts have no effects", () => {
  const initial = base();
  const created = supplier(initial);
  assert.equal(created.ok, true);
  const made = draft(created.nextState);
  assert.equal(made.ok, true);
  assert.equal(made.result.invoice.status, "draft");
  assert.deepEqual(made.nextState.inventory, {});
  assert.deepEqual(made.nextState.costPools, {});
  const modified = modifyTrustedPurchaseDraft(made.nextState, { purchaseId: "purchase-draft-1", lines: [{ productId: "p1", sellingUnit: "loose", quantity: 3, unitCostCents: 1000 }], discountCents: 100, chargesCents: 50 }, ownerContext);
  assert.equal(modified.ok, true);
  assert.equal(modified.result.invoice.lines[0].sellingUnit, "loose");
  const archived = archiveTrustedSupplier(modified.nextState, { operationId: "archive-1", supplierId: "supplier-supplier-1", archived: true }, ownerContext);
  assert.equal(archived.ok, true);
  assert.equal(archived.result.supplier.active, false);
});

test("finalization receives multiple independent pools, allocates discounts and records a full payment", () => {
  let current = supplier(base()).nextState;
  current = draft(current, { operationId: "draft-2", lines: [
    { productId: "p1", sellingUnit: "pack", quantity: 2, unitCostCents: 7000 },
    { productId: "p1", sellingUnit: "loose", quantity: 5, unitCostCents: 1000 },
  ], discountCents: 500, chargesCents: 250 }).nextState;
  const result = finalizeTrustedPurchase(current, { operationId: "finalize-2", purchaseId: "purchase-draft-2", amountPaidCents: 18750, paymentMethod: "bank" }, ownerContext);
  assert.equal(result.ok, true);
  assert.equal(result.result.invoice.paymentStatus, "fully_paid");
  assert.equal(result.result.invoice.outstandingCents, 0);
  assert.equal(result.nextState.inventory.p1.sealedPacks, 2);
  assert.equal(result.nextState.inventory.p1.loosePieces, 5);
  assert.equal(result.nextState.costPools["p1:pack"].weightedAverageCostCents, 6908);
  assert.equal(result.nextState.costPools["p1:loose"].weightedAverageCostCents, 987);
  assert.equal(result.nextState.supplierPayments.length, 1);
  assert.equal(result.nextState.cashMovements.length, 0);
});

test("credit finalization requires owner authorization and due date, then supports installments", () => {
  let current = supplier(base()).nextState;
  current = draft(current, { operationId: "draft-3" }).nextState;
  const denied = finalizeTrustedPurchase(current, { operationId: "finalize-denied", purchaseId: "purchase-draft-3", amountPaidCents: 0, paymentMethod: "bank", dueDate: "2026-12-01" }, cashierContext);
  assert.equal(denied.code, "owner_authorization_or_due_date_required");
  const noDate = finalize(current, { operationId: "finalize-no-date", purchaseId: "purchase-draft-3", amountPaidCents: 0 });
  assert.equal(noDate.code, "owner_authorization_or_due_date_required");
  const first = finalize(current, { operationId: "finalize-credit", purchaseId: "purchase-draft-3", amountPaidCents: 5000, dueDate: "2026-12-01" });
  assert.equal(first.result.invoice.paymentStatus, "partially_paid");
  const payment = recordTrustedSupplierPayment(first.nextState, { operationId: "pay-1", purchaseId: "purchase-draft-3", amountCents: 9000, paymentMethod: "bank" }, ownerContext);
  assert.equal(payment.result.invoice.paymentStatus, "fully_paid");
  assert.equal(trustedSupplierStatement(payment.nextState, "supplier-supplier-1").outstandingCents, 0);
});

test("cash settlement validates the register and records physical cash only for cash", () => {
  let current = supplier(base()).nextState;
  current = draft(current, { operationId: "draft-4" }).nextState;
  const finalized = finalize(current, { operationId: "finalize-cash", purchaseId: "purchase-draft-4", amountPaidCents: 14000, paymentMethod: "cash", registerSessionId: "till" });
  assert.equal(finalized.ok, true);
  assert.equal(finalized.nextState.cashMovements[0].signedAmountCents, -14000);
  assert.equal(finalized.nextState.registerSessions.till.balanceCents, 86000);
  let bankDraft = draft(finalized.nextState, { operationId: "draft-bank" }).nextState;
  const bank = finalize(bankDraft, { operationId: "finalize-bank", purchaseId: "purchase-draft-bank", amountPaidCents: 14000, paymentMethod: "bank" });
  assert.equal(bank.ok, true);
  assert.equal(bank.nextState.cashMovements.length, 1);
});

test("invalid lines, discount allocation and payment manipulation fail without partial state", () => {
  const initial = supplier(base()).nextState;
  const before = structuredClone(initial);
  assert.equal(draft(initial, { operationId: "bad-unit", lines: [{ productId: "p1", sellingUnit: "unknown", quantity: 1, unitCostCents: 1 }] }).code, "invalid_purchase_line");
  assert.equal(draft(initial, { operationId: "bad-cost", lines: [{ productId: "p1", sellingUnit: "pack", quantity: 1, unitCostCents: -1 }] }).code, "invalid_acquisition_cost");
  assert.equal(draft(initial, { operationId: "bad-discount", discountCents: 999999 }).code, "invalid_purchase_discount");
  assert.deepEqual(initial, before);
  const made = draft(initial, { operationId: "valid-5" });
  const over = finalizeTrustedPurchase(made.nextState, { operationId: "over-5", purchaseId: "purchase-valid-5", amountPaidCents: 14001 }, ownerContext);
  assert.equal(over.code, "invalid_initial_payment");
  assert.deepEqual(made.nextState.inventory, {});
});

test("finalization and payment retries are idempotent and conflicting operations are rejected", () => {
  let current = supplier(base()).nextState;
  current = draft(current, { operationId: "draft-6" }).nextState;
  const first = finalizeTrustedPurchase(current, { operationId: "finalize-6", purchaseId: "purchase-draft-6", amountPaidCents: 5000, paymentMethod: "bank", dueDate: "2026-12-01" }, ownerContext);
  const retry = finalizeTrustedPurchase(first.nextState, { operationId: "finalize-6", purchaseId: "purchase-draft-6", amountPaidCents: 5000, paymentMethod: "bank", dueDate: "2026-12-01" }, ownerContext);
  assert.equal(retry.status, "already_recorded");
  assert.equal(retry.nextState.movements.length, 1);
  const conflict = finalizeTrustedPurchase(first.nextState, { operationId: "finalize-6", purchaseId: "purchase-draft-6", amountPaidCents: 1, paymentMethod: "bank" }, ownerContext);
  assert.equal(conflict.code, "operation_id_reused");
  const payment = recordTrustedSupplierPayment(first.nextState, { operationId: "pay-6", purchaseId: "purchase-draft-6", amountCents: 9000 }, ownerContext);
  const paymentRetry = recordTrustedSupplierPayment(payment.nextState, { operationId: "pay-6", purchaseId: "purchase-draft-6", amountCents: 9000 }, ownerContext);
  assert.equal(paymentRetry.status, "already_recorded");
  assert.equal(paymentRetry.nextState.supplierPayments.length, 2);
});

test("unauthorized, inactive and demo actors cannot finalize or pay", () => {
  let current = supplier(base()).nextState;
  current = draft(current).nextState;
  assert.equal(finalize(current, { operationId: "no-demo", purchaseId: "purchase-draft-1" , actorId: cashier.userId }).code, "forged_actor");
  assert.equal(finalizeTrustedPurchase(current, { operationId: "demo-op", purchaseId: "purchase-draft-1", amountPaidCents: 14000 }, { ...ownerContext, dataset: "demo" }).code, "deployment_unverified");
  assert.equal(finalizeTrustedPurchase(current, { operationId: "inactive", purchaseId: "purchase-draft-1", amountPaidCents: 14000 }, { ...ownerContext, actor: { ...owner, active: false } }).code, "not_authorized");
});
