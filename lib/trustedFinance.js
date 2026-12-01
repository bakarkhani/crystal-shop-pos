// Pure Phase 8C.3 expense, cash-register and reconciliation contracts.
// No browser storage, network, Supabase or operational write path.

export const DEFAULT_TRUSTED_EXPENSE_CATEGORIES = Object.freeze([
  "Rent", "Electricity and utilities", "Salaries", "Transportation", "Packaging",
  "Maintenance", "Marketing", "Payment processing charges", "Miscellaneous",
]);

const ROLES = new Set(["staff", "owner"]);
const PAYMENT_METHODS = new Set(["cash", "bank", "digital"]);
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
const timestamp = (context) => typeof context?.now === "string" && !Number.isNaN(Date.parse(context.now)) ? context.now : null;
const opId = (value) => typeof value === "string" && value.trim() && value.length <= 128 ? value.trim().toLowerCase() : null;

function auth(context, actorId, ownerOnly = false) {
  const actor = context?.actor;
  if (!actor?.userId) return fail("not_authenticated");
  if (actor.active !== true || !ROLES.has(actor.role)) return fail("not_authorized");
  if (ownerOnly && actor.role !== "owner") return fail("owner_authorization_required");
  if (actorId !== undefined && actorId !== actor.userId) return fail("forged_actor");
  return { ok: true, actor };
}
function session(state, id) { return id ? state.registerSessions[id] : null; }
function category(state, id) { return state.expenseCategories[id] || null; }
function cashFingerprint(request) { return JSON.stringify({ kind: request.kind, sessionId: request.sessionId, amountCents: request.amountCents, reason: request.reason || "", sourceId: request.sourceId || null }); }

function addAudit(next, operationId, kind, actorId, at, extra = {}) { next.audit.push({ operationId, kind, actorId, recordedAt: at, ...extra }); }

