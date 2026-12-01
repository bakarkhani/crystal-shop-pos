import test from "node:test";
import assert from "node:assert/strict";
import { addCost, consumeCost, transferCost } from "../lib/costing.js";

test("weighted average receiving keeps separate costing pools", () => {
  let pools = [];
  pools = addCost(pools, { productId: "p", sellingUnit: "pack", quantity: 10, unitCost: 2000 }).pools;
  pools = addCost(pools, { productId: "p", sellingUnit: "pack", quantity: 10, unitCost: 2200 }).pools;
  assert.equal(pools[0].weightedAverageCost, 2100);
  assert.equal(pools[0].totalKnownCost, 42000);
  assert.equal(addCost(pools, { productId: "other", sellingUnit: "pack", quantity: 1, unitCost: 5 }).pools.length, 2);
});

test("unknown cost remains incomplete and never becomes zero", () => {
  const added = addCost([], { productId: "p", sellingUnit: "unit", quantity: 3 });
  assert.equal(added.ok, true);
  assert.equal(added.pool.costComplete, false);
  const consumed = consumeCost(added.pools, { productId: "p", sellingUnit: "unit", quantity: 1 });
  assert.equal(consumed.cogs, null);
  assert.equal(consumed.cogsComplete, false);
});

test("pack opening transfers known cost without creating value", () => {
  let pools = addCost([], { productId: "p", sellingUnit: "pack", quantity: 1, unitCost: 2100 }).pools;
  const moved = transferCost(pools, { productId: "p", fromUnit: "pack", toUnit: "loose", quantity: 1, conversion: 72 });
  assert.equal(moved.ok, true);
  pools = moved.pools;
  assert.equal(pools.find((p) => p.sellingUnit === "pack").quantity, 0);
  assert.equal(pools.find((p) => p.sellingUnit === "loose").quantity, 72);
  assert.equal(pools.find((p) => p.sellingUnit === "loose").totalKnownCost, 2100);
});

test("repeated fractional consumption exhausts known cost exactly", () => {
  let pools = addCost([], { productId: "p", sellingUnit: "loose", quantity: 3, unitCost: 10 }).pools;
  const first = consumeCost(pools, { productId: "p", sellingUnit: "loose", quantity: 1 }); pools = first.pools;
  const second = consumeCost(pools, { productId: "p", sellingUnit: "loose", quantity: 2 });
  assert.equal(first.cogs + second.cogs, 30);
  assert.equal(second.pool.quantity, 0);
  assert.equal(second.pool.totalKnownCost, 0);
});
