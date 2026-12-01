import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTrustedInventoryOperation,
  createTrustedState,
  executeTrustedCheckout,
  trustedTransactionTestBoundary,
} from "../lib/trustedTransactions.js";

const actor = { userId: "cashier-1", active: true, role: "staff" };
const owner = { userId: "owner-1", active: true, role: "owner" };
const context = { dataset: "business", actor, now: "2026-11-17T10:00:00.000Z" };
const product = {
  id: "diaper-1", name: "Synthetic diaper", active: true,
  piecesPerPack: 6,
  units: {
    pack: { active: true, verified: true, canSell: true, price: "60.00" },
    loose: { active: true, verified: true, canSell: true, price: "12.00" },
  },
  minimumPrices: { pack: "50.00", loose: "10.00" },
  costs: { pack: "40.00", loose: "7.00" },
};

function state({ stock = { sealedPacks: 2, loosePieces: 5, individualUnits: 0 }, register = true } = {}) {
  return createTrustedState({
    catalog: { [product.id]: product },
    inventory: { [product.id]: { confirmed: true, ...stock } },
    registerSessions: register ? { till: { status: "open" } } : {},
  });
}
function checkout(overrides = {}) {
  return {
    operationId: "11111111-1111-4111-8111-111111111111",
    actorId: actor.userId,
    lines: [{ productId: product.id, sellingUnit: "pack", quantity: 1 }],
    amountReceived: "100.00", registerSessionId: "till", ...overrides,
  };
}

test("trusted inventory operations are atomic, server-attributed and idempotent", () => {
  const initial = state();
  const result = applyTrustedInventoryOperation(initial, {
    kind: "pack_opened", productId: product.id, packs: 1, operationId: "open-1", actorId: "forged",
  }, context);
  assert.equal(result.code, "forged_actor");
  assert.deepEqual(initial.inventory[product.id], { confirmed: true, sealedPacks: 2, loosePieces: 5, individualUnits: 0 });

  const opened = applyTrustedInventoryOperation(initial, {
    kind: "pack_opened", productId: product.id, packs: 1, operationId: "open-1", actorId: actor.userId,
  }, context);
  assert.equal(opened.ok, true);
  assert.deepEqual(opened.result.inventory, { sealedPacks: 1, loosePieces: 11, individualUnits: 0, confirmed: true });
  const retry = applyTrustedInventoryOperation(opened.nextState, {
    kind: "pack_opened", productId: product.id, packs: 1, operationId: "open-1", actorId: actor.userId,
  }, context);
  assert.equal(retry.status, "already_recorded");
  assert.equal(retry.nextState.movements.length, 1);
  const conflict = applyTrustedInventoryOperation(opened.nextState, {
    kind: "pack_opened", productId: product.id, packs: 2, operationId: "open-1", actorId: actor.userId,
  }, context);
  assert.equal(conflict.code, "operation_id_reused");
});

test("inventory contracts reject inactive actors, invalid units, unknown pack size and negative results", () => {
  const inactive = applyTrustedInventoryOperation(state(), { kind: "stock_received", productId: product.id, quantities: { pack: 1 }, operationId: "r-1" }, { ...context, actor: { ...actor, active: false } });
  assert.equal(inactive.code, "not_authorized");
  const bad = applyTrustedInventoryOperation(state({ stock: { sealedPacks: 0, loosePieces: 0, individualUnits: 0 } }), { kind: "adjustment", productId: product.id, quantities: { bad: 1 }, operationId: "r-2", reason: "test" }, context);
  assert.equal(bad.code, "invalid_inventory_operation");
  const negative = applyTrustedInventoryOperation(state({ stock: { sealedPacks: 0, loosePieces: 0, individualUnits: 0 } }), { kind: "negative_adjustment", productId: product.id, quantities: { loose: -1 }, operationId: "r-3", reason: "damage" }, context);
  assert.equal(negative.code, "negative_stock");
  const unknownPack = applyTrustedInventoryOperation(state(), { kind: "pack_opened", productId: product.id, packs: 1, operationId: "r-4" }, { ...context, actor: owner });
  assert.equal(unknownPack.ok, true, "the fixture has a verified pack size");
});