export function createTrustedExpenseCategory(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const name = String(request.name || "").trim();
  if (!at || !op || !name || name.length > 120) return fail(!at ? "invalid_server_time" : "invalid_category");
  if (Object.values(next.expenseCategories).some((entry) => entry.active !== false && entry.name.toLowerCase() === name.toLowerCase())) return fail("duplicate_category");
  const prior = next.operations[op]; const fingerprint = JSON.stringify({ kind: "expense_category", name });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const id = request.categoryId || `expense-category-${op}`; if (next.expenseCategories[id]) return fail("category_id_conflict");
  const result = { category: { id, name, active: true, createdAt: at, actorId: actor.actor.userId } }; next.expenseCategories[id] = result.category; addAudit(next, op, "expense_category", actor.actor.userId, at); next.operations[op] = { kind: "expense_category", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function archiveTrustedExpenseCategory(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const existing = category(next, request.categoryId);
  if (!at || !op || !existing) return fail(!at ? "invalid_server_time" : "category_not_found");
  const updated = { ...existing, active: request.archived === true ? false : true, archivedAt: request.archived === true ? at : null };
  next.expenseCategories[existing.id] = updated; addAudit(next, op, "expense_category_archive", actor.actor.userId, at, { categoryId: existing.id });
  return { ok: true, status: "recorded", result: { category: updated }, nextState: next };
}

export function openTrustedRegister(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, false); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const amount = cents(request.openingCashCents ?? request.openingCash); const registerId = String(request.registerId || "main");
  if (!at || !op || amount === null || amount < 0) return fail(!at ? "invalid_server_time" : "invalid_opening_cash");
  if (Object.values(next.registerSessions).some((entry) => entry.registerId === registerId && entry.status === "open")) return fail("active_register_session_exists");
  const prior = next.operations[op]; const fingerprint = JSON.stringify({ kind: "register_open", registerId, amount });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const id = request.sessionId || `register-${op}`; const opened = { id, registerId, status: "open", openingCashCents: amount, openedAt: at, openedBy: actor.actor.userId };
  next.registerSessions[id] = opened; next.cashMovements.push({ id: `cash-${op}`, operationId: op, sessionId: id, registerId, type: "opening_cash", amountCents: amount, signedAmountCents: amount, actorId: actor.actor.userId, recordedAt: at }); addAudit(next, op, "register_open", actor.actor.userId, at, { sessionId: id });
  const result = { session: opened }; next.operations[op] = { kind: "register_open", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function expectedTrustedCash(state, sessionId) {
  const current = session(state, sessionId); if (!current) return null;
  return current.openingCashCents + state.cashMovements.filter((movement) => movement.sessionId === sessionId && movement.type !== "opening_cash").reduce((sum, movement) => sum + movement.signedAmountCents, 0);
}

export function recordTrustedCashMovement(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const amount = cents(request.amountCents ?? request.amount); const current = session(next, request.sessionId);
  if (!at || !op || amount === null || amount <= 0 || !current || current.status !== "open") return fail(!at ? "invalid_server_time" : !current || current.status !== "open" ? "invalid_register_session" : "invalid_cash_amount");
  if (!["cash_deposit", "owner_withdrawal"].includes(request.kind) || !String(request.reason || "").trim()) return fail("invalid_manual_cash_movement");
  if (request.kind === "owner_withdrawal" && expectedTrustedCash(next, current.id) < amount) return fail("insufficient_register_cash");
  const prior = next.operations[op]; const fingerprint = cashFingerprint({ ...request, amountCents: amount });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const signed = request.kind === "cash_deposit" ? amount : -amount; const movement = { id: `cash-${op}`, operationId: op, sessionId: current.id, registerId: current.registerId, type: request.kind, amountCents: amount, signedAmountCents: signed, reason: String(request.reason), actorId: actor.actor.userId, recordedAt: at };
  next.cashMovements.push(movement); addAudit(next, op, request.kind, actor.actor.userId, at, { sessionId: current.id }); const result = { movement }; next.operations[op] = { kind: request.kind, actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function recordTrustedExpense(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const amount = cents(request.amountCents ?? request.amount); const categoryRow = category(next, request.categoryId);
  if (!at || !op || amount === null || amount <= 0 || !categoryRow || categoryRow.active !== true || !String(request.description || "").trim()) return fail(!at ? "invalid_server_time" : !categoryRow || categoryRow.active !== true ? "invalid_expense_category" : "invalid_expense");
  const method = request.paymentMethod || "bank"; if (!PAYMENT_METHODS.has(method)) return fail("invalid_payment_method");
  const current = method === "cash" ? session(next, request.sessionId) : null;
  if (method === "cash" && (!current || current.status !== "open")) return fail("invalid_register_session");
  if (method === "cash" && expectedTrustedCash(next, current.id) < amount) return fail("insufficient_register_cash");
  const prior = next.operations[op]; const fingerprint = JSON.stringify({ categoryId: categoryRow.id, description: String(request.description), amount, paymentMethod: method, sessionId: request.sessionId || null, reference: request.reference || "" });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const expense = { id: `expense-${op}`, operationId: op, categoryId: categoryRow.id, categoryNameSnapshot: categoryRow.name, description: String(request.description), amountCents: amount, paymentMethod: method, sessionId: method === "cash" ? current.id : null, reference: String(request.reference || ""), actorId: actor.actor.userId, recordedAt: at };
  next.expenses.push(expense);
  if (method === "cash") next.cashMovements.push({ id: `cash-${op}`, operationId: op, sessionId: current.id, registerId: current.registerId, type: "cash_expense", amountCents: amount, signedAmountCents: -amount, sourceId: expense.id, actorId: actor.actor.userId, recordedAt: at });
  addAudit(next, op, "expense", actor.actor.userId, at, { expenseId: expense.id }); const result = { expense }; next.operations[op] = { kind: "expense", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function closeTrustedRegister(state, request = {}, context = {}) {
  const next = clone(state); const actor = auth(context, request.actorId, true); if (!actor.ok) return actor;
  if (context.dataset !== "business") return fail("deployment_unverified");
  const at = timestamp(context); const op = opId(request.operationId); const current = session(next, request.sessionId); const counted = cents(request.countedCashCents ?? request.countedCash);
  if (!at || !op || !current || current.status !== "open" || counted === null || counted < 0) return fail(!at ? "invalid_server_time" : !current || current.status !== "open" ? "invalid_register_session" : "invalid_counted_cash");
  const expected = expectedTrustedCash(next, current.id); const difference = counted - expected;
  if (difference !== 0 && !String(request.discrepancyReason || "").trim()) return fail("discrepancy_reason_required");
  const prior = next.operations[op]; const fingerprint = JSON.stringify({ sessionId: current.id, counted, discrepancyReason: request.discrepancyReason || "" });
  if (prior) { if (prior.actorId !== actor.actor.userId) return fail("operation_not_available"); if (prior.fingerprint !== fingerprint) return fail("operation_id_reused"); return { ok: true, status: "already_recorded", result: clone(prior.result), nextState: next }; }
  const closed = { ...current, status: "closed", expectedCashCents: expected, countedCashCents: counted, differenceCents: difference, discrepancyReason: String(request.discrepancyReason || ""), closedAt: at, closedBy: actor.actor.userId };
  next.registerSessions[current.id] = closed; const reconciliation = { id: `reconciliation-${op}`, operationId: op, sessionId: current.id, expectedCashCents: expected, countedCashCents: counted, differenceCents: difference, reason: closed.discrepancyReason, actorId: actor.actor.userId, recordedAt: at }; next.registerReconciliations.push(reconciliation); addAudit(next, op, "register_close", actor.actor.userId, at, { sessionId: current.id });
  const result = { session: closed, reconciliation }; next.operations[op] = { kind: "register_close", actorId: actor.actor.userId, fingerprint, result: clone(result) };
  return { ok: true, status: "recorded", result, nextState: next };
}

export function trustedFinancialSummary(state) {
  const salesTotal = state.sales.reduce((sum, sale) => sum + (cents(sale.total) || sale.totalCents || 0), 0);
  const refunds = state.returns.reduce((sum, row) => sum + (row.refundCents || cents(row.refundAmount) || 0), 0);
  const expenses = state.expenses.reduce((sum, row) => sum + row.amountCents, 0);
  const knownCogs = state.sales.reduce((sum, sale) => {
    const snapshots = sale.costSnapshots || [];
    if (snapshots.some((row) => row.unitCostCents === null)) return sum;
    return sum + snapshots.reduce((subtotal, row) => subtotal + row.unitCostCents, 0);
  }, 0);
  const incompleteCostSales = state.sales.filter((sale) => (sale.costSnapshots || []).some((row) => row.unitCostCents === null)).length;
  return { netSalesCents: salesTotal - refunds, refundsCents: refunds, operatingExpensesCents: expenses, knownCogsCents: knownCogs, incompleteCostSales, grossProfitCents: incompleteCostSales ? null : salesTotal - refunds - knownCogs, operatingProfitCents: incompleteCostSales ? null : salesTotal - refunds - knownCogs - expenses, registerCashCents: Object.values(state.registerSessions).reduce((sum, row) => sum + (row.status === "open" ? expectedTrustedCash(state, row.id) : row.countedCashCents), 0) };
}
