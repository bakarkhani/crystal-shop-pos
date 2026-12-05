import { isDemoMode, isLocalOnlyMode } from "./dataMode";
import { createDemoStorage } from "./demoStorage";
import { normalizeItem } from "./store";
import { calculateDiscountedCheckout } from "./pricing";
import { consumeCost } from "./costing";

function integer(value) { return Number.isSafeInteger(Number(value)) ? Number(value) : null; }
function money(value) { const n = Number(value); return Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) / 100 : null; }
function operationFingerprint(input) {
  return JSON.stringify({
    lines: input.lines.map((line) => ({ productId: line.productId || line.itemId, sellingUnit: line.sellingUnit, qty: line.qty, negotiatedUnitPrice: line.negotiatedUnitPrice ?? null, discountType: line.discountType || "none", discountValue: line.discountValue ?? 0 })),
    billDiscountType: input.billDiscountType || "none", billDiscountValue: input.billDiscountValue ?? 0, amountReceived: input.amountReceived, paymentMethod: input.paymentMethod || "cash", registerSessionId: input.registerSessionId || null,
  });
}
function baseInventory(productId) { return { productId, sealedPacks: 0, loosePieces: 0, individualUnits: 0, confirmed: false, lowStockThreshold: null, lastMovementId: null, updatedAt: null }; }
function movementId(operationId, index) { return `demo-movement-${operationId}-${index}`; }

function unitPrice(product, sellingUnit) {
  if (sellingUnit === "pack") return product.regularPackPrice ?? product.price;
  if (sellingUnit === "loose") return product.regularLoosePrice;
  if (sellingUnit === "unit") return product.price;
  return null;
}
function minimumPrice(product, sellingUnit) {
  return sellingUnit === "pack" ? product.minimumPackPrice : sellingUnit === "loose" ? product.minimumLoosePrice : null;
}
function stockField(sellingUnit) { return sellingUnit === "pack" ? "sealedPacks" : sellingUnit === "loose" ? "loosePieces" : "individualUnits"; }

/**
 * Completes a synthetic/demo sale and its inventory movements in one demo
 * document write. Business-mode mutation is deliberately refused until a
 * trusted server transaction exists.
 */
