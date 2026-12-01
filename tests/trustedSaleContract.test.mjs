import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateSaleContract as evaluate } from "./contracts/trustedSale.reference.mjs";

const op = "11111111-1111-4111-8111-111111111111";
const secondOp = "22222222-2222-4222-8222-222222222222";
function fixture() {
  const unit = (baseQty, price) => ({ baseQty, price, active: true, verified: true, canSell: true });
  return {
    request: { version: 1, operationId: op, amountReceived: "100.00", seenTotal: "60.00", lines: [
      { itemId: "synthetic-product", unitName: "synthetic-pack", qtyInUnit: 1, seenUnitPrice: "50.00" },
      { itemId: "synthetic-product", unitName: "synthetic-piece", qtyInUnit: 1, seenUnitPrice: "10.00" },
    ] },
    context: { actor: { userId: "synthetic-cashier", active: true, role: "staff" }, dataset: "business", inventoryLive: true, now: "2026-11-16T10:00:00Z", catalog: {
      "synthetic-product": { dataset: "business", name: "Synthetic product", size: "Synthetic size", active: true, baseUnit: "synthetic-piece", unitVerified: true, avgCostBase: "0.4321", units: { "synthetic-piece": unit(1, "10.00"), "synthetic-pack": unit(6, "50.00") } },
    } },
    state: { stock: { "synthetic-product": 7 }, sales: [null, { id: "existing-legacy", total: 999, lines: [{ itemId: "synthetic-product", unitPrice: 999 }], synced: false }], movements: [], operations: {} },
  };
}
function rejected(f, code) {
  const before = structuredClone(f);
  const result = evaluate(f.request, f.context, f.state);
  assert.deepEqual(result, { ok: false, code });
  assert.deepEqual(f, before, "request, trusted fixture and persisted mock snapshot remain unchanged");
}

test("contract reference: independently priced pack and piece consume declared base stock exactly", () => {
  const f = fixture();
  const before = structuredClone(f);
  const r = evaluate(f.request, f.context, f.state);
  assert.equal(r.ok, true);
  assert.equal(r.nextState.stock["synthetic-product"], 0);
  assert.equal(r.receipt.total, "60.00", "pack price is not inferred as six times the piece price");
  assert.equal(r.receipt.change, "40.00");
  assert.deepEqual(r.receipt.lines.map((l) => l.qtyBase), [6, 1]);
  assert.equal(r.receipt.createdBy, "synthetic-cashier");
  assert.equal(r.receipt.createdAt, f.context.now);
  assert.deepEqual(f, before, "reference evaluation itself has no persistence effects");
});

test("contract reference: anonymous, inactive and non-member actors cannot propose a sale", () => {
  for (const actor of [null, { userId: "u", active: false, role: "staff" }, { userId: "u", active: true, role: "visitor" }]) {
    const f = fixture(); f.context.actor = actor;
    rejected(f, actor === null ? "not_authenticated" : "not_authorized");
  }
});

test("contract reference: forged identity/role/time/total/discount cannot be supplied in a request", () => {
  for (const key of ["createdBy", "userId", "role", "total", "change", "discount", "occurredAt", "qtyOnHand", "kind", "dataset"]) {
    const f = fixture(); f.request[key] = "forged";
    rejected(f, "invalid_request");
  }
});

test("contract reference: client unit price, cost and conversion overrides are rejected", () => {
  for (const key of ["unitPrice", "unitCostBase", "baseQty", "conversion", "lineTotal"]) {
    const f = fixture(); f.request.lines[0][key] = 0;
    rejected(f, "invalid_line");
  }
});

test("contract reference: unknown, archived, unverified and uncounted products cannot sell", () => {
  const cases = [
    [(f) => { delete f.context.catalog["synthetic-product"]; }, "unknown_product"],
    [(f) => { f.context.catalog["synthetic-product"].active = false; }, "inactive"],
    [(f) => { f.context.catalog["synthetic-product"].unitVerified = false; }, "unit_unverified"],
    [(f) => { delete f.state.stock["synthetic-product"]; }, "not_tracked"],
  ];
  for (const [change, code] of cases) { const f = fixture(); change(f); rejected(f, code); }
});

test("contract reference: negative/zero/fractional/nonfinite quantities cannot propose writes", () => {
  for (const qty of [-1, 0, 1.5, NaN, Infinity, "1", Number.MAX_SAFE_INTEGER + 1]) {
    const f = fixture(); f.request.lines[0].qtyInUnit = qty; rejected(f, "invalid_quantity");
  }
});

test("contract reference: unavailable or unverified pack conversion and pack-sale permission are rejected", () => {
  for (const change of [
    (u) => { u.canSell = false; }, (u) => { u.verified = false; },
    (u) => { u.active = false; }, (u) => { u.baseQty = 0; }, (u) => { u.baseQty = 1; },
  ]) { const f = fixture(); change(f.context.catalog["synthetic-product"].units["synthetic-pack"]); rejected(f, "invalid_unit"); }
  const f = fixture(); f.request.lines[0].unitName = "unknown-unit"; rejected(f, "invalid_unit");
});

test("contract reference: seen prices/totals are comparison guards, never price authority", () => {
  const price = fixture(); price.request.lines[0].seenUnitPrice = "1.00"; rejected(price, "price_changed");
  const total = fixture(); total.request.seenTotal = "1.00"; rejected(total, "total_changed");
  const invalidCatalog = fixture(); invalidCatalog.context.catalog["synthetic-product"].units["synthetic-pack"].price = "1.001"; rejected(invalidCatalog, "catalog_price_unverified");
});

