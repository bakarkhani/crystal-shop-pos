import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrustedState, executeTrustedCheckout } from "../lib/trustedTransactions.js";
import { executeTrustedReturn } from "../lib/trustedReturns.js";
import { createTrustedPurchaseDraft, createTrustedSupplier, finalizeTrustedPurchase } from "../lib/trustedPurchases.js";
import {
  archiveTrustedExpenseCategory,
  closeTrustedRegister,
  createTrustedExpenseCategory,
  expectedTrustedCash,
  openTrustedRegister,
  recordTrustedCashMovement,
  recordTrustedExpense,
  trustedFinancialSummary,
} from "../lib/trustedFinance.js";

const owner = { userId: "owner-1", active: true, role: "owner" };
const staff = { userId: "staff-1", active: true, role: "staff" };
const context = { dataset: "business", actor: owner, now: "2026-11-17T13:00:00.000Z" };
const product = {
  id: "p1", name: "Synthetic product", active: true, piecesPerPack: 10,
  units: { pack: { active: true, verified: true, canSell: true, price: "60.00" } },
  costs: { pack: "30.00" },
};
function base() { return createTrustedState({ catalog: { p1: product }, registerSessions: {}, inventory: {}, costPools: {} }); }
function category(state) { return createTrustedExpenseCategory(state, { operationId: "cat-1", name: "Utilities" }, context); }
function register(state) { return openTrustedRegister(state, { operationId: "open-1", registerId: "main", openingCashCents: 10000 }, context); }

test("categories are owner-managed, archival is non-destructive, and archived categories cannot receive expenses", () => {
  const made = category(base());
  assert.equal(made.ok, true);
  const archived = archiveTrustedExpenseCategory(made.nextState, { operationId: "cat-archive", categoryId: "expense-category-cat-1", archived: true }, context);
  assert.equal(archived.result.category.active, false);
  const denied = recordTrustedExpense(archived.nextState, { operationId: "expense-archived", categoryId: "expense-category-cat-1", description: "Power", amountCents: 100 }, context);
  assert.equal(denied.code, "invalid_expense_category");
  assert.equal(archived.nextState.expenseCategories["expense-category-cat-1"].name, "Utilities");
});

test("register opening, deposits, withdrawals and expenses reconcile physical cash atomically", () => {
  let current = category(base()).nextState;
  current = register(current).nextState;
  assert.equal(expectedTrustedCash(current, "register-open-1"), 10000);
  const deposit = recordTrustedCashMovement(current, { operationId: "deposit-1", sessionId: "register-open-1", kind: "cash_deposit", amountCents: 2000, reason: "Owner deposit" }, context);
  const withdrawal = recordTrustedCashMovement(deposit.nextState, { operationId: "withdraw-1", sessionId: "register-open-1", kind: "owner_withdrawal", amountCents: 500, reason: "Owner withdrawal" }, context);
  const expense = recordTrustedExpense(withdrawal.nextState, { operationId: "expense-1", categoryId: "expense-category-cat-1", description: "Power", amountCents: 1000, paymentMethod: "cash", sessionId: "register-open-1" }, context);
  assert.equal(expense.ok, true);
  assert.equal(expectedTrustedCash(expense.nextState, "register-open-1"), 10500);
  assert.equal(expense.nextState.expenses[0].amountCents, 1000);
  assert.equal(expense.nextState.cashMovements.filter((row) => row.type === "cash_expense").length, 1);
});

test("noncash expenses do not change physical cash and duplicate operations are safe", () => {
  let current = register(category(base()).nextState).nextState;
  const bank = recordTrustedExpense(current, { operationId: "expense-bank", categoryId: "expense-category-cat-1", description: "Internet", amountCents: 2500, paymentMethod: "bank" }, context);
  assert.equal(expectedTrustedCash(bank.nextState, "register-open-1"), 10000);
  const retry = recordTrustedExpense(bank.nextState, { operationId: "expense-bank", categoryId: "expense-category-cat-1", description: "Internet", amountCents: 2500, paymentMethod: "bank" }, context);
  assert.equal(retry.status, "already_recorded");
  const conflict = recordTrustedExpense(bank.nextState, { operationId: "expense-bank", categoryId: "expense-category-cat-1", description: "Different", amountCents: 2500, paymentMethod: "bank" }, context);
  assert.equal(conflict.code, "operation_id_reused");
});

test("register close records immutable reconciliation and protects closed sessions", () => {
  let current = register(category(base()).nextState).nextState;
  const close = closeTrustedRegister(current, { operationId: "close-1", sessionId: "register-open-1", countedCashCents: 10000 }, context);
  assert.equal(close.ok, true);
  assert.equal(close.result.reconciliation.differenceCents, 0);
  const deniedDeposit = recordTrustedCashMovement(close.nextState, { operationId: "deposit-closed", sessionId: "register-open-1", kind: "cash_deposit", amountCents: 1, reason: "late" }, context);
  assert.equal(deniedDeposit.code, "invalid_register_session");
  const deniedClose = closeTrustedRegister(close.nextState, { operationId: "close-2", sessionId: "register-open-1", countedCashCents: 10000 }, context);
  assert.equal(deniedClose.code, "invalid_register_session");
});

