import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
const tab = installMemoryStorage();
tab.storage.setItem("crystal_demo_mode_v1", "demo");
globalThis.window = { localStorage: env.storage, sessionStorage: tab.storage };
const { createDemoStorage } = await import("../lib/demoStorage.js");
const { completeDemoCheckout } = await import("../lib/checkoutTransaction.js");
const { createDemoReturn, returnStatus } = await import("../lib/returns.js");

const product = { id: "return-pack", name: "Return Pack", category: "Baby Diapers", size: "L", packType: "Large Pack", price: 100, regularPackPrice: 100, piecesPerPack: 10, active: true, pendingReview: false };
function reset() {
  env.reset();
  const demo = createDemoStorage(env.storage);
  demo.write("items", [product]);
  demo.write("inventory", [{ productId: product.id, sealedPacks: 2, loosePieces: 0, individualUnits: 0, confirmed: true }]);
  demo.write("sales", []); demo.write("movements", []); demo.write("returns", []);
  const sale = completeDemoCheckout({ operationId: "sale-return", lines: [{ productId: product.id, sellingUnit: "pack", qty: 2 }], amountReceived: 200 });
  assert.equal(sale.ok, true);
  return sale.record;
}
test.beforeEach(() => { reset(); });

test("partial and final returns refund historical effective prices and restore resellable packs", () => {
  const sale = createDemoStorage(env.storage).read("sales")[0];
  const first = createDemoReturn({ operationId: "return-1", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "unopened_resellable" }], reason: "Customer changed mind" });
  assert.equal(first.ok, true);
  assert.equal(first.record.refundAmount, 100);
  assert.equal(returnStatus(sale, createDemoStorage(env.storage).read("returns")).code, "partially_returned");
  const second = createDemoReturn({ operationId: "return-2", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "opened_inspect" }], reason: "Opened package" });
  assert.equal(second.ok, true);
  assert.equal(second.record.refundAmount, 100);
  assert.equal(returnStatus(sale, createDemoStorage(env.storage).read("returns")).code, "fully_returned");
  assert.equal(createDemoStorage(env.storage).read("inventory")[0].sealedPacks, 1);
});

test("return limits, reasons and conditions are enforced", () => {
  const sale = createDemoStorage(env.storage).read("sales")[0];
  assert.equal(createDemoReturn({ operationId: "return-bad", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "damaged" }] }).ok, false);
  assert.equal(createDemoReturn({ operationId: "return-3", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 3, condition: "damaged" }], reason: "Too many" }).ok, false);
  const damaged = createDemoReturn({ operationId: "return-4", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "damaged" }], reason: "Damaged" });
  assert.equal(damaged.ok, true);
  assert.equal(damaged.record.refundAmount, 100);
  assert.equal(createDemoStorage(env.storage).read("inventory")[0].sealedPacks, 0);
});

test("duplicate and conflicting return operations are safe", () => {
  const sale = createDemoStorage(env.storage).read("sales")[0];
  const first = createDemoReturn({ operationId: "return-retry", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "unopened_resellable" }], reason: "Retry" });
  const retry = createDemoReturn({ operationId: "return-retry", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "unopened_resellable" }], reason: "Retry" });
  assert.equal(first.ok, true); assert.equal(retry.duplicate, true);
  assert.equal(createDemoStorage(env.storage).read("returns").length, 1);
  assert.equal(createDemoReturn({ operationId: "return-retry", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 2, condition: "unopened_resellable" }], reason: "Conflict" }).ok, false);
});

test("failed persistence does not report a refund or mutate the sale", () => {
  const sale = createDemoStorage(env.storage).read("sales")[0];
  env.setFailWrites(true);
  const result = createDemoReturn({ operationId: "return-fail", saleId: sale.id, lines: [{ saleLineIndex: 0, quantity: 1, condition: "unopened_resellable" }], reason: "Storage test" });
  assert.equal(result.ok, false);
  env.setFailWrites(false);
  assert.equal(createDemoStorage(env.storage).read("returns").length, 0);
  assert.equal(createDemoStorage(env.storage).read("sales").length, 1);
});