test("contract reference: invalid cash and underpayment cannot propose writes", () => {
  for (const amount of [null, "", "Infinity", "-1.00", 100, "1.001"]) { const f = fixture(); f.request.amountReceived = amount; rejected(f, "invalid_money"); }
  const f = fixture(); f.request.amountReceived = "59.99"; rejected(f, "insufficient_cash");
});

test("contract reference: stock consumption is aggregated across pack and loose lines", () => {
  const f = fixture(); f.state.stock["synthetic-product"] = 6; rejected(f, "insufficient_stock");
  const bad = fixture(); bad.state.stock["synthetic-product"] = -1; rejected(bad, "stock_unverified");
});

test("contract reference: one invalid line leaves all mock records/stock unchanged", () => {
  const f = fixture(); f.request.lines.push({ itemId: "unknown", unitName: "piece", qtyInUnit: 1, seenUnitPrice: "1.00" }); rejected(f, "unknown_product");
});

test("contract reference: demo flag, demo environment and demo provenance cannot confirm business sales", () => {
  const request = fixture(); request.request.demo = true; rejected(request, "demo_transaction");
  const mode = fixture(); mode.context.dataset = "demo"; rejected(mode, "demo_transaction");
  const product = fixture(); product.context.catalog["synthetic-product"].dataset = "demo"; rejected(product, "demo_transaction");
});

test("contract reference: identical successful retry returns original receipt without another deduction", () => {
  const f = fixture(); const first = evaluate(f.request, f.context, f.state);
  const context = structuredClone(f.context);
  context.catalog["synthetic-product"].active = false;
  context.catalog["synthetic-product"].units["synthetic-pack"].price = "999.00";
  context.inventoryLive = false;
  const again = evaluate(f.request, context, first.nextState);
  assert.equal(again.status, "already_recorded");
  assert.deepEqual(again.receipt, first.receipt);
  assert.deepEqual(again.nextState, first.nextState);
});

test("contract reference: conflicting replay and another actor cannot consume an existing operation ID", () => {
  const f = fixture(); const first = evaluate(f.request, f.context, f.state);
  const changed = structuredClone(f.request); changed.amountReceived = "200.00";
  const original = structuredClone(first.nextState);
  assert.equal(evaluate(changed, f.context, first.nextState).code, "operation_id_reused");
  const other = structuredClone(f.context); other.actor.userId = "other-cashier";
  assert.equal(evaluate(f.request, other, first.nextState).code, "operation_not_available");
  assert.deepEqual(first.nextState, original);
});

test("contract reference: a legacy ID collision is not proof of a confirmed new operation", () => {
  const f = fixture(); f.state.sales.push({ id: `sale-${op}`, total: 123, legacy: true }); rejected(f, "sale_id_collision");
});

test("contract reference: history and unknown-cost snapshots are not recalculated from changed catalog data", () => {
  const f = fixture(); f.context.catalog["synthetic-product"].avgCostBase = null;
  const first = evaluate(f.request, f.context, f.state);
  assert.deepEqual(first.nextState.sales.slice(0, f.state.sales.length), f.state.sales);
  assert.equal(first.nextState.sales.at(-1).lines[0].unitCostBase, null);
  assert.ok(!Object.hasOwn(first.receipt.lines[0], "unitCostBase"), "cashier receipt excludes costs");
  f.context.catalog["synthetic-product"].avgCostBase = "99.9999";
  f.context.catalog["synthetic-product"].name = "Renamed";
  assert.deepEqual(evaluate(f.request, f.context, first.nextState).receipt, first.receipt);
});

test("contract reference: serialized mock snapshots reject a second last-stock sale; not a concurrency proof", () => {
  const f = fixture(); const first = evaluate(f.request, f.context, f.state);
  const second = structuredClone(f.request); second.operationId = secondOp;
  assert.equal(evaluate(second, f.context, first.nextState).code, "insufficient_stock");
  const paused = fixture(); paused.context.inventoryLive = false; rejected(paused, "inventory_not_live");
});

test("contract reference: exact decimal cash arithmetic has no binary floating-point drift", () => {
  const f = fixture();
  f.context.catalog["synthetic-product"].units["synthetic-pack"].price = "0.10";
  f.context.catalog["synthetic-product"].units["synthetic-piece"].price = "0.20";
  f.request.lines[0].seenUnitPrice = "0.10"; f.request.lines[1].seenUnitPrice = "0.20";
  f.request.seenTotal = "0.30"; f.request.amountReceived = "1.00";
  const r = evaluate(f.request, f.context, f.state);
  assert.equal(r.receipt.total, "0.30"); assert.equal(r.receipt.change, "0.70");
});


test("contract reference: unknown provenance is not silently classified as live or demo", () => {
  const deployment = fixture(); delete deployment.context.dataset; rejected(deployment, "deployment_unverified");
  const catalog = fixture(); delete catalog.context.catalog["synthetic-product"].dataset; rejected(catalog, "catalog_unreconciled");
});

test("contract reference: UUID casing and decimal formatting canonicalize without changing product IDs", () => {
  const f = fixture(); f.request.operationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const first = evaluate(f.request, f.context, f.state);
  const retry = structuredClone(f.request); retry.operationId = retry.operationId.toUpperCase(); retry.amountReceived = "0100.00";
  assert.equal(evaluate(retry, f.context, first.nextState).status, "already_recorded");
  assert.equal(first.receipt.lines[0].itemId, "synthetic-product");
});