test("discrepancies require a reason and withdrawals cannot exceed expected cash", () => {
  let current = register(category(base()).nextState).nextState;
  const tooMuch = recordTrustedCashMovement(current, { operationId: "withdraw-too-much", sessionId: "register-open-1", kind: "owner_withdrawal", amountCents: 10001, reason: "too much" }, context);
  assert.equal(tooMuch.code, "insufficient_register_cash");
  const noReason = closeTrustedRegister(current, { operationId: "close-short", sessionId: "register-open-1", countedCashCents: 9999 }, context);
  assert.equal(noReason.code, "discrepancy_reason_required");
  const withReason = closeTrustedRegister(current, { operationId: "close-short", sessionId: "register-open-1", countedCashCents: 9999, discrepancyReason: "Synthetic count variance" }, context);
  assert.equal(withReason.result.reconciliation.differenceCents, -1);
});

test("full synthetic workflow keeps purchase, sale, return, expense and register cash consistent", () => {
  let current = base();
  const supplier = createTrustedSupplier(current, { operationId: "supplier-flow", name: "Synthetic Supplier" }, context); current = supplier.nextState;
  current = register(current).nextState;
  current = category(current).nextState;
  const draft = createTrustedPurchaseDraft(current, { operationId: "draft-flow", supplierId: "supplier-supplier-flow", lines: [{ productId: "p1", sellingUnit: "pack", quantity: 2, unitCostCents: 3000 }] }, context); current = draft.nextState;
  const purchase = finalizeTrustedPurchase(current, { operationId: "purchase-flow", purchaseId: "purchase-draft-flow", amountPaidCents: 6000, paymentMethod: "cash", registerSessionId: "register-open-1" }, context); assert.equal(purchase.ok, true); current = purchase.nextState;
  const sale = executeTrustedCheckout(current, { operationId: "11111111-1111-4111-8111-111111111111", actorId: owner.userId, lines: [{ productId: "p1", sellingUnit: "pack", quantity: 2 }], amountReceived: "120.00", paymentMethod: "cash", registerSessionId: "register-open-1" }, context); assert.equal(sale.ok, true); current = sale.nextState;
  const returned = executeTrustedReturn(current, { operationId: "return-flow", actorId: owner.userId, saleId: sale.result.sale.id, lines: [{ saleLineIndex: 0, sellingUnit: "pack", quantity: 1, condition: "unopened_resellable" }], refundMethod: "cash", registerSessionId: "register-open-1", reason: "Synthetic return" }, { ...context, now: "2026-11-17T13:01:00.000Z" }); assert.equal(returned.ok, true); current = returned.nextState;
  const expense = recordTrustedExpense(current, { operationId: "expense-flow", categoryId: "expense-category-cat-1", description: "Power", amountCents: 1000, paymentMethod: "cash", sessionId: "register-open-1" }, { ...context, now: "2026-11-17T13:02:00.000Z" }); assert.equal(expense.ok, true); current = expense.nextState;
  current = recordTrustedCashMovement(current, { operationId: "deposit-flow", sessionId: "register-open-1", kind: "cash_deposit", amountCents: 500, reason: "Synthetic deposit" }, { ...context, now: "2026-11-17T13:03:00.000Z" }).nextState;
  const expected = expectedTrustedCash(current, "register-open-1");
  const closed = closeTrustedRegister(current, { operationId: "close-flow", sessionId: "register-open-1", countedCashCents: expected }, { ...context, now: "2026-11-17T13:04:00.000Z" });
  assert.equal(closed.ok, true);
  assert.equal(closed.result.reconciliation.differenceCents, 0);
  const summary = trustedFinancialSummary(closed.nextState);
  assert.equal(summary.refundsCents, 6000);
  assert.equal(summary.operatingExpensesCents, 1000);
  assert.equal(summary.registerCashCents, expected);
});

test("financial contracts reject inactive, forged, demo and cashier-owner violations", () => {
  const initial = base();
  assert.equal(openTrustedRegister(initial, { operationId: "unauth", openingCashCents: 1 }, { ...context, actor: null }).code, "not_authenticated");
  assert.equal(createTrustedExpenseCategory(initial, { operationId: "staff-cat", name: "Nope" }, { ...context, actor: staff }).code, "owner_authorization_required");
  assert.equal(openTrustedRegister(initial, { operationId: "demo-open", openingCashCents: 1 }, { ...context, dataset: "demo" }).code, "deployment_unverified");
  assert.equal(openTrustedRegister(initial, { operationId: "forged-open", openingCashCents: 1, actorId: "forged" }, context).code, "forged_actor");
});
