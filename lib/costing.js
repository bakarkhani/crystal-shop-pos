import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "./dataMode.js";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { createDemoStorage } from "./demoStorage.js";
import { getItems } from "./store.js";

function int(value) { return Number.isSafeInteger(Number(value)) ? Number(value) : null; }
function amount(value) { const n = Number(value); return Number.isFinite(n) && n >= 0 ? Math.round((n + Number.EPSILON) * 100) / 100 : null; }
export function poolKey(productId, sellingUnit) { return `${productId}::${sellingUnit}`; }
export function normalizePool(raw) {
  if (!raw || !raw.productId || !raw.sellingUnit) return null;
  const quantity = int(raw.quantity); const knownQuantity = int(raw.knownQuantity); const unknownQuantity = int(raw.unknownQuantity); const totalKnownCost = amount(raw.totalKnownCost);
  if ([quantity, knownQuantity, unknownQuantity].some((v) => v === null || v < 0) || totalKnownCost === null) return null;
  return { ...raw, productId: String(raw.productId), sellingUnit: String(raw.sellingUnit), quantity, knownQuantity, unknownQuantity, totalKnownCost, costComplete: unknownQuantity === 0 && knownQuantity === quantity, weightedAverageCost: knownQuantity > 0 && unknownQuantity === 0 ? amount(totalKnownCost / knownQuantity) : null };
}
function poolFor(pools, productId, sellingUnit) { return pools.find((pool) => poolKey(pool.productId, pool.sellingUnit) === poolKey(productId, sellingUnit)) || { productId, sellingUnit, quantity: 0, knownQuantity: 0, unknownQuantity: 0, totalKnownCost: 0 }; }
function withDerived(pool, updatedAt = new Date().toISOString()) { return { ...pool, quantity: pool.knownQuantity + pool.unknownQuantity, totalKnownCost: Math.round(pool.totalKnownCost * 100) / 100, costComplete: pool.unknownQuantity === 0 && pool.knownQuantity === pool.quantity, weightedAverageCost: pool.knownQuantity > 0 && pool.unknownQuantity === 0 ? Math.round((pool.totalKnownCost / pool.knownQuantity + Number.EPSILON) * 100) / 100 : null, updatedAt }; }

export function addCost(pools, { productId, sellingUnit, quantity, unitCost = null, totalCost = null } = {}) {
  const qty = int(quantity); if (!productId || !sellingUnit || qty === null || qty < 1) return { ok: false, error: "Cost quantity must be a positive whole number." };
  let perUnit = unitCost === null || unitCost === "" ? null : amount(unitCost);
  const total = totalCost === null || totalCost === "" ? (perUnit === null ? null : Math.round(perUnit * qty * 100) / 100) : amount(totalCost);
  if (perUnit === null && total !== null) perUnit = total / qty;
  if ((perUnit === null && total !== null) || (perUnit !== null && total !== null && Math.abs(total - perUnit * qty) > 0.01) || (perUnit !== null && total === null)) return { ok: false, error: "Provide a valid unit cost, or a total cost with a derivable unit cost." };
  const next = pools.map((pool) => ({ ...pool })); const current = poolFor(next, productId, sellingUnit); const index = next.findIndex((pool) => poolKey(pool.productId, pool.sellingUnit) === poolKey(productId, sellingUnit));
  if (perUnit === null) current.unknownQuantity += qty; else { current.knownQuantity += qty; current.totalKnownCost += total; }
  const normalized = withDerived(current); if (index >= 0) next[index] = normalized; else next.push(normalized);
  return { ok: true, pools: next, pool: normalized, unitCost: perUnit };
}

