import { isDemoMode, isLocalOnlyMode } from "./dataMode";
const localMode = () => isDemoMode() || isLocalOnlyMode();
import { createDemoStorage } from "./demoStorage";
import { restoreCost } from "./costing";

export const RETURN_CONDITIONS = {
  unopened_resellable: "Unopened and approved for resale",
  opened_inspect: "Opened and requiring inspection",
  damaged: "Damaged",
  unsuitable: "Unsuitable for resale",
};

function integer(value) { return Number.isSafeInteger(Number(value)) ? Number(value) : null; }
function cents(value) { const n = Number(value); return Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) : null; }
function operationIdFor(prefix, operationId, index) { return `demo-${prefix}-${operationId}-${index}`; }
function stockField(unit) { return unit === "pack" ? "sealedPacks" : unit === "loose" ? "loosePieces" : "individualUnits"; }
function movementType(unit) { return unit === "pack" ? "return_pack" : unit === "loose" ? "return_loose" : "return_retail"; }
function emptyInventory(productId) { return { productId, sealedPacks: 0, loosePieces: 0, individualUnits: 0, confirmed: false, lowStockThreshold: null, lastMovementId: null, updatedAt: null }; }

export function getDemoReturns() {
  if (!localMode() || typeof window === "undefined") return [];
  try { return createDemoStorage(window.localStorage).read("returns"); } catch { return []; }
}

export function returnStatus(sale, returns = []) {
  const lines = Array.isArray(sale?.lines) ? sale.lines : [];
  let sold = 0;
  let returned = 0;
  lines.forEach((line, index) => {
    sold += integer(line.qty) || 0;
    returned += returns.filter((record) => record.saleId === sale.id).flatMap((record) => record.lines || []).filter((lineReturn) => lineReturn.saleLineIndex === index).reduce((sum, lineReturn) => sum + (integer(lineReturn.quantity) || 0), 0);
  });
  if (!sold || returned === 0) return { code: "completed", label: "Completed", returned, sold };
  if (returned >= sold) return { code: "fully_returned", label: "Fully returned", returned, sold };
  return { code: "partially_returned", label: "Partially returned", returned, sold };
}

