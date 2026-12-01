import test from "node:test";
import assert from "node:assert/strict";
import { calculateDiscountedCheckout, normalizePricing, priceLine } from "../lib/pricing.js";

test("pricing fields remain nullable and enforce minimum relationships", () => {
  assert.deepEqual(normalizePricing({ regularPackPrice: "2550", minimumPackPrice: "2500", regularLoosePrice: 35, minimumLoosePrice: "30", authorizedDiscountPercent: "5", authorizedDiscountAmount: "50" }), {
    regularPackPrice: 2550,
    minimumPackPrice: 2500,
    regularLoosePrice: 35,
    minimumLoosePrice: 30,
    authorizedDiscountPercent: 5,
    authorizedDiscountAmount: 50,
  });
  assert.equal(normalizePricing({ minimumPackPrice: -1 }).minimumPackPrice, null);
});

test("negotiated pack price is transaction-only and preserves the regular price", () => {
  const result = priceLine({ itemId: "pack", qty: 1, unitPrice: 2550, negotiatedUnitPrice: 2500, minimumUnitPrice: 2500 }, { actorRole: "staff" });
  assert.equal(result.ok, true);
  assert.equal(result.originalUnitPrice, 2550);
  assert.equal(result.negotiatedUnitPrice, 2500);
  assert.equal(result.discountAmount, 50);
});

test("loose-piece discounts are independent from pack prices", () => {
  const result = priceLine({ itemId: "loose", qty: 5, unitPrice: 35, negotiatedUnitPrice: 34, minimumUnitPrice: 30 }, { actorRole: "staff" });
  assert.equal(result.ok, true);
  assert.equal(result.originalSubtotal, 175);
  assert.equal(result.finalLineTotal, 170);
  assert.equal(result.discountAmount, 5);
});

test("cashier discounts below a configured minimum require owner authorization", () => {
  const line = { itemId: "x", qty: 1, unitPrice: 2550, negotiatedUnitPrice: 2499, minimumUnitPrice: 2500 };
  assert.equal(priceLine(line, { actorRole: "staff" }).reason, "below_minimum_requires_owner");
  assert.equal(priceLine(line, { actorRole: "staff", ownerApproved: true }).ok, true);
});

test("bill-level fixed discounts allocate deterministically without double discounting", () => {
  const result = calculateDiscountedCheckout([
    { itemId: "a", qty: 1, unitPrice: 100 },
    { itemId: "b", qty: 3, unitPrice: 50 },
  ], { billDiscountType: "fixed", billDiscountValue: 10, actorRole: "owner" });
  assert.equal(result.ok, true);
  assert.equal(result.grossTotal, 250);
  assert.equal(result.discountTotal, 10);
  assert.equal(result.total, 240);
  assert.equal(result.lines.reduce((sum, line) => sum + line.billDiscountAmount, 0), 10);
});

test("invalid, excessive and below-cost discounts are rejected or gated", () => {
  assert.equal(priceLine({ qty: 1, unitPrice: 10, discountType: "percent", discountValue: 101 }, { actorRole: "owner" }).reason, "invalid_discount");
  assert.equal(priceLine({ qty: 1, unitPrice: 10, discountType: "fixed", discountValue: 11 }, { actorRole: "owner" }).reason, "invalid_discount");
  assert.equal(priceLine({ qty: 1, unitPrice: 10, negotiatedUnitPrice: 5, unitCost: 6 }, { actorRole: "staff" }).reason, "below_cost_requires_owner");
});

test("missing costs do not become zero and partial payment is not a discount", () => {
  const result = calculateDiscountedCheckout([{ itemId: "x", qty: 1, unitPrice: 100 }], { actorRole: "owner" });
  assert.equal(result.total, 100);
  assert.equal(result.lines[0].discountAmount, 0);
  assert.equal(result.lines[0].belowCost, false);
});