export function consumeCost(pools, { productId, sellingUnit, quantity } = {}) {
  const qty = int(quantity); if (qty === null || qty < 1) return { ok: false, error: "Cost quantity must be positive." };
  const next = pools.map((pool) => ({ ...pool })); const current = poolFor(next, productId, sellingUnit); if (current.quantity < qty) return { ok: false, error: "Cost pool quantity is below the requested quantity." };
  const knownTake = Math.min(qty, current.knownQuantity); const unknownTake = qty - knownTake; const unitCost = current.knownQuantity > 0 ? current.totalKnownCost / current.knownQuantity : null; const cogs = unknownTake === 0 && unitCost !== null ? Math.round(unitCost * knownTake * 100) / 100 : null;
  current.knownQuantity -= knownTake; current.unknownQuantity -= unknownTake; current.totalKnownCost = unitCost === null ? current.totalKnownCost : Math.max(0, current.totalKnownCost - unitCost * knownTake);
  const normalized = withDerived(current); const index = next.findIndex((pool) => poolKey(pool.productId, pool.sellingUnit) === poolKey(productId, sellingUnit)); if (index >= 0) next[index] = normalized; else next.push(normalized);
  return { ok: true, pools: next, pool: normalized, cogs, cogsComplete: cogs !== null, costPerUnit: cogs === null ? null : Math.round((cogs / qty + Number.EPSILON) * 100) / 100 };
}

export function transferCost(pools, { productId, fromUnit, toUnit, quantity, conversion }) {
  const qty = int(quantity); const pieces = int(conversion); if (qty === null || qty < 1 || pieces === null || pieces < 1) return { ok: false, error: "A confirmed conversion is required for cost transfer." };
  const removed = consumeCost(pools, { productId, sellingUnit: fromUnit, quantity: qty }); if (!removed.ok) return removed;
  const added = addCost(removed.pools, { productId, sellingUnit: toUnit, quantity: qty * pieces, totalCost: removed.cogsComplete ? removed.cogs : null });
  if (!added.ok) return added; return { ok: true, pools: added.pools, source: removed, target: added };
}

export function restoreCost(pools, { productId, sellingUnit, quantity, unitCost = null }) { return addCost(pools, { productId, sellingUnit, quantity, unitCost }); }
export function getDemoCostPools() { if (!isDemoMode() || typeof window === "undefined") return []; try { return createDemoStorage(window.localStorage).read("costPools").map(normalizePool).filter(Boolean); } catch { return []; } }

export function recordDemoReceipt({ productId, sellingUnit, quantity, unitCost = null, totalCost = null, operationId, reference = "", supplierReference = "", invoiceReference = "", actor = "demo-owner" } = {}) {
  if (!isDemoMode()) return { ok: false, error: "Costed receiving is restricted to Demo Mode until trusted authorization exists." };
  if (!operationId) return { ok: false, error: "A receiving operation ID is required." };
  const storage = createDemoStorage(window.localStorage); let result;
  try { storage.transaction((state) => { const existing = state.movements.find((movement) => movement.operationId === operationId); if (existing) { result = { ok: true, duplicate: true, movement: existing }; return state; } const product = getItems().find((item) => item.id === productId); if (!product || !["pack", "loose", "unit"].includes(sellingUnit)) throw new Error("Product or receiving unit is invalid."); const added = addCost(state.costPools, { productId, sellingUnit, quantity, unitCost, totalCost }); if (!added.ok) throw new Error(added.error); const qty = int(quantity); const inventory = state.inventory.slice(); const index = inventory.findIndex((row) => row.productId === productId); const current = index >= 0 ? { ...inventory[index] } : { productId, sealedPacks: 0, loosePieces: 0, individualUnits: 0, confirmed: false, lowStockThreshold: product.lowStockThreshold ?? null }; const field = sellingUnit === "pack" ? "sealedPacks" : sellingUnit === "loose" ? "loosePieces" : "individualUnits"; current[field] = (current[field] || 0) + qty; current.confirmed = true; current.updatedAt = new Date().toISOString(); if (index >= 0) inventory[index] = current; else inventory.push(current); const movement = { id: `demo-receipt-${operationId}`, operationId, type: "stock_received", productId, productName: product.name, sellingUnit, quantity, purchaseCostPerUnit: added.unitCost, totalAcquisitionCost: added.unitCost === null ? null : Math.round(added.unitCost * quantity * 100) / 100, reference, supplierReference, invoiceReference, actor, recordedAt: new Date().toISOString(), costPoolKey: poolKey(productId, sellingUnit) }; state.inventory = inventory; state.costPools = added.pools; state.movements.push(movement); result = { ok: true, duplicate: false, movement, pool: added.pool }; return state; }); return result; } catch (error) { return { ok: false, error: error?.message || "Receiving could not be saved." }; }
}

