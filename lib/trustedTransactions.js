// Pure Phase 8B.2 transaction contracts.
//
// This module deliberately has no browser, network, Supabase or persistence
// dependency. It models the server-authoritative state transition that the
// future database function must implement. Callers receive a new state only
// after every validation succeeds; the input state is never mutated.

const ROLES = new Set(["staff", "owner"]);
const UNITS = new Set(["pack", "loose", "unit"]);
const INVENTORY_FIELDS = { pack: "sealedPacks", loose: "loosePieces", unit: "individualUnits" };
const MOVEMENT_TYPES = new Set(["opening_stock", "stock_received", "pack_opened", "positive_adjustment", "negative_adjustment"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const clone = (value) => structuredClone(value);
const fail = (code, message = code) => ({ ok: false, code, message });
const integer = (value) => Number.isSafeInteger(value) ? value : null;
const positiveInteger = (value) => integer(value) !== null && value > 0;
const cents = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return Number.isSafeInteger(Math.round(value * 100)) ? Math.round(value * 100) : null;
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return Number.isSafeInteger(Number(whole)) && Number(whole) <= Number.MAX_SAFE_INTEGER
    ? Number(whole) * 100 + Number(fraction.padEnd(2, "0")) : null;
};
const money = (value) => { const n = cents(value); return n === null ? null : (n / 100).toFixed(2); };
const fieldFor = (unit) => INVENTORY_FIELDS[unit] || null;

export function createTrustedState({ catalog = {}, inventory = {}, registerSessions = {}, costPools = {}, suppliers = {}, expenseCategories = {} } = {}) {
  return {
    catalog: clone(catalog),
    inventory: clone(inventory),
    registerSessions: clone(registerSessions),
    costPools: clone(costPools),
    suppliers: clone(suppliers), purchaseInvoices: {}, supplierPayments: [], expenseCategories: clone(expenseCategories), expenses: [], registerReconciliations: [],
    operations: {}, sales: [], returns: [], movements: [], cashMovements: [], audit: [],
  };
}

function actorIsAuthorized(context, requestedActor) {
  const actor = context?.actor;
  if (!actor?.userId) return fail("not_authenticated", "Authentication is required.");
  if (actor.active !== true || !ROLES.has(actor.role)) return fail("not_authorized", "Active staff authorization is required.");
  if (requestedActor !== undefined && requestedActor !== actor.userId) return fail("forged_actor", "Actor identity is server-authoritative.");
  return { ok: true, actor };
}

function timestamp(context) {
  return typeof context?.now === "string" && !Number.isNaN(Date.parse(context.now)) ? context.now : null;
}

function operationId(value, { uuidRequired = false } = {}) {
  if (typeof value !== "string" || !value.trim() || value.length > 128) return null;
  if (uuidRequired && !UUID.test(value)) return null;
  return value.trim().toLowerCase();
}

function inventoryRecord(state, productId) {
  const row = state.inventory[productId] || {};
  return {
    sealedPacks: integer(row.sealedPacks) ?? 0,
    loosePieces: integer(row.loosePieces) ?? 0,
    individualUnits: integer(row.individualUnits) ?? 0,
    confirmed: row.confirmed === true,
  };
}

function inventoryFingerprint(request) {
  return JSON.stringify({
    kind: request.kind, productId: request.productId, quantities: request.quantities,
    packs: request.packs, reason: request.reason || "", piecesPerPack: request.piecesPerPack ?? null,
  });
}

function appendAudit(next, operation, actor, at) {
  next.audit.push({ operationId: operation, actorId: actor, recordedAt: at, kind: "inventory" });
}

/**
 * Atomic synthetic inventory transition. The returned state is a proposal for
 * a future server/database function; it is not wired to application writes.
 */
export function applyTrustedInventoryOperation(state, request = {}, context = {}) {
  const base = clone(state);
  const auth = actorIsAuthorized(context, request.actorId);
  if (!auth.ok) return auth;
  const at = timestamp(context);
  if (!at) return fail("invalid_server_time", "A server-authoritative timestamp is required.");
  const op = operationId(request.operationId);
  if (!op) return fail("invalid_operation_id", "A stable operation ID is required.");
  const previous = base.operations[op];
  const fingerprint = inventoryFingerprint(request);
  if (previous) {
    if (previous.actorId !== auth.actor.userId) return fail("operation_not_available");
    if (previous.fingerprint !== fingerprint) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", result: clone(previous.result), nextState: base };
  }
  if (context.dataset !== "business") return fail("deployment_unverified");
  if (!base.catalog[request.productId] || base.catalog[request.productId].active !== true) return fail("unknown_product");
  const product = base.catalog[request.productId];
  const before = inventoryRecord(base, request.productId);
  const delta = { sealedPacks: 0, loosePieces: 0, individualUnits: 0 };
  let kind = request.kind;
  if (!MOVEMENT_TYPES.has(kind)) return fail("invalid_inventory_operation");
  if (kind === "opening_stock" || kind === "stock_received" || kind.endsWith("adjustment")) {
    const quantities = request.quantities;
    if (!quantities || !Object.keys(quantities).every((unit) => UNITS.has(unit))) return fail("invalid_quantities");
    for (const unit of UNITS) {
      const value = quantities[unit] ?? 0;
      if (!Number.isSafeInteger(value) || (kind === "stock_received" && value < 0)) return fail("invalid_quantities");
      delta[fieldFor(unit)] = value;
    }
    if (kind === "opening_stock" && Object.values(delta).some((v) => v < 0)) return fail("invalid_quantities");
    if (kind.endsWith("adjustment") && !String(request.reason || "").trim()) return fail("adjustment_reason_required");
    if (kind === "stock_received" && Object.values(delta).every((v) => v === 0)) return fail("invalid_quantities");
  } else if (kind === "pack_opened") {
    if (!positiveInteger(request.packs) || !positiveInteger(product.piecesPerPack)) return fail("pack_size_unverified");
    if (before.sealedPacks < request.packs) return fail("insufficient_stock");
    delta.sealedPacks = -request.packs;
    delta.loosePieces = request.packs * product.piecesPerPack;
  }
  const after = Object.fromEntries(Object.entries(before).map(([key, value]) => [key, value]));
  for (const field of Object.keys(delta)) after[field] += delta[field];
  if (Object.values({ sealedPacks: after.sealedPacks, loosePieces: after.loosePieces, individualUnits: after.individualUnits }).some((v) => v < 0)) return fail("negative_stock");
  const movement = {
    id: `movement-${op}`, operationId: op, productId: request.productId, type: kind,
    delta: clone(delta), previousState: clone(before), resultingState: clone(after),
    reason: String(request.reason || ""), actorId: auth.actor.userId, recordedAt: at,
    acquisitionCostKnown: request.acquisitionCost !== undefined && request.acquisitionCost !== null,
  };
  base.inventory[request.productId] = after;
  base.movements.push(movement);
  base.operations[op] = { kind: "inventory", actorId: auth.actor.userId, fingerprint, result: { movement, inventory: after } };
  appendAudit(base, op, auth.actor.userId, at);
  return { ok: true, status: "recorded", result: { movement, inventory: after }, nextState: base };
}

function checkoutFingerprint(request) {
  return JSON.stringify({
    lines: request.lines.map(({ productId, sellingUnit, quantity, negotiatedUnitPrice, discountCents = 0 }) => ({ productId, sellingUnit, quantity, negotiatedUnitPrice: negotiatedUnitPrice ?? null, discountCents })),
    amountReceived: request.amountReceived, paymentMethod: request.paymentMethod || "cash", registerSessionId: request.registerSessionId || null,
  });
}

function checkoutLine(product, line, actor) {
  if (!UNITS.has(line.sellingUnit) || !positiveInteger(line.quantity)) return fail("invalid_line", "Selling unit and quantity are invalid.");
  const unit = product.units?.[line.sellingUnit];
  if (!unit || unit.active !== true || unit.canSell !== true || unit.verified !== true) return fail("invalid_unit");
  const price = cents(unit.price);
  if (price === null) return fail("price_unverified");
  const negotiated = line.negotiatedUnitPrice === undefined ? price : cents(line.negotiatedUnitPrice);
  if (negotiated === null || negotiated > price || negotiated < 0) return fail("invalid_price");
  const minimum = product.minimumPrices?.[line.sellingUnit] ?? null;
  if (minimum !== null && negotiated < cents(minimum) && actor.role !== "owner") return fail("discount_not_authorized");
  const unitCost = product.costs?.[line.sellingUnit] ?? null;
  if (unitCost !== null && negotiated < cents(unitCost) && actor.role !== "owner") return fail("below_cost_not_authorized");
  const discount = line.discountCents ?? (price - negotiated) * line.quantity;
  if (!Number.isSafeInteger(discount) || discount < 0 || discount > price * line.quantity) return fail("invalid_discount");
  return { ok: true, line: { productId: product.id, productName: product.name, sellingUnit: line.sellingUnit, quantity: line.quantity, unitPriceCents: negotiated, approvedPriceCents: price, discountCents: discount, lineTotalCents: negotiated * line.quantity, unitCostCents: unitCost === null ? null : cents(unitCost), needsDiscountReason: negotiated < price } };
}

/**
 * Atomic synthetic checkout transition. It aggregates requirements before
 * changing any record and uses a deterministic product lock order as part of
 * the contract for the future PostgreSQL implementation.
 */
export function executeTrustedCheckout(state, request = {}, context = {}) {
  const base = clone(state);
  const auth = actorIsAuthorized(context, request.actorId);
  if (!auth.ok) return auth;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context);
  const op = operationId(request.operationId, { uuidRequired: true });
  if (!at || !op) return fail(!at ? "invalid_server_time" : "invalid_operation_id");
  if (!Array.isArray(request.lines) || request.lines.length === 0) return fail("invalid_lines");
  const previous = base.operations[op];
  const fingerprint = checkoutFingerprint(request);
  if (previous) {
    if (previous.actorId !== auth.actor.userId) return fail("operation_not_available");
    if (previous.fingerprint !== fingerprint) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", result: clone(previous.result), nextState: base };
  }
  const prepared = [];
  for (const line of request.lines) {
    const product = base.catalog[line.productId];
    if (!product || product.active !== true) return fail("unknown_product");
    const result = checkoutLine(product, line, auth.actor);
    if (!result.ok) return result;
    prepared.push(result.line);
  }
  if (prepared.some((line) => line.needsDiscountReason) && !String(request.approvalReason || "").trim()) return fail("discount_reason_required");
  const received = cents(request.amountReceived);
  if (received === null) return fail("invalid_payment");
  const totalCents = prepared.reduce((sum, line) => sum + line.lineTotalCents, 0);
  if (received < totalCents) return fail("underpayment");
  if ((request.paymentMethod || "cash") === "cash" && request.registerSessionId) {
    if (base.registerSessions[request.registerSessionId]?.status !== "open") return fail("invalid_register_session");
  }
  const requirements = new Map();
  for (const line of prepared) {
    const key = `${line.productId}:${line.sellingUnit}`;
    requirements.set(key, (requirements.get(key) || 0) + line.quantity);
  }
  const lockOrder = [...new Set(prepared.map((line) => line.productId))].sort();
  for (const productId of lockOrder) {
    for (const unit of [...UNITS].sort()) {
      const required = requirements.get(`${productId}:${unit}`) || 0;
      if (required === 0) continue;
      const available = inventoryRecord(base, productId)[fieldFor(unit)];
      if (!Number.isSafeInteger(available) || available < required) return fail("insufficient_stock");
    }
  }
  const saleId = `sale-${op}`;
  const sale = {
    id: saleId, operationId: op, actorId: auth.actor.userId, recordedAt: at,
    lines: clone(prepared), total: money(totalCents / 100), amountReceived: money(received / 100), change: money((received - totalCents) / 100),
    costSnapshots: prepared.map((line) => ({ productId: line.productId, sellingUnit: line.sellingUnit, unitCostCents: line.unitCostCents })),
  };
  for (const productId of lockOrder) {
    const next = inventoryRecord(base, productId);
    for (const unit of UNITS) next[fieldFor(unit)] -= requirements.get(`${productId}:${unit}`) || 0;
    base.inventory[productId] = next;
  }
  prepared.forEach((line, index) => base.movements.push({ id: `movement-${op}-${index + 1}`, operationId: op, type: `${line.sellingUnit}_sale`, productId: line.productId, quantity: line.quantity, actorId: auth.actor.userId, recordedAt: at }));
  base.sales.push(sale);
  if ((request.paymentMethod || "cash") === "cash" && request.registerSessionId) {
    const session = base.registerSessions[request.registerSessionId];
    if (integer(session.balanceCents) !== null) session.balanceCents += totalCents;
    base.cashMovements.push({ id: `cash-${op}`, operationId: op, sessionId: request.registerSessionId, type: "cash_sale", amountCents: totalCents, signedAmountCents: totalCents, actorId: auth.actor.userId, recordedAt: at });
  }
  base.audit.push({ operationId: op, kind: "sale", actorId: auth.actor.userId, recordedAt: at });
  const result = { sale, receipt: { id: sale.id, total: sale.total, change: sale.change, lines: clone(prepared) } };
  base.operations[op] = { kind: "sale", actorId: auth.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: base, lockOrder };
}

export const trustedTransactionTestBoundary = Object.freeze({ writesEnabled: false, databaseVerified: false });
