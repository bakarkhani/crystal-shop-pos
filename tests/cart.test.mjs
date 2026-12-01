import { test } from "node:test";
import assert from "node:assert/strict";
import { computeCheckout, lineTotal, round2 } from "../lib/cart.js";

const line = (unitPrice, qty) => ({ itemId: "x", unitPrice, qty });

test("totals, change and rounding", () => {
  const c = computeCheckout([line(0.1, 1), line(0.2, 1)], "1");
  assert.equal(c.total, 0.3);
  assert.equal(c.change, 0.7);
  assert.equal(c.canComplete, true);
  assert.equal(lineTotal(line(84, 3)), 252);
  assert.equal(round2(1.005), 1.01);
});

test("blank, invalid or short cash blocks completion (no negative change saved)", () => {
  assert.equal(computeCheckout([line(84, 1)], "").canComplete, false);
  assert.match(computeCheckout([line(84, 1)], "").reason, /Enter the amount/);
  assert.equal(computeCheckout([line(84, 1)], "abc").canComplete, false);
  const short = computeCheckout([line(84, 1)], "50");
  assert.equal(short.canComplete, false);
  assert.equal(short.short, 34);
  assert.equal(computeCheckout([line(84, 1)], "-5").canComplete, false);
  assert.equal(computeCheckout([line(84, 1)], "84").change, 0);
});

test("empty cart and invalid lines block completion", () => {
  assert.equal(computeCheckout([], "100").canComplete, false);
  assert.equal(computeCheckout([line(NaN, 1)], "100").canComplete, false);
  assert.equal(computeCheckout([line(10, 0)], "100").canComplete, false);
  assert.equal(computeCheckout([line(10, 1.5)], "100").canComplete, false);
  assert.equal(computeCheckout(null, "100").canComplete, false);
});


test("missing prices and unsafe arithmetic cannot complete a checkout", () => {
  assert.equal(computeCheckout([line(10, 1)], "1e300").canComplete, false);
  for (const l of [line(null, 1), line("", 1), line(true, 1), line([], 1), line(1e300, 2), line(1, Number.MAX_SAFE_INTEGER + 1)]) {
    assert.equal(computeCheckout([l], "100").canComplete, false);
  }
});
