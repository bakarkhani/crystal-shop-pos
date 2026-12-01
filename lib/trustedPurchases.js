// Pure Phase 8C.2 supplier purchase/payment contracts.
// No persistence, browser storage, network or operational database path.

const ROLES = new Set(["staff", "owner"]);
const UNITS = new Set(["pack", "loose", "unit"]);
const FIELDS = { pack: "sealedPacks", loose: "loosePieces", unit: "individualUnits" };
const PAYMENT_METHODS = new Set(["cash", "bank", "transfer"]);
const clone = (value) => structuredClone(value);
const fail = (code, message = code) => ({ ok: false, code, message });
const integer = (value) => Number.isSafeInteger(value) ? value : null;
function cents(value) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "number" && Number.isFinite(value)) return Number.isSafeInteger(Math.round(value * 100)) ? Math.round(value * 100) : null;
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split("."); const n = Number(whole);
  return Number.isSafeInteger(n) && n <= Number.MAX_SAFE_INTEGER ? n * 100 + Number(fraction.padEnd(2, "0")) : null;
}
const money = (n) => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`;
const field = (unit) => FIELDS[unit] || null;
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

function auth(context, actorId, ownerOnly = false) {
  const actor = context?.actor;
  if (!actor?.userId) return fail("not_authenticated");
  if (actor.active !== true || !ROLES.has(actor.role)) return fail("not_authorized");
  if (ownerOnly && actor.role !== "owner") return fail("owner_authorization_required");
  if (actorId !== undefined && actorId !== actor.userId) return fail("forged_actor");
  return { ok: true, actor };
}
function serverTime(context) { return typeof context?.now === "string" && !Number.isNaN(Date.parse(context.now)) ? context.now : null; }
function opId(value) { return typeof value === "string" && value.trim() && value.length <= 128 ? value.trim().toLowerCase() : null; }
function status(total, paid) { return paid <= 0 ? "unpaid" : paid >= total ? "fully_paid" : "partially_paid"; }
function register(state, sessionId) { return sessionId ? state.registerSessions[sessionId] : null; }
function inventoryRecord(state, productId) { const row = state.inventory[productId] || {}; return { sealedPacks: integer(row.sealedPacks) ?? 0, loosePieces: integer(row.loosePieces) ?? 0, individualUnits: integer(row.individualUnits) ?? 0, confirmed: row.confirmed === true }; }

function lineFingerprint(line) {
  return { productId: line.productId, sellingUnit: line.sellingUnit, quantity: line.quantity, unitCostCents: line.unitCostCents ?? null, lineCostCents: line.lineCostCents ?? null };
}
function purchaseFingerprint(request) {
  return JSON.stringify({ supplierId: request.supplierId, invoiceReference: request.invoiceReference || "", lines: request.lines.map(lineFingerprint), discountCents: request.discountCents ?? 0, chargesCents: request.chargesCents ?? 0, amountPaidCents: request.amountPaidCents ?? 0, paymentMethod: request.paymentMethod || "bank", dueDate: request.dueDate || null });
}
function paymentFingerprint(request) { return JSON.stringify({ purchaseId: request.purchaseId, amountCents: request.amountCents, paymentMethod: request.paymentMethod || "bank", registerSessionId: request.registerSessionId || null }); }

function supplierSnapshot(supplier) { return { id: supplier.id, name: supplier.name, reference: supplier.reference || "" }; }

/** Supplier records are append-only in the financial history; archival is non-destructive. */
export function createTrustedSupplier(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context); const op = opId(request.operationId);
  if (!at || !op || !String(request.name || "").trim()) return fail(!at ? "invalid_server_time" : "invalid_supplier_request");
  const prior = next.operations[op]; const fingerprint = JSON.stringify({ kind: "supplier", name: String(request.name).trim(), reference: request.reference || "" });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const id = request.supplierId || `supplier-${op}`;
  if (next.suppliers[id]) return fail("supplier_id_conflict");
  const supplier = { id, name: String(request.name).trim(), reference: String(request.reference || ""), active: true, createdAt: at, actorId: actor.actor.userId };
  next.suppliers[id] = supplier; next.audit.push({ operationId: op, kind: "supplier", actorId: actor.actor.userId, recordedAt: at });
  const result = { supplier }; next.operations[op] = { kind: "supplier", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function archiveTrustedSupplier(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context); const op = opId(request.operationId); const supplier = next.suppliers[request.supplierId];
  if (!at || !op || !supplier) return fail(!at ? "invalid_server_time" : "supplier_not_found");
  const changed = { ...supplier, active: request.archived === true ? false : true, archivedAt: request.archived === true ? at : null };
  next.suppliers[request.supplierId] = changed; next.audit.push({ operationId: op, kind: "supplier_archive", supplierId: request.supplierId, actorId: actor.actor.userId, recordedAt: at });
  return { ok: true, status: "recorded", result: { supplier: changed }, nextState: next };
}

function validateLines(state, request) {
  if (!Array.isArray(request.lines) || request.lines.length === 0) return fail("invalid_purchase_lines");
  const normalized = [];
  for (const input of request.lines) {
    const product = state.catalog[input.productId]; const quantity = integer(input.quantity); const unit = input.sellingUnit;
    if (!product || product.active !== true) return fail("invalid_product");
    if (!UNITS.has(unit) || quantity === null || quantity < 1) return fail("invalid_purchase_line");
    if (unit === "pack" && product.piecesPerPack !== undefined && (!integer(product.piecesPerPack) || product.piecesPerPack < 1)) return fail("invalid_pack_size");
    const unitCostCents = input.unitCostCents === null ? null : cents(input.unitCostCents ?? input.unitCost);
    const lineCostCents = input.lineCostCents === null ? null : cents(input.lineCostCents ?? (unitCostCents === null ? null : unitCostCents * quantity));
    if (unitCostCents !== null && unitCostCents < 0) return fail("invalid_acquisition_cost");
    if (lineCostCents === null || lineCostCents < 0 || (unitCostCents !== null && lineCostCents !== unitCostCents * quantity)) return fail("invalid_acquisition_cost");
    normalized.push({ productId: product.id, productName: product.name, productVariant: input.productVariant || product.variant || null, sellingUnit: unit, quantity, unitCostCents, lineCostCents, costKnown: unitCostCents !== null });
  }
  return { ok: true, lines: normalized };
}

function allocate(lines, discountCents, chargesCents) {
  const subtotal = lines.reduce((sum, line) => sum + line.lineCostCents, 0);
  if (!Number.isSafeInteger(discountCents) || discountCents < 0 || discountCents > subtotal) return fail("invalid_purchase_discount");
  if (!Number.isSafeInteger(chargesCents) || chargesCents < 0) return fail("invalid_acquisition_charges");
  const target = subtotal - discountCents + chargesCents; const result = []; let allocated = 0;
  lines.forEach((line, index) => {
    const amount = index === lines.length - 1 ? target - allocated : Math.round(target * line.lineCostCents / subtotal);
    allocated += amount; result.push({ ...line, allocatedLineCostCents: amount, allocatedUnitCostCents: line.costKnown ? Math.round(amount / line.quantity) : null });
  });
  return { ok: true, lines: result, subtotalCents: subtotal, totalCents: target, allocatedCents: allocated };
}

export function createTrustedPurchaseDraft(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context); const op = opId(request.operationId); const supplier = next.suppliers[request.supplierId];
  if (!at || !op || !supplier || supplier.active !== true) return fail(!at ? "invalid_server_time" : "supplier_not_found");
  const lines = validateLines(next, request); if (!lines.ok) return lines;
  const allocation = allocate(lines.lines, request.discountCents ?? 0, request.chargesCents ?? 0); if (!allocation.ok) return allocation;
  const prior = next.operations[op]; const fingerprint = purchaseFingerprint({ ...request, lines: allocation.lines });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const purchaseId = request.purchaseId || `purchase-${op}`;
  const invoice = { id: purchaseId, status: "draft", supplierId: supplier.id, supplierSnapshot: supplierSnapshot(supplier), invoiceReference: String(request.invoiceReference || ""), lines: allocation.lines, subtotalCents: allocation.subtotalCents, discountCents: request.discountCents ?? 0, chargesCents: request.chargesCents ?? 0, totalCents: allocation.totalCents, createdAt: at, actorId: actor.actor.userId };
  next.purchaseInvoices[purchaseId] = invoice; const result = { invoice }; next.operations[op] = { kind: "purchase_draft", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function modifyTrustedPurchaseDraft(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context); const invoice = next.purchaseInvoices[request.purchaseId];
  if (!at || !invoice || invoice.status !== "draft") return fail(!at ? "invalid_server_time" : "draft_not_found");
  const lines = validateLines(next, request); if (!lines.ok) return lines;
  const allocation = allocate(lines.lines, request.discountCents ?? 0, request.chargesCents ?? 0); if (!allocation.ok) return allocation;
  next.purchaseInvoices[invoice.id] = { ...invoice, lines: allocation.lines, subtotalCents: allocation.subtotalCents, discountCents: request.discountCents ?? 0, chargesCents: request.chargesCents ?? 0, totalCents: allocation.totalCents, modifiedAt: at, modifiedBy: actor.actor.userId };
  return { ok: true, status: "recorded", result: { invoice: next.purchaseInvoices[invoice.id] }, nextState: next };
}

function settlement(state, purchaseId) {
  return state.supplierPayments.filter((payment) => payment.purchaseId === purchaseId).reduce((sum, payment) => sum + payment.amountCents, 0);
}
function receiveCost(state, line) {
  const key = `${line.productId}:${line.sellingUnit}`; const pool = state.costPools[key] || { quantity: 0, knownQuantity: 0, unknownQuantity: 0, totalKnownCostCents: 0 };
  if (line.costKnown) { pool.knownQuantity += line.quantity; pool.totalKnownCostCents += line.allocatedLineCostCents; } else pool.unknownQuantity += line.quantity;
  pool.quantity = pool.knownQuantity + pool.unknownQuantity; pool.weightedAverageCostCents = pool.knownQuantity && !pool.unknownQuantity ? Math.round(pool.totalKnownCostCents / pool.knownQuantity) : null; state.costPools[key] = pool;
}

export function finalizeTrustedPurchase(state, request = {}, context = {}) {
  const next = clone(state); const invoice = next.purchaseInvoices[request.purchaseId]; const actor = auth(context, request.actorId, false);
  if (!actor.ok) return actor; const at = serverTime(context); const op = opId(request.operationId);
  if (context.dataset !== "business") return fail("deployment_unverified");
  if (!at || !op || !invoice) return fail(!at ? "invalid_server_time" : "draft_not_found");
  const prior = next.operations[op];
  if (prior) {
    const fingerprint = purchaseFingerprint({ ...request, lines: invoice.lines, supplierId: invoice.supplierId, discountCents: invoice.discountCents, chargesCents: invoice.chargesCents, amountPaidCents: request.amountPaidCents ?? request.amountPaid ?? 0 });
    if (prior.actorId !== actor.actor.userId) return fail("operation_not_available");
    if (prior.fingerprint !== fingerprint) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next };
  }
  if (invoice.status !== "draft") return fail("draft_not_found");
  const paid = cents(request.amountPaidCents ?? request.amountPaid ?? 0); if (paid === null || paid < 0 || paid > invoice.totalCents) return fail("invalid_initial_payment");
  const outstanding = invoice.totalCents - paid; if (outstanding > 0) { if (actor.actor.role !== "owner" || !validDate(request.dueDate)) return fail("owner_authorization_or_due_date_required"); }
  const method = request.paymentMethod || "bank"; if (!PAYMENT_METHODS.has(method)) return fail("invalid_payment_method");
  if (method === "cash" && paid > 0) { const session = register(next, request.registerSessionId); if (!session || session.status !== "open") return fail("invalid_register_session"); if (integer(session.balanceCents) !== null && session.balanceCents < paid) return fail("insufficient_register_cash"); }
  const fingerprint = purchaseFingerprint({ ...request, lines: invoice.lines, supplierId: invoice.supplierId, discountCents: invoice.discountCents, chargesCents: invoice.chargesCents, amountPaidCents: paid });
  for (const line of invoice.lines) {
    const before = inventoryRecord(next, line.productId); const after = { ...before, [field(line.sellingUnit)]: before[field(line.sellingUnit)] + line.quantity };
    next.inventory[line.productId] = after; receiveCost(next, line);
    next.movements.push({ id: `purchase-movement-${op}-${next.movements.length + 1}`, operationId: op, type: "stock_received", purchaseId: invoice.id, supplierId: invoice.supplierId, productId: line.productId, sellingUnit: line.sellingUnit, quantity: line.quantity, allocatedLineCostCents: line.allocatedLineCostCents, previousState: before, resultingState: after, actorId: actor.actor.userId, recordedAt: at });
  }
  const finalized = { ...invoice, status: "finalized", finalizedAt: at, finalizedBy: actor.actor.userId, amountPaidCents: paid, outstandingCents: outstanding, paymentStatus: status(invoice.totalCents, paid), dueDate: outstanding ? request.dueDate : null };
  next.purchaseInvoices[invoice.id] = finalized;
  if (paid > 0) {
    const payment = { id: `supplier-payment-${op}`, operationId: op, purchaseId: invoice.id, supplierId: invoice.supplierId, amountCents: paid, paymentMethod: method, registerSessionId: method === "cash" ? request.registerSessionId : null, actorId: actor.actor.userId, recordedAt: at };
    next.supplierPayments.push(payment);
    if (method === "cash") { const session = next.registerSessions[request.registerSessionId]; if (integer(session.balanceCents) !== null) session.balanceCents -= paid; next.cashMovements.push({ id: `cash-${op}`, operationId: op, type: "supplier_payment", purchaseId: invoice.id, sessionId: request.registerSessionId, amountCents: paid, signedAmountCents: -paid, actorId: actor.actor.userId, recordedAt: at }); }
  }
  next.audit.push({ operationId: op, kind: "purchase_finalization", purchaseId: invoice.id, actorId: actor.actor.userId, recordedAt: at });
  const result = { invoice: finalized, paidCents: paid, outstandingCents: outstanding };
  next.operations[op] = { kind: "purchase_finalization", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function recordTrustedSupplierPayment(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, false); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = serverTime(context); const op = opId(request.operationId); const invoice = next.purchaseInvoices[request.purchaseId];
  if (!at || !op || !invoice || invoice.status !== "finalized") return fail(!at ? "invalid_server_time" : "finalized_invoice_not_found");
  const prior = next.operations[op];
  if (prior) {
    const fingerprint = paymentFingerprint({ ...request, amountCents: request.amountCents ?? request.amount });
    if (prior.actorId !== actor.actor.userId) return fail("operation_not_available");
    if (prior.fingerprint !== fingerprint) return fail("operation_id_reused");
    return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next };
  }
  const value = cents(request.amountCents ?? request.amount); if (value === null || value <= 0) return fail("invalid_payment_amount");
  const paid = settlement(next, invoice.id); const outstanding = invoice.totalCents - paid; if (value > outstanding) return fail("payment_exceeds_outstanding");
  const method = request.paymentMethod || "bank"; if (!PAYMENT_METHODS.has(method)) return fail("invalid_payment_method");
  if (method === "cash") { const session = register(next, request.registerSessionId); if (!session || session.status !== "open") return fail("invalid_register_session"); if (integer(session.balanceCents) !== null && session.balanceCents < value) return fail("insufficient_register_cash"); }
  const fingerprint = paymentFingerprint({ ...request, amountCents: value });
  const payment = { id: `supplier-payment-${op}`, operationId: op, purchaseId: invoice.id, supplierId: invoice.supplierId, amountCents: value, paymentMethod: method, registerSessionId: method === "cash" ? request.registerSessionId : null, actorId: actor.actor.userId, recordedAt: at };
  next.supplierPayments.push(payment); const totalPaid = paid + value; const updated = { ...invoice, amountPaidCents: totalPaid, outstandingCents: invoice.totalCents - totalPaid, paymentStatus: status(invoice.totalCents, totalPaid), lastPaymentAt: at };
  next.purchaseInvoices[invoice.id] = updated;
  if (method === "cash") { const session = next.registerSessions[request.registerSessionId]; if (integer(session.balanceCents) !== null) session.balanceCents -= value; next.cashMovements.push({ id: `cash-${op}`, operationId: op, type: "supplier_payment", purchaseId: invoice.id, sessionId: request.registerSessionId, amountCents: value, signedAmountCents: -value, actorId: actor.actor.userId, recordedAt: at }); }
  next.audit.push({ operationId: op, kind: "supplier_payment", purchaseId: invoice.id, actorId: actor.actor.userId, recordedAt: at });
  const result = { payment, invoice: updated }; next.operations[op] = { kind: "supplier_payment", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function trustedSupplierStatement(state, supplierId) {
  const invoices = Object.values(state.purchaseInvoices).filter((invoice) => invoice.supplierId === supplierId && invoice.status === "finalized");
  const total = invoices.reduce((sum, invoice) => sum + invoice.totalCents, 0); const paid = invoices.reduce((sum, invoice) => sum + settlement(state, invoice.id), 0);
  return { invoices, totalPurchasesCents: total, totalPaidCents: paid, outstandingCents: total - paid };
}