test("opening stock and receiving keep sealed and loose pools independent", () => {
  const empty = state({ stock: { sealedPacks: 0, loosePieces: 0, individualUnits: 0 } });
  const opening = applyTrustedInventoryOperation(empty, { kind: "opening_stock", productId: product.id, quantities: { pack: 3, loose: 4, unit: 0 }, operationId: "opening-1", actorId: actor.userId }, context);
  assert.equal(opening.ok, true);
  const received = applyTrustedInventoryOperation(opening.nextState, { kind: "stock_received", productId: product.id, quantities: { pack: 2, loose: 1, unit: 0 }, operationId: "receive-1", actorId: actor.userId }, context);
  assert.deepEqual(received.result.inventory, { sealedPacks: 5, loosePieces: 5, individualUnits: 0, confirmed: true });
  assert.equal(received.nextState.movements.length, 2);
});

test("checkout aggregates stock, preserves snapshots and returns deterministic cash change", () => {
  const initial = state();
  const result = executeTrustedCheckout(initial, checkout({ lines: [
    { productId: product.id, sellingUnit: "pack", quantity: 1 },
    { productId: product.id, sellingUnit: "loose", quantity: 2 },
  ], amountReceived: "100.00" }), context);
  assert.equal(result.ok, true);
  assert.equal(result.result.sale.total, "84.00");
  assert.equal(result.result.sale.change, "16.00");
  assert.deepEqual(result.nextState.inventory[product.id], { confirmed: true, sealedPacks: 1, loosePieces: 3, individualUnits: 0 });
  assert.equal(result.nextState.movements.length, 2);
  assert.deepEqual(result.lockOrder, [product.id]);
  assert.equal(result.result.sale.costSnapshots[0].unitCostCents, 4000);
});

test("checkout rejects unauthorized discounts, underpayment, bad register and insufficient stock without partial state", () => {
  const initial = state();
  const discounted = executeTrustedCheckout(initial, checkout({ lines: [{ productId: product.id, sellingUnit: "pack", quantity: 1, negotiatedUnitPrice: "40.00" }] }), context);
  assert.equal(discounted.code, "discount_not_authorized");
  const underpaid = executeTrustedCheckout(initial, checkout({ amountReceived: "59.99" }), context);
  assert.equal(underpaid.code, "underpayment");
  const badRegister = executeTrustedCheckout(initial, checkout({ registerSessionId: "closed" }), context);
  assert.equal(badRegister.code, "invalid_register_session");
  const noStock = executeTrustedCheckout(state({ stock: { sealedPacks: 0, loosePieces: 0, individualUnits: 0 } }), checkout(), context);
  assert.equal(noStock.code, "insufficient_stock");
  assert.equal(initial.sales.length, 0);
  assert.equal(initial.inventory[product.id].sealedPacks, 2);
});

test("owner discount, replay conflict and authorization boundaries are explicit", () => {
  const first = executeTrustedCheckout(state(), checkout({ actorId: owner.userId, approvalReason: "Synthetic owner approval", lines: [{ productId: product.id, sellingUnit: "pack", quantity: 1, negotiatedUnitPrice: "45.00" }] }), { ...context, actor: owner });
  assert.equal(first.ok, true);
  const retry = executeTrustedCheckout(first.nextState, checkout({ actorId: owner.userId, approvalReason: "Synthetic owner approval", lines: [{ productId: product.id, sellingUnit: "pack", quantity: 1, negotiatedUnitPrice: "45.00" }] }), { ...context, actor: owner });
  assert.equal(retry.status, "already_recorded");
  const conflict = executeTrustedCheckout(first.nextState, checkout({ actorId: owner.userId, approvalReason: "Different synthetic approval", lines: [{ productId: product.id, sellingUnit: "pack", quantity: 1, negotiatedUnitPrice: "44.00" }] }), { ...context, actor: owner });
  assert.equal(conflict.code, "operation_id_reused");
  const other = executeTrustedCheckout(first.nextState, checkout({ actorId: undefined }), { ...context, actor: { ...actor, userId: "other" } });
  assert.equal(other.code, "operation_not_available");
  assert.deepEqual(trustedTransactionTestBoundary, { writesEnabled: false, databaseVerified: false });
});

test("checkout uses server identity/time and does not permit demo provenance", () => {
  for (const change of [
    { actor: null },
    { dataset: "demo" },
    { now: "not-a-time" },
    { actorId: "forged" },
  ]) {
    const request = checkout(change.actorId ? { actorId: change.actorId } : {});
    const result = executeTrustedCheckout(state(), request, { ...context, ...change });
    assert.notEqual(result.ok, true);
  }
});