export function completeDemoCheckout({ operationId, lines, billDiscountType = "none", billDiscountValue = 0, amountReceived, paymentMethod = "cash", registerSessionId = null, requireRegisterSession = false, actor = "demo-owner", ownerApproved = false, approvalReason = "" } = {}) {
  if (!isDemoMode() && !isLocalOnlyMode()) return { ok: false, error: "Local checkout is unavailable outside the local-only application." };
  if (!operationId || typeof operationId !== "string" || !Array.isArray(lines) || !lines.length) return { ok: false, error: "A unique operation ID and at least one cart line are required." };
  const received = money(amountReceived);
  if (received === null) return { ok: false, error: "Amount received is not valid." };
  const storage = createDemoStorage(window.localStorage);
  let outcome;
  try {
    storage.transaction((state) => {
      const existing = state.sales.find((sale) => sale && sale.operationId === operationId);
      const fingerprint = operationFingerprint({ lines, billDiscountType, billDiscountValue, amountReceived: received, paymentMethod, registerSessionId });
      if (existing) {
        if (existing.requestFingerprint !== fingerprint) throw new Error("This operation ID was already used with a different checkout.");
        outcome = { ok: true, duplicate: true, record: existing };
        return state;
      }
      const items = state.items.map(normalizeItem).filter(Boolean);
      const byId = new Map(items.map((item) => [item.id, item]));
      const prepared = lines.map((line) => {
        const product = byId.get(line.productId || line.itemId);
        const sellingUnit = line.sellingUnit;
        const qty = integer(line.qty);
        if (!product || product.active !== true || product.pendingReview || product.price === null) throw new Error("One or more products are inactive, unresolved or missing a valid price.");
        if (!["pack", "loose", "unit"].includes(sellingUnit) || qty === null || qty < 1) throw new Error("Selling unit and quantity are invalid.");
        const regular = unitPrice(product, sellingUnit);
        if (regular === null) throw new Error(`No approved ${sellingUnit} price is configured for ${product.name}.`);
        return { product, sellingUnit, qty, regular, minimum: minimumPrice(product, sellingUnit), line };
      });
      const priced = calculateDiscountedCheckout(prepared.map(({ product, sellingUnit, qty, regular, minimum, line }) => ({
        itemId: product.id, qty, unitPrice: regular, minimumUnitPrice: minimum, unitCost: sellingUnit === "loose" ? undefined : product.cost, negotiatedUnitPrice: line.negotiatedUnitPrice, discountType: line.discountType, discountValue: line.discountValue, authorizedDiscountPercent: product.authorizedDiscountPercent, authorizedDiscountAmount: product.authorizedDiscountAmount,
      })), { billDiscountType, billDiscountValue, actorRole: "staff", ownerApproved });
      if (!priced.ok) throw new Error(priced.reason);
      const hasDiscount = priced.discountTotal > 0;
      const exceptional = priced.lines.some((line) => line.needsOwner || line.belowMinimum || line.belowCost);
      if ((exceptional || (hasDiscount && ownerApproved)) && !String(approvalReason).trim()) throw new Error("An exceptional discount reason is required.");
      if (priced.lines.some((line, index) => prepared[index].minimum !== null && line.finalLineTotal / prepared[index].qty < prepared[index].minimum) && !ownerApproved) throw new Error("The final price is below an authorized minimum.");
      if (received < priced.total) throw new Error(`Payment is Rs. ${Math.round((priced.total - received) * 100) / 100} short. Credit sales are disabled.`);
      if (paymentMethod === "cash" && requireRegisterSession && !registerSessionId) throw new Error("Open a cash register session before confirming a cash sale.");
      if (paymentMethod === "cash" && registerSessionId) {
        const session = state.registerSessions.find((entry) => entry.id === registerSessionId && entry.status === "open");
        if (!session) throw new Error("The selected cash register session is not open.");
      }
      const inventory = state.inventory.map((row) => ({ ...row }));
      const movements = state.movements.slice();
      let costPools = state.costPools.slice();
      const requirements = new Map();
      prepared.forEach(({ product, sellingUnit, qty }) => { const key = `${product.id}::${sellingUnit}`; requirements.set(key, (requirements.get(key) || 0) + qty); });
      for (const [key, required] of requirements) {
        const [productId, sellingUnit] = key.split("::");
        const record = inventory.find((row) => row && row.productId === productId) || baseInventory(productId);
        const field = stockField(sellingUnit);
        if (record.confirmed !== true || integer(record[field]) === null || record[field] < required) throw new Error(`Insufficient confirmed ${sellingUnit} stock. Open a sealed pack explicitly if loose stock is needed.`);
      }
      const movementIds = [];
      const costResults = [];
      const nextInventory = new Map(inventory.map((row) => [row.productId, row]));
      prepared.forEach(({ product, sellingUnit, qty }, index) => {
        const field = stockField(sellingUnit);
        const record = nextInventory.get(product.id) || baseInventory(product.id);
        const before = { sealedPacks: record.sealedPacks || 0, loosePieces: record.loosePieces || 0, individualUnits: record.individualUnits || 0 };
        const after = { ...before, [field]: before[field] - qty };
        const id = movementId(operationId, index);
        movementIds.push(id);
        movements.push({ id, operationId, type: sellingUnit === "pack" ? "pack_sale" : sellingUnit === "loose" ? "loose_sale" : "retail_sale", productId: product.id, productName: product.name, productFamily: product.productFamily, brand: product.brand, category: product.category, size: product.size, diaperStyle: product.diaperStyle, packType: product.packType, sellingUnit, quantity: qty, piecesPerPack: product.piecesPerPack, sealedPacksChange: after.sealedPacks - before.sealedPacks, loosePiecesChange: after.loosePieces - before.loosePieces, individualUnitsChange: after.individualUnits - before.individualUnits, previousState: before, resultingState: after, reason: "Demo sale", actor, recordedAt: new Date().toISOString() });
        nextInventory.set(product.id, { ...record, ...after, confirmed: true, lastMovementId: id, updatedAt: new Date().toISOString() });
        const cost = consumeCost(costPools, { productId: product.id, sellingUnit, quantity: qty });
        if (cost.ok) { costPools = cost.pools; costResults[index] = cost; } else costResults[index] = { cogs: null, cogsComplete: false, costPerUnit: null };
      });
      const saleLines = priced.lines.map((line, index) => { const source = prepared[index]; const cost = costResults[index] || { cogs: null, cogsComplete: false, costPerUnit: null }; return { productId: source.product.id, name: source.product.name, brand: source.product.brand, category: source.product.category, productFamily: source.product.productFamily, size: source.product.size, packType: source.product.packType, sellingUnit: source.sellingUnit, qty: source.qty, piecesPerPack: source.product.piecesPerPack, regularUnitPrice: line.originalUnitPrice, actualUnitPrice: line.finalLineTotal / source.qty, originalSubtotal: line.originalSubtotal, lineDiscount: line.discountAmount, billDiscount: line.billDiscountAmount, lineTotal: line.finalLineTotal, costSnapshot: cost.costPerUnit, cogsAmount: cost.cogs, cogsComplete: cost.cogsComplete === true, movementId: movementIds[index] }; });
      const totalCogs = saleLines.every((line) => line.cogsComplete) ? saleLines.reduce((sum, line) => sum + line.cogsAmount, 0) : null;
      const record = { ...(isDemoMode() ? { demo: true } : { localOnly: true }), id: `${isDemoMode() ? "demo" : "local"}-sale-${operationId}`, operationId, requestFingerprint: fingerprint, dateISO: new Date().toISOString(), lines: saleLines, grossTotal: priced.grossTotal, totalDiscount: priced.discountTotal, total: priced.total, amountReceived: received, change: Math.round((received - priced.total) * 100) / 100, paymentMethod, registerSessionId, actor, approvalReason: String(approvalReason || ""), totalCogs, cogsComplete: totalCogs !== null, grossProfit: totalCogs === null ? null : Math.round((priced.total - totalCogs) * 100) / 100, inventoryMovementIds: movementIds, synced: false };
      state.inventory = [...nextInventory.values()];
      state.movements = movements;
      state.costPools = costPools;
      if (paymentMethod === "cash" && registerSessionId) state.cashMovements.push({ id: `demo-cash-${operationId}`, operationId, sessionId: registerSessionId, registerId: state.registerSessions.find((entry) => entry.id === registerSessionId)?.registerId || "main", type: "cash_sale", amount: priced.total, signedAmount: priced.total, sourceId: record.id, reason: "Cash sale", actor, recordedAt: new Date().toISOString() });
      state.sales.unshift(record);
      outcome = { ok: true, duplicate: false, record };
      return state;
    });
    return outcome;
  } catch (error) {
    return { ok: false, error: error?.message || "Checkout could not be saved. No demo sale or stock change was recorded." };
  }
}
