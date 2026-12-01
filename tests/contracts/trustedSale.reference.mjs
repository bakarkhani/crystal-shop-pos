// TEST-ONLY reference for the proposed contract in CHUNK_9_SECURE_SALES_PLAN.md.
// Not imported by application code. No SQL, storage, network, locks or commits.
// A trusted context here is a mock of independent authentication/database reads.
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const keysAre = (value, allowed) => object(value) && Object.keys(value).every((k) => allowed.includes(k));
const fail = (code) => ({ ok: false, code });
function money(value) {
  if (typeof value !== "string" || value.length > 32 || !/^\d+\.\d{2}$/.test(value)) return null;
  const [whole, fraction] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction);
}
const decimal = (minor) => `${minor / 100n}.${String(minor % 100n).padStart(2, "0")}`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function evaluateSaleContract(request, context, state) {
  const actor = context.actor;
  if (!actor || !actor.userId) return fail("not_authenticated");
  if (actor.active !== true || !["staff", "owner"].includes(actor.role)) return fail("not_authorized");
  if (context.dataset === "demo" || request?.demo === true) return fail("demo_transaction");
  if (context.dataset !== "business") return fail("deployment_unverified");
  if (!keysAre(request, ["version", "operationId", "lines", "amountReceived", "seenTotal"]) || request.version !== 1 || typeof request.operationId !== "string" || !uuid.test(request.operationId)) return fail("invalid_request");
  if (!Array.isArray(request.lines) || request.lines.length < 1) return fail("invalid_lines");
  const received = money(request.amountReceived);
  const seenTotal = money(request.seenTotal);
  if (received === null || seenTotal === null) return fail("invalid_money");
  const operationId = request.operationId.toLowerCase();
  const canonicalLines = [];
  for (const line of request.lines) {
    if (!keysAre(line, ["itemId", "unitName", "qtyInUnit", "seenUnitPrice"]) || typeof line.itemId !== "string" || !line.itemId || typeof line.unitName !== "string" || !line.unitName) return fail("invalid_line");
    if (!Number.isSafeInteger(line.qtyInUnit) || line.qtyInUnit < 1) return fail("invalid_quantity");
    const seenPrice = money(line.seenUnitPrice);
    if (seenPrice === null) return fail("invalid_money");
    canonicalLines.push({ itemId: line.itemId, unitName: line.unitName, qtyInUnit: line.qtyInUnit, seenUnitPrice: decimal(seenPrice) });
  }
  const canonical = JSON.stringify({ version: 1, operationId, lines: canonicalLines, amountReceived: decimal(received), seenTotal: decimal(seenTotal) });
  const previous = state.operations[operationId];
  if (previous) {
    if (previous.createdBy !== actor.userId) return fail("operation_not_available");
    if (previous.kind !== "sale" || previous.canonical !== canonical) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", receipt: structuredClone(previous.receipt), nextState: structuredClone(state) };
  }
  if (!context.inventoryLive) return fail("inventory_not_live");
  const saleId = `sale-${operationId}`;
  if (state.sales.some((s) => s && s.id === saleId)) return fail("sale_id_collision");
  const lines = [];
  const requested = new Map();
  let total = 0n;
  for (const input of canonicalLines) {
    const product = Object.hasOwn(context.catalog, input.itemId) ? context.catalog[input.itemId] : null;
    if (!product) return fail("unknown_product");
    if (product.dataset === "demo") return fail("demo_transaction");
    if (product.dataset !== "business") return fail("catalog_unreconciled");
    if (product.active !== true) return fail("inactive");
    if (typeof product.baseUnit !== "string" || !product.baseUnit || product.unitVerified !== true) return fail("unit_unverified");
    const unit = product.units?.[input.unitName];
    if (!unit || unit.active !== true || unit.canSell !== true || unit.verified !== true || !Number.isSafeInteger(unit.baseQty) || unit.baseQty < 1 || (input.unitName === product.baseUnit ? unit.baseQty !== 1 : unit.baseQty < 2)) return fail("invalid_unit");
    const price = money(unit.price);
    if (price === null) return fail("catalog_price_unverified");
    if (price !== money(input.seenUnitPrice)) return fail("price_changed");
    const baseQty = input.qtyInUnit * unit.baseQty;
    const combined = (requested.get(input.itemId) || 0) + baseQty;
    if (!Number.isSafeInteger(baseQty) || !Number.isSafeInteger(combined)) return fail("invalid_quantity");
    requested.set(input.itemId, combined);
    const lineTotal = price * BigInt(input.qtyInUnit);
    total += lineTotal;
    lines.push({ itemId: input.itemId, name: product.name, size: product.size, unitName: input.unitName, unitBaseQty: unit.baseQty, qtyInUnit: input.qtyInUnit, qtyBase: baseQty, unitPrice: decimal(price), lineTotal: decimal(lineTotal), unitCostBase: product.avgCostBase ?? null });
  }
  if (total !== seenTotal) return fail("total_changed");
  if (received < total) return fail("insufficient_cash");
  for (const [id, qty] of requested) {
    if (!Object.hasOwn(state.stock, id)) return fail("not_tracked");
    if (!Number.isSafeInteger(state.stock[id]) || state.stock[id] < 0) return fail("stock_unverified");
    if (state.stock[id] < qty) return fail("insufficient_stock");
  }
  // Produce a synthetic next snapshot only. This is NOT an atomic DB transaction.
  const nextState = structuredClone(state);
  const sale = { id: saleId, kind: "v2", createdBy: actor.userId, createdAt: context.now, total: decimal(total), amountReceived: decimal(received), change: decimal(received - total), lines };
  const receipt = { ...sale, lines: lines.map(({ unitCostBase, ...line }) => line) };
  nextState.sales.push(sale);
  for (const [id, qty] of requested) nextState.stock[id] -= qty;
  lines.forEach((line, n) => nextState.movements.push({ operationId, saleId, lineNo: n + 1, itemId: line.itemId, qtyBase: -line.qtyBase, createdBy: actor.userId, at: context.now }));
  nextState.operations[operationId] = { kind: "sale", createdBy: actor.userId, canonical, receipt: structuredClone(receipt) };
  return { ok: true, status: "recorded", receipt, nextState };
}
