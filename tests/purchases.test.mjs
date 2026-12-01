import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage(); const tab = installMemoryStorage(); tab.storage.setItem("crystal_demo_mode_v1", "demo"); globalThis.window = { localStorage: env.storage, sessionStorage: tab.storage };
const { createDemoStorage } = await import("../lib/demoStorage.js");
const purchases = await import("../lib/purchases.js");
const register = await import("../lib/cashRegister.js");

function reset() { env.reset(); const demo = createDemoStorage(env.storage); demo.write("items", [{ id: "p-1", name: "Purchase Product", price: 100, active: true, category: "Baby Care", size: "", piecesPerPack: 10 }]); demo.write("suppliers", []); demo.write("purchaseInvoices", []); demo.write("supplierPayments", []); demo.write("inventory", []); demo.write("movements", []); demo.write("costPools", []); }
test.beforeEach(reset);

test("draft purchase does not change inventory; finalized paid purchase receives and costs stock", () => {
  const supplier = purchases.createSupplier({ operationId: "supplier-1", name: "Synthetic Supplier" }).supplier;
  const draft = purchases.createPurchaseDraft({ operationId: "draft-1", supplierId: supplier.id, lines: [{ productId: "p-1", sellingUnit: "pack", quantity: 2, unitCost: 70 }] });
  assert.equal(draft.ok, true); assert.equal(createDemoStorage(env.storage).read("inventory").length, 0);
  const finalized = purchases.finalizePurchase({ operationId: "final-1", purchaseId: draft.invoice.id, amountPaid: 140, paymentMethod: "bank" });
  assert.equal(finalized.ok, true); assert.equal(finalized.invoice.paymentStatus, "fully_paid"); assert.equal(createDemoStorage(env.storage).read("inventory")[0].sealedPacks, 2); assert.equal(createDemoStorage(env.storage).read("costPools")[0].totalKnownCost, 140);
});

test("authorized supplier credit requires a due date and supports installments", () => {
  const supplier = purchases.createSupplier({ operationId: "supplier-2", name: "Credit Supplier" }).supplier;
  const draft = purchases.createPurchaseDraft({ operationId: "draft-2", supplierId: supplier.id, lines: [{ productId: "p-1", sellingUnit: "unit", quantity: 10, unitCost: 5 }] });
  assert.equal(purchases.finalizePurchase({ operationId: "final-bad", purchaseId: draft.invoice.id, amountPaid: 0, ownerAuthorized: true }).ok, false);
  const finalized = purchases.finalizePurchase({ operationId: "final-credit", purchaseId: draft.invoice.id, amountPaid: 20, ownerAuthorized: true, dueDate: "2026-12-01", paymentMethod: "bank" });
  assert.equal(finalized.ok, true); assert.equal(finalized.invoice.paymentStatus, "partially_paid"); assert.equal(finalized.invoice.outstanding, 30);
  const payment = purchases.recordSupplierPayment({ operationId: "pay-1", purchaseId: finalized.invoice.id, amount: 30, paymentMethod: "bank" });
  assert.equal(payment.ok, true); assert.equal(payment.invoice.paymentStatus, "fully_paid");
  assert.equal(purchases.recordSupplierPayment({ operationId: "pay-over", purchaseId: finalized.invoice.id, amount: 1 }).ok, false);
});

test("cash supplier payment links to register without treating receipt as an expense", () => {
  const supplier = purchases.createSupplier({ operationId: "supplier-3", name: "Cash Supplier" }).supplier;
  const session = register.openRegister({ operationId: "register", openingCash: 500 }).session;
  const draft = purchases.createPurchaseDraft({ operationId: "draft-3", supplierId: supplier.id, lines: [{ productId: "p-1", sellingUnit: "unit", quantity: 2, unitCost: 20 }] });
  const finalized = purchases.finalizePurchase({ operationId: "final-3", purchaseId: draft.invoice.id, amountPaid: 40, paymentMethod: "cash", registerSessionId: session.id });
  assert.equal(finalized.ok, true); assert.equal(createDemoStorage(env.storage).read("cashMovements").filter((movement) => movement.type === "supplier_payment").length, 1); assert.equal(createDemoStorage(env.storage).read("expenses").length, 0);
});

test("duplicate finalization and supplier payments do not duplicate records", () => {
  const supplier = purchases.createSupplier({ operationId: "supplier-4", name: "Repeat Supplier" }).supplier;
  const draft = purchases.createPurchaseDraft({ operationId: "draft-4", supplierId: supplier.id, lines: [{ productId: "p-1", sellingUnit: "unit", quantity: 1, unitCost: 5 }] });
  const first = purchases.finalizePurchase({ operationId: "final-4", purchaseId: draft.invoice.id, amountPaid: 5, paymentMethod: "bank" });
  const retry = purchases.finalizePurchase({ operationId: "final-4", purchaseId: draft.invoice.id, amountPaid: 5, paymentMethod: "bank" });
  assert.equal(first.ok, true); assert.equal(retry.duplicate, true); assert.equal(createDemoStorage(env.storage).read("purchaseInvoices").length, 1); assert.equal(createDemoStorage(env.storage).read("supplierPayments").length, 1);
});