/** Demo-only return/refund transaction. The original sale is never rewritten. */
export function createDemoReturn({ operationId, saleId, lines, actor = "demo-owner", approvingOwner = "demo-owner", reason = "", refundMethod = "cash", registerSessionId = null, requireRegisterSession = false } = {}) {
  if (!localMode()) return { ok: false, error: "Returns are available only in local-only mode." };
  if (!operationId || !saleId || !Array.isArray(lines) || !lines.length) return { ok: false, error: "A unique operation ID, sale reference and return lines are required." };
  if (!String(reason).trim()) return { ok: false, error: "A return reason is required." };
  const storage = createDemoStorage(window.localStorage);
  let outcome;
  try {
    storage.transaction((state) => {
      const existing = state.returns.find((record) => record && record.operationId === operationId);
      const fingerprint = JSON.stringify({ saleId, lines, refundMethod, reason });
      if (existing) {
        if (existing.requestFingerprint !== fingerprint) throw new Error("This return operation ID was already used with a different request.");
        outcome = { ok: true, duplicate: true, record: existing };
        return state;
      }
      const sale = state.sales.find((record) => record && record.id === saleId);
      if (!sale) throw new Error("Original sale was not found.");
      const prior = state.returns.filter((record) => record.saleId === saleId);
      const inventory = state.inventory.map((row) => ({ ...row }));
      const movements = state.movements.slice();
      let costPools = state.costPools.slice();
      const returnedByLine = new Map();
      prior.forEach((record) => (record.lines || []).forEach((line) => returnedByLine.set(line.saleLineIndex, (returnedByLine.get(line.saleLineIndex) || 0) + (integer(line.quantity) || 0))));
      const byProduct = new Map(inventory.map((row) => [row.productId, row]));
      const returnLines = [];
      const movementIds = [];
      let refundCents = 0;
      lines.forEach((request, index) => {
        const saleLineIndex = integer(request.saleLineIndex);
        const source = saleLineIndex === null ? null : sale.lines?.[saleLineIndex];
        const quantity = integer(request.quantity);
        const condition = request.condition;
        if (!source || quantity === null || quantity < 1 || !RETURN_CONDITIONS[condition]) throw new Error("Return line, quantity or condition is invalid.");
        const soldQuantity = integer(source.qty);
        const alreadyReturned = returnedByLine.get(saleLineIndex) || 0;
        if (soldQuantity === null || quantity > soldQuantity - alreadyReturned) throw new Error("Return quantity exceeds the remaining eligible quantity.");
        const originalLineCents = cents(source.lineTotal ?? (Number(source.actualUnitPrice ?? source.unitPrice) * soldQuantity));
        if (originalLineCents === null) throw new Error("Historical sale price is unavailable for this line.");
        const refund = quantity === soldQuantity - alreadyReturned ? originalLineCents - prior.filter((record) => record.saleId === saleId).flatMap((record) => record.lines || []).filter((line) => line.saleLineIndex === saleLineIndex).reduce((sum, line) => sum + (cents(line.refundAmount) || 0), 0) : Math.round((originalLineCents * quantity) / soldQuantity);
        refundCents += refund;
        const productId = source.productId || source.itemId;
        const unit = source.sellingUnit || "unit";
        let movementId = null;
        let costReversal = null;
        if (condition === "unopened_resellable") {
          const current = byProduct.get(productId) || emptyInventory(productId);
          const before = { sealedPacks: current.sealedPacks || 0, loosePieces: current.loosePieces || 0, individualUnits: current.individualUnits || 0 };
          const field = stockField(unit);
          const after = { ...before, [field]: before[field] + quantity };
          movementId = operationIdFor("return-movement", operationId, index);
          movements.push({ id: movementId, operationId, type: movementType(unit), productId, productName: source.name, size: source.size, packType: source.packType, sellingUnit: unit, quantity, sealedPacksChange: after.sealedPacks - before.sealedPacks, loosePiecesChange: after.loosePieces - before.loosePieces, individualUnitsChange: after.individualUnits - before.individualUnits, previousState: before, resultingState: after, reason, actor, recordedAt: new Date().toISOString() });
          byProduct.set(productId, { ...current, ...after, confirmed: true, lastMovementId: movementId, updatedAt: new Date().toISOString() });
          const historicalCost = source.costSnapshot ?? (source.cogsComplete && source.cogsAmount !== null && soldQuantity ? source.cogsAmount / soldQuantity : null);
          const restored = restoreCost(costPools, { productId, sellingUnit: unit, quantity, unitCost: historicalCost });
          if (restored.ok) { costPools = restored.pools; costReversal = historicalCost === null ? null : Math.round(historicalCost * quantity * 100) / 100; }
        }
        movementIds.push(movementId);
        returnLines.push({ saleLineIndex, productId, name: source.name, size: source.size, sellingUnit: unit, quantity, originalEffectiveUnitPrice: source.actualUnitPrice ?? source.unitPrice ?? null, refundAmount: refund / 100, costReversalAmount: costReversal, condition, reason, movementId });
      });
      const record = { id: `demo-return-${operationId}`, operationId, requestFingerprint: fingerprint, saleId, lines: returnLines, refundAmount: refundCents / 100, refundMethod, reason, actor, approvingOwner, simulated: true, inventoryMovementIds: movementIds, recordedAt: new Date().toISOString() };
      if (refundMethod === "cash" && requireRegisterSession && !registerSessionId) throw new Error("Open a cash register session before recording a cash refund.");
      if (refundMethod === "cash" && registerSessionId) {
        const session = state.registerSessions.find((entry) => entry.id === registerSessionId && entry.status === "open");
        if (!session) throw new Error("The selected cash register session is not open.");
        state.cashMovements.push({ id: `demo-cash-${operationId}`, operationId, sessionId: registerSessionId, registerId: session.registerId, type: "cash_refund", amount: refundCents / 100, signedAmount: -(refundCents / 100), sourceId: record.id, reason: "Cash refund", actor, recordedAt: new Date().toISOString() });
      }
      state.inventory = [...byProduct.values()];
      state.movements = movements;
      state.costPools = costPools;
      state.returns.push(record);
      outcome = { ok: true, duplicate: false, record };
      return state;
    });
    return outcome;
  } catch (error) { return { ok: false, error: error?.message || "Return could not be saved. No refund or stock change was recorded." }; }
}
