// Pure Phase 8C.1 return/refund contract.
// No browser storage, network, Supabase or operational write path is used.

import { trustedTransactionTestBoundary } from "./trustedTransactions.js";

export const RETURN_CONDITIONS = Object.freeze({
  unopened_resellable: { resellable: true },
  opened_inspect: { resellable: false },
  damaged: { resellable: false },
  unsuitable: { resellable: false },
});

const UNITS = new Set(["pack", "loose", "unit"]);
const FIELDS = { pack: "sealedPacks", loose: "loosePieces", unit: "individualUnits" };
const ROLES = new Set(["staff", "owner"]);
const clone = (value) => structuredClone(value);
const fail = (code, message = code) => ({ ok: false, code, message });
const integer = (value) => Number.isSafeInteger(value) ? value : null;
function cents(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Number.isSafeInteger(Math.round(value * 100)) ? Math.round(value * 100) : null;
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const parsed = Number(whole);
  return Number.isSafeInteger(parsed) && parsed <= Number.MAX_SAFE_INTEGER ? parsed * 100 + Number(fraction.padEnd(2, "0")) : null;
}
const money = (value) => `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
const field = (unit) => FIELDS[unit] || null;

function authorized(context, actorId) {
  const actor = context?.actor;
  if (!actor?.userId) return fail("not_authenticated", "Authentication is required.");
  if (actor.active !== true || !ROLES.has(actor.role)) return fail("not_authorized", "Active staff authorization is required.");
  if (actorId !== undefined && actorId !== actor.userId) return fail("forged_actor", "Actor identity is server-authoritative.");
  return { ok: true, actor };
}

function serverTime(context) {
  return typeof context?.now === "string" && !Number.isNaN(Date.parse(context.now)) ? context.now : null;
}

function operation(value) {
  return typeof value === "string" && value.trim() && value.length <= 128 ? value.trim().toLowerCase() : null;
}

function stockRecord(state, productId) {
  const current = state.inventory[productId] || {};
  return {
    sealedPacks: integer(current.sealedPacks) ?? 0,
    loosePieces: integer(current.loosePieces) ?? 0,
    individualUnits: integer(current.individualUnits) ?? 0,
    confirmed: current.confirmed === true,
  };
}

function returnFingerprint(request) {
  return JSON.stringify({
    saleId: request.saleId,
    lines: request.lines.map((line) => ({ saleLineId: line.saleLineId ?? null, saleLineIndex: line.saleLineIndex ?? null, quantity: line.quantity, sellingUnit: line.sellingUnit ?? null, condition: line.condition })),
    refundMethod: request.refundMethod || "cash", registerSessionId: request.registerSessionId || null, reason: String(request.reason || ""),
  });
}

function priorReturns(state, saleId) {
  return state.returns.filter((entry) => entry && entry.saleId === saleId);
}

function lineKey(line, index) {
  return line.saleLineId || String(line.saleLineIndex ?? index);
}

function saleLineId(line, index) {
  return line.id || `line-${index + 1}`;
}

function priorForLine(returns, key, index) {
  return returns.flatMap((entry) => entry.lines || []).filter((line) => String(line.saleLineId ?? line.saleLineIndex) === String(key) || line.saleLineIndex === index);
}

function historicalLineTotal(line) {
  if (integer(line.lineTotalCents) !== null) return line.lineTotalCents;
  const total = cents(line.lineTotal ?? line.finalLineTotal ?? line.actualLineTotal);
  return total;
}

function historicalUnitPrice(line, soldQuantity, totalCents) {
  if (integer(line.unitPriceCents) !== null) return line.unitPriceCents;
  const value = cents(line.actualUnitPrice ?? line.effectiveUnitPrice ?? line.unitPrice);
  return value ?? (soldQuantity > 0 && totalCents !== null && totalCents % soldQuantity === 0 ? totalCents / soldQuantity : null);
}

function restoreCost(state, productId, sellingUnit, quantity, unitCostCents) {
  if (unitCostCents === null) return { known: false, valueCents: null };
  const key = `${productId}:${sellingUnit}`;
  const current = state.costPools[key] || { quantity: 0, knownQuantity: 0, weightedCostCents: null };
  const currentQty = integer(current.quantity) ?? 0;
  const knownQty = integer(current.knownQuantity) ?? 0;
  const nextKnown = knownQty + quantity;
  const nextWeighted = current.weightedCostCents === null || knownQty === 0
    ? unitCostCents
    : Math.round(((current.weightedCostCents * knownQty) + (unitCostCents * quantity)) / nextKnown);
  state.costPools[key] = { quantity: currentQty + quantity, knownQuantity: nextKnown, weightedCostCents: nextWeighted };
  return { known: true, valueCents: unitCostCents * quantity };
}

/**
 * Atomic synthetic return/refund transition. It consumes immutable sale
 * snapshots, aggregates requested lines before validating them, and returns
 * an untouched input state on every rejection.
 */
export function executeTrustedReturn(state, request = {}, context = {}) {
  const next = clone(state);
  const auth = authorized(context, request.actorId);
  if (!auth.ok) return auth;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context);
  const op = operation(request.operationId);
  if (!at || !op) return fail(!at ? "invalid_server_time" : "invalid_operation_id");
  if (!request.saleId || !Array.isArray(request.lines) || request.lines.length === 0) return fail("invalid_return_request");
  if (!String(request.reason || "").trim()) return fail("return_reason_required");
  const previous = next.operations[op];
  const fingerprint = returnFingerprint(request);
  if (previous) {
    if (previous.actorId !== auth.actor.userId) return fail("operation_not_available");
    if (previous.fingerprint !== fingerprint) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", result: clone(previous.result), nextState: next };
  }
  const sale = next.sales.find((entry) => entry && entry.id === request.saleId);
  if (!sale || !Array.isArray(sale.lines)) return fail("sale_not_found");
  const prior = priorReturns(next, sale.id);
  const grouped = new Map();
  for (const input of request.lines) {
    const index = integer(input.saleLineIndex);
    const source = index !== null ? sale.lines[index] : sale.lines.find((line, lineIndex) => saleLineId(line, lineIndex) === input.saleLineId);
    if (!source) return fail("sale_line_not_found");
    const resolvedIndex = index !== null ? index : sale.lines.indexOf(source);
    const key = lineKey(input, resolvedIndex);
    const quantity = integer(input.quantity);
    const unit = input.sellingUnit || source.sellingUnit;
    if (quantity === null || quantity < 1 || !UNITS.has(unit) || !RETURN_CONDITIONS[input.condition]) return fail("invalid_return_line");
    if (unit !== source.sellingUnit) return fail("selling_unit_mismatch");
    const existing = grouped.get(key) || { source, index: resolvedIndex, quantity: 0, condition: input.condition };
    if (existing.condition !== input.condition) return fail("conflicting_return_condition");
    existing.quantity += quantity;
    grouped.set(key, existing);
  }
  let refundCents = 0;
  const returnLines = [];
  const movementIds = [];
  const costRestorations = [];
  const requestedPrior = new Map();
  for (const [key, item] of grouped) {
    const soldQuantity = integer(item.source.quantity ?? item.source.qty);
    const total = historicalLineTotal(item.source);
    if (soldQuantity === null || soldQuantity < 1 || total === null) return fail("historical_sale_snapshot_unavailable");
    const historicalUnit = historicalUnitPrice(item.source, soldQuantity, total);
    if (historicalUnit === null) return fail("historical_sale_price_unavailable");
    const earlier = priorForLine(prior, key, item.index);
    const alreadyReturned = earlier.reduce((sum, line) => sum + (integer(line.quantity) || 0), 0);
    const alreadyRefunded = earlier.reduce((sum, line) => sum + (integer(line.refundCents) || cents(line.refundAmount) || 0), 0);
    if (item.quantity > soldQuantity - alreadyReturned) return fail("return_quantity_exceeded");
    const remainingAfter = soldQuantity - alreadyReturned - item.quantity;
    const refund = remainingAfter === 0 ? total - alreadyRefunded : Math.min(total - alreadyRefunded, Math.round((total * item.quantity) / soldQuantity));
    if (refund < 0) return fail("refund_exceeded");
    requestedPrior.set(key, { ...item, soldQuantity, total, historicalUnit, alreadyReturned, alreadyRefunded, refund });
    refundCents += refund;
  }
  const saleTotal = cents(sale.total) ?? next.sales.find((entry) => entry.id === sale.id)?.lines.reduce((sum, line) => sum + (historicalLineTotal(line) || 0), 0);
  const priorSaleRefund = prior.reduce((sum, entry) => sum + (cents(entry.refundAmount) || 0), 0);
  if (saleTotal !== null && priorSaleRefund + refundCents > saleTotal) return fail("sale_refund_exceeded");
  const refundMethod = request.refundMethod || "cash";
  if (!["cash", "bank", "original_method"].includes(refundMethod)) return fail("invalid_refund_method");
  if (refundMethod === "cash") {
    if (!request.registerSessionId || next.registerSessions[request.registerSessionId]?.status !== "open") return fail("invalid_register_session");
    const session = next.registerSessions[request.registerSessionId];
    if (integer(session.balanceCents) !== null && session.balanceCents < refundCents) return fail("insufficient_register_cash");
  }
  const originalInventory = clone(next.inventory);
  for (const [key, item] of requestedPrior) {
    const { source, index, quantity, condition, refund } = item;
    const productId = source.productId || source.itemId;
    const unit = source.sellingUnit;
    let movementId = null;
    let restoration = { known: false, valueCents: null };
    if (RETURN_CONDITIONS[condition].resellable) {
      const before = stockRecord(next, productId);
      const after = { ...before, [field(unit)]: before[field(unit)] + quantity };
      movementId = `return-movement-${op}-${index}`;
      next.inventory[productId] = after;
      next.movements.push({ id: movementId, operationId: op, type: `return_${unit}`, productId, sellingUnit: unit, quantity, previousState: before, resultingState: after, actorId: auth.actor.userId, recordedAt: at, reason: request.reason });
      restoration = restoreCost(next, productId, unit, quantity, integer(source.unitCostCents) === null ? null : source.unitCostCents);
      costRestorations.push({ productId, sellingUnit: unit, quantity, known: restoration.known, valueCents: restoration.valueCents });
    }
    movementIds.push(movementId);
    returnLines.push({ saleLineId: saleLineId(source, index), saleLineIndex: index, productId, productName: source.productName || source.name || productId, sellingUnit: unit, quantity, condition, historicalEffectiveUnitPriceCents: item.historicalUnit, refundCents: refund, refundAmount: money(refund), historicalUnitCostCents: source.unitCostCents ?? null, inventoryRestored: Boolean(movementId), movementId });
  }
  const record = { id: `return-${op}`, operationId: op, saleId: sale.id, lines: returnLines, refundCents, refundAmount: money(refundCents), refundMethod, reason: String(request.reason), actorId: auth.actor.userId, recordedAt: at, inventoryMovementIds: movementIds, costRestorations };
  next.returns.push(record);
  if (refundMethod === "cash") {
    const session = next.registerSessions[request.registerSessionId];
    if (integer(session.balanceCents) !== null) session.balanceCents -= refundCents;
    next.cashMovements.push({ id: `cash-${op}`, operationId: op, sessionId: request.registerSessionId, type: "cash_refund", amountCents: refundCents, signedAmountCents: -refundCents, sourceId: record.id, actorId: auth.actor.userId, recordedAt: at });
  }
  next.audit.push({ operationId: op, kind: "return", saleId: sale.id, actorId: auth.actor.userId, recordedAt: at, reason: String(request.reason) });
  const result = { record, refundAmount: record.refundAmount, inventory: clone(next.inventory), cashMovement: refundMethod === "cash" ? next.cashMovements.at(-1) : null };
  next.operations[op] = { kind: "return", actorId: auth.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next, originalInventory };
}

export { trustedTransactionTestBoundary };
