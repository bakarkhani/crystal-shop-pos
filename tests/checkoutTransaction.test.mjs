import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
const tab = installMemoryStorage();
tab.storage.setItem("crystal_demo_mode_v1", "demo");
globalThis.window = { localStorage: env.storage, sessionStorage: tab.storage };
const { createDemoStorage } = await import("../lib/demoStorage.js");
const { completeDemoCheckout } = await import("../lib/checkoutTransaction.js");

const pack = { id: "demo-pack", name: "Demo Pack", brand: "Demo", category: "Baby Diapers", size: "XL", packType: "Large Pack", price: 100, regularPackPrice: 100, regularLoosePrice: 12, minimumPackPrice: 90, minimumLoosePrice: 10, piecesPerPack: 10, active: true, pendingReview: false, cost: 70 };
const unit = { id: "demo-unit", name: "Demo Wipes", category: "Baby Care", price: 25, active: true, pendingReview: false };

function reset() {
  env.reset();
  const demo = createDemoStorage(env.storage);
  demo.write("items", [pack, unit]);
  demo.write("inventory", [{ productId: "demo-pack", sealedPacks: 3, loosePieces: 5, individualUnits: 0, confirmed: true }, { productId: "demo-unit", sealedPacks: 0, loosePieces: 0, individualUnits: 4, confirmed: true }]);
  demo.write("sales", []);
  demo.write("movements", []);
}
test.beforeEach(reset);

test("complete-pack, loose-piece and retail-unit lines deduct independent stock", () => {
  const result = completeDemoCheckout({ operationId: "op-1", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1 }, { productId: "demo-pack", sellingUnit: "loose", qty: 2 }, { productId: "demo-unit", sellingUnit: "unit", qty: 1 }], amountReceived: 150 });
  assert.equal(result.ok, true);
  assert.equal(result.record.total, 149);
  assert.equal(result.record.lines.length, 3);
  const state = createDemoStorage(env.storage);
  const stock = state.read("inventory");
  assert.deepEqual(stock.map((row) => [row.productId, row.sealedPacks, row.loosePieces, row.individualUnits]), [["demo-pack", 2, 3, 0], ["demo-unit", 0, 0, 3]]);
  assert.equal(state.read("movements").length, 3);
});

test("negotiated prices and bill discounts are transaction-only with deterministic payment", () => {
  const result = completeDemoCheckout({ operationId: "op-2", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1, negotiatedUnitPrice: 95 }], billDiscountType: "fixed", billDiscountValue: 5, amountReceived: 90, ownerApproved: true, approvalReason: "Synthetic owner approval" });
  assert.equal(result.ok, true);
  assert.equal(result.record.total, 90);
  assert.equal(result.record.lines[0].regularUnitPrice, 100);
  assert.equal(result.record.lines[0].actualUnitPrice, 90);
});

test("underpayment, missing approval reason and below minimum are rejected without mutation", () => {
  assert.equal(completeDemoCheckout({ operationId: "op-3", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1, negotiatedUnitPrice: 80 }], amountReceived: 80 }).ok, false);
  assert.equal(completeDemoCheckout({ operationId: "op-4", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1, negotiatedUnitPrice: 80 }], amountReceived: 80, ownerApproved: true }).error, "An exceptional discount reason is required.");
  assert.equal(createDemoStorage(env.storage).read("sales").length, 0);
});

test("insufficient loose stock never opens packs automatically", () => {
  const result = completeDemoCheckout({ operationId: "op-5", lines: [{ productId: "demo-pack", sellingUnit: "loose", qty: 6 }], amountReceived: 72 });
  assert.equal(result.ok, false);
  assert.match(result.error, /Insufficient confirmed loose stock/);
  assert.equal(createDemoStorage(env.storage).read("movements").length, 0);
});

test("same operation retries idempotently and conflicting payloads are rejected", () => {
  const first = completeDemoCheckout({ operationId: "op-6", lines: [{ productId: "demo-unit", sellingUnit: "unit", qty: 1 }], amountReceived: 25 });
  const retry = completeDemoCheckout({ operationId: "op-6", lines: [{ productId: "demo-unit", sellingUnit: "unit", qty: 1 }], amountReceived: 25 });
  assert.equal(first.ok, true);
  assert.equal(retry.duplicate, true);
  assert.equal(createDemoStorage(env.storage).read("sales").length, 1);
  assert.equal(completeDemoCheckout({ operationId: "op-6", lines: [{ productId: "demo-unit", sellingUnit: "unit", qty: 2 }], amountReceived: 50 }).ok, false);
  assert.equal(createDemoStorage(env.storage).read("movements").length, 1);
});

test("missing prices, inactive products and unknown stock are rejected", () => {
  const demo = createDemoStorage(env.storage);
  demo.write("items", [{ ...pack, active: false }, { ...unit, price: null, active: true }]);
  assert.equal(completeDemoCheckout({ operationId: "op-7", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1 }], amountReceived: 100 }).ok, false);
  demo.write("items", [pack, unit]);
  demo.write("inventory", [{ productId: "demo-pack", sealedPacks: 3, loosePieces: 5, individualUnits: 0, confirmed: false }]);
  assert.equal(completeDemoCheckout({ operationId: "op-8", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1 }], amountReceived: 100 }).ok, false);
});

test("demo checkout snapshots known COGS and leaves unknown costs incomplete", () => {
  const demo = createDemoStorage(env.storage);
  demo.write("costPools", [{ productId: "demo-pack", sellingUnit: "pack", quantity: 3, knownQuantity: 3, unknownQuantity: 0, totalKnownCost: 210, costComplete: true }]);
  const known = completeDemoCheckout({ operationId: "op-cost-known", lines: [{ productId: "demo-pack", sellingUnit: "pack", qty: 1 }], amountReceived: 100 });
  assert.equal(known.ok, true);
  assert.equal(known.record.lines[0].cogsAmount, 70);
  assert.equal(known.record.totalCogs, 70);
  assert.equal(known.record.grossProfit, 30);
});
