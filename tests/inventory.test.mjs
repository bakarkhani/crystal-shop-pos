import test from "node:test";
import assert from "node:assert/strict";
import { installMemoryStorage } from "./helpers.mjs";

const env = installMemoryStorage();
globalThis.window = { localStorage: env.storage, sessionStorage: env.storage };
const store = await import("../lib/store.js");
const inventory = await import("../lib/inventory.js");
const { createDemoStorage } = await import("../lib/demoStorage.js");

function product(overrides = {}) {
  return { id: "inv-1", name: "Synthetic XL", price: 100, active: true, piecesPerPack: 10, baseUnit: "piece", unitVerifiedAt: "2026-01-01T00:00:00.000Z", lowStockThreshold: 5, ...overrides };
}
function reset() {
  env.reset();
  store.saveItems([product()]);
}

test.beforeEach(reset);

test("opening stock is explicit, idempotent and preserves equivalent pieces", () => {
  const opening = inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 10, loosePieces: 20, operationId: "open-1", actor: "owner" });
  assert.equal(opening.ok, true);
  assert.deepEqual(opening.inventory, { productId: "inv-1", sealedPacks: 10, loosePieces: 20, individualUnits: 0, confirmed: true, lowStockThreshold: 5, lastMovementId: opening.inventory.lastMovementId, updatedAt: opening.inventory.updatedAt });
  assert.equal(inventory.equivalentPieces(product(), opening.inventory), 120);
  assert.equal(inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 20, operationId: "open-2" }).ok, false);
  const retry = inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 10, loosePieces: 20, operationId: "open-1" });
  assert.equal(retry.ok, true);
  assert.equal(retry.duplicate, true);
});

test("receiving, pack opening and adjustments use separate quantities", () => {
  inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 2, loosePieces: 3, operationId: "open" });
  assert.equal(inventory.receiveStock({ productId: "inv-1", sealedPacks: 1, operationId: "receive", purchaseCost: 55 }).ok, true);
  const opened = inventory.openSealedPacks({ productId: "inv-1", packs: 1, operationId: "split" });
  assert.equal(opened.ok, true);
  assert.deepEqual([opened.inventory.sealedPacks, opened.inventory.loosePieces], [2, 13]);
  assert.equal(inventory.adjustStock({ productId: "inv-1", loosePieces: -20, operationId: "bad", reason: "recount" }).ok, false);
  assert.equal(inventory.adjustStock({ productId: "inv-1", loosePieces: -2, operationId: "adjust", reason: "damaged" }).ok, true);
  assert.equal(inventory.getMovements().length, 4);
});

test("unknown pack quantity blocks opening and invalid adjustments do not persist", () => {
  store.saveItems([product({ piecesPerPack: null, unitVerifiedAt: null })]);
  inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 2, operationId: "open" });
  assert.equal(inventory.openSealedPacks({ productId: "inv-1", packs: 1, operationId: "split" }).error, "A confirmed pieces-per-pack unit is required before opening packs.");
  assert.equal(inventory.adjustStock({ productId: "inv-1", sealedPacks: 1, operationId: "no-reason" }).ok, false);
  assert.equal(inventory.getMovements().length, 1);
});

test("failed storage preserves inventory and movement history", () => {
  inventory.recordOpeningStock({ productId: "inv-1", sealedPacks: 1, operationId: "open" });
  const before = JSON.stringify(inventory.getInventory());
  env.setFailWrites(true);
  const result = inventory.receiveStock({ productId: "inv-1", loosePieces: 2, operationId: "receive" });
  assert.equal(result.ok, false);
  env.setFailWrites(false);
  assert.equal(JSON.stringify(inventory.getInventory()), before);
  assert.equal(inventory.getMovements().length, 1);
});

test("demo inventory uses the isolated demo document", () => {
  env.reset();
  const demo = createDemoStorage(env.storage);
  demo.write("inventory", [{ productId: "demo-item", sealedPacks: 1 }]);
  demo.write("movements", [{ id: "demo-movement", productId: "demo-item" }]);
  assert.equal(env.storage.getItem("crystal_inventory"), null);
  assert.equal(demo.read("inventory").length, 1);
  assert.equal(demo.read("movements").length, 1);
  assert.equal(demo.reset({ confirmed: true }).ok, true);
  assert.deepEqual(demo.read("inventory"), []);
  assert.deepEqual(demo.read("movements"), []);
});