export function openDemoPacksWithCost({ productId, packs, operationId, piecesPerPack, actor = "demo-owner", reason = "Pack opened" } = {}) {
  if (!isDemoMode()) return { ok: false, error: "Pack opening is restricted to Demo Mode until trusted authorization exists." };
  const qty = int(packs); const pieces = int(piecesPerPack); if (qty === null || qty < 1 || pieces === null || pieces < 1) return { ok: false, error: "Pack quantity and pieces-per-pack must be confirmed whole numbers." };
  const storage = createDemoStorage(window.localStorage); let result;
  try { storage.transaction((state) => { const existing = state.movements.find((movement) => movement.operationId === operationId); if (existing) { result = { ok: true, duplicate: true, movement: existing }; return state; } const product = getItems().find((item) => item.id === productId); const index = state.inventory.findIndex((row) => row.productId === productId); const current = index >= 0 ? { ...state.inventory[index] } : null; if (!product || !current || current.sealedPacks < qty) throw new Error("There are not enough sealed packs to open."); const transferred = transferCost(state.costPools, { productId, fromUnit: "pack", toUnit: "loose", quantity: qty, conversion: pieces }); if (!transferred.ok && state.costPools.some((pool) => pool.productId === productId && pool.sellingUnit === "pack")) throw new Error(transferred.error); const next = { ...current, sealedPacks: current.sealedPacks - qty, loosePieces: current.loosePieces + qty * pieces, confirmed: true, updatedAt: new Date().toISOString() }; const movement = { id: `demo-open-${operationId}`, operationId, type: "pack_opened", productId, productName: product.name, sellingUnit: "pack", quantity: qty, piecesPerPack: pieces, sealedPacksChange: -qty, loosePiecesChange: qty * pieces, individualUnitsChange: 0, previousState: { sealedPacks: current.sealedPacks, loosePieces: current.loosePieces, individualUnits: current.individualUnits }, resultingState: { sealedPacks: next.sealedPacks, loosePieces: next.loosePieces, individualUnits: next.individualUnits }, reason, actor, costTransferred: transferred.ok ? true : false, recordedAt: new Date().toISOString() }; state.inventory[index] = next; if (transferred.ok) state.costPools = transferred.pools; state.movements.push(movement); result = { ok: true, duplicate: false, movement }; return state; }); return result; } catch (error) { return { ok: false, error: error?.message || "Pack opening could not be saved." }; }
}

export function inventoryValuation(items, inventory, pools) {
  const byKey = new Map(pools.map(normalizePool).filter(Boolean).map((pool) => [poolKey(pool.productId, pool.sellingUnit), pool]));
  return inventory.map((stock) => { const item = items.find((candidate) => candidate.id === stock.productId); const rows = ["pack", "loose", "unit"].map((unit) => ({ unit, quantity: unit === "pack" ? stock.sealedPacks : unit === "loose" ? stock.loosePieces : stock.individualUnits, pool: byKey.get(poolKey(stock.productId, unit)) || null })).filter((row) => row.quantity > 0); return { item, stock, rows: rows.map((row) => ({ ...row, knownCost: row.pool?.costComplete === true ? row.pool.totalKnownCost : null, weightedAverageCost: row.pool?.weightedAverageCost ?? null, missingCostQuantity: row.pool ? row.pool.unknownQuantity : row.quantity })) }; });
}
