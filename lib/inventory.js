import { isDemoMode, isLocalOnlyMode } from "./dataMode";
const localMode = () => isDemoMode() || isLocalOnlyMode();
import { createDemoStorage } from "./demoStorage";
import { getItems } from "./store";

export const INVENTORY_KEY = "crystal_inventory";
export const MOVEMENTS_KEY = "crystal_inventory_movements";
const MOVEMENT_TYPES = new Set(["opening_stock", "stock_received", "pack_opened", "positive_adjustment", "negative_adjustment", "pack_sale", "loose_sale", "retail_sale"]);

function browser() { return typeof window !== "undefined"; }
function collection(field, key) {
  if (!browser()) return [];
  try {
    if (localMode()) return createDemoStorage(window.localStorage).read(field);
    const value = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : null;
  } catch { return null; }
}
function saveCollection(field, key, value) {
  if (!browser() || !Array.isArray(value)) return false;
  try {
    if (localMode()) createDemoStorage(window.localStorage).write(field, value);
    else window.localStorage.setItem(key, JSON.stringify(value));
    const check = collection(field, key);
    return Array.isArray(check) && JSON.stringify(check) === JSON.stringify(value);
  } catch { return false; }
}
function id(prefix) {
  const uuid = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  return `${localMode() ? "local-" : ""}${prefix}-${uuid}`;
}
function int(value) { return Number.isSafeInteger(Number(value)) ? Number(value) : null; }
function nonnegative(value) { const n = int(value); return n !== null && n >= 0 ? n : null; }
function signed(value) { return int(value); }

export function normalizeInventory(raw) {
  if (!raw || typeof raw !== "object" || !raw.productId) return null;
  const sealedPacks = nonnegative(raw.sealedPacks);
  const loosePieces = nonnegative(raw.loosePieces);
  const individualUnits = nonnegative(raw.individualUnits);
  if (sealedPacks === null || loosePieces === null || individualUnits === null) return null;
  return {
    ...raw,
    productId: String(raw.productId),
    sealedPacks,
    loosePieces,
    individualUnits,
    confirmed: raw.confirmed === true,
    lowStockThreshold: nonnegative(raw.lowStockThreshold),
    lastMovementId: typeof raw.lastMovementId === "string" ? raw.lastMovementId : null,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null,
  };
}

export function getInventory() {
  const rows = collection("inventory", INVENTORY_KEY);
  return rows ? rows.map(normalizeInventory).filter(Boolean) : [];
}
export function getInventoryReadError() {
  if (!browser()) return null;
  try {
    if (localMode()) return createDemoStorage(window.localStorage).error();
    const raw = window.localStorage.getItem(INVENTORY_KEY);
    if (raw === null) return null;
    return Array.isArray(JSON.parse(raw)) ? null : "Saved inventory data is not a list.";
  } catch (e) { return `Saved inventory data could not be read (${e.message || e}).`; }
}
export function getMovements() {
  const rows = collection("movements", MOVEMENTS_KEY);
  return rows ? rows.filter((r) => r && typeof r === "object") : [];
}

function baseRecord(productId) {
  return { productId, sealedPacks: 0, loosePieces: 0, individualUnits: 0, confirmed: false, lowStockThreshold: null, lastMovementId: null, updatedAt: null };
}
function productSnapshot(productId) {
  const product = getItems().find((item) => item.id === productId);
  return product ? { productId, productName: product.name, productFamily: product.productFamily, brand: product.brand, category: product.category, size: product.size, diaperStyle: product.diaperStyle, packType: product.packType, piecesPerPack: product.piecesPerPack } : { productId };
}
function validDelta(delta) {
  return delta && signed(delta.sealedPacks) !== null && signed(delta.loosePieces) !== null && signed(delta.individualUnits) !== null;
}
function resultState(before, delta) {
  const next = { sealedPacks: before.sealedPacks + delta.sealedPacks, loosePieces: before.loosePieces + delta.loosePieces, individualUnits: before.individualUnits + delta.individualUnits };
  return next.sealedPacks >= 0 && next.loosePieces >= 0 && next.individualUnits >= 0 ? next : null;
}

/** Append one local movement and update its product balance. No cloud mutation. */
export function applyInventoryMovement({ productId, type, delta, operationId, reason = "", reference = "", supplierReference = "", invoiceReference = "", purchaseCost = null, actor = "", piecesPerPack = null, confirmed = true } = {}) {
  if (!productId || !MOVEMENT_TYPES.has(type) || !validDelta(delta)) return { ok: false, error: "Invalid inventory movement." };
  if (!operationId || typeof operationId !== "string") return { ok: false, error: "A unique operation ID is required." };
  if ((type === "positive_adjustment" || type === "negative_adjustment") && !String(reason).trim()) return { ok: false, error: "An adjustment reason is required." };
  if (purchaseCost !== null && (Number.isNaN(Number(purchaseCost)) || Number(purchaseCost) < 0)) return { ok: false, error: "Purchase cost must be blank or nonnegative." };
  const items = getItems();
  const product = items.find((item) => item.id === productId);
  if (!product) return { ok: false, error: "Product not found." };
  const inventory = getInventory();
  const movements = getMovements();
  const priorMovement = movements.find((movement) => movement.operationId === operationId);
  if (priorMovement) return { ok: true, duplicate: true, movement: priorMovement, inventory: inventory.find((row) => row.productId === productId) || baseRecord(productId) };
  const priorOpening = movements.some((movement) => movement.productId === productId && movement.type === "opening_stock");
  if (type === "opening_stock" && priorOpening) return { ok: false, error: "Opening stock was already recorded for this product." };
  const index = inventory.findIndex((row) => row.productId === productId);
  const before = index >= 0 ? inventory[index] : baseRecord(productId);
  const resulting = resultState(before, delta);
  if (!resulting) return { ok: false, error: "The movement would make inventory negative." };
  const now = new Date().toISOString();
  const movement = { id: id("movement"), operationId, ...productSnapshot(productId), type, sealedPacksChange: delta.sealedPacks, loosePiecesChange: delta.loosePieces, individualUnitsChange: delta.individualUnits, piecesPerPack: piecesPerPack ?? product.piecesPerPack ?? null, previousState: { sealedPacks: before.sealedPacks, loosePieces: before.loosePieces, individualUnits: before.individualUnits }, resultingState: resulting, reason: String(reason || ""), reference: String(reference || ""), supplierReference: String(supplierReference || ""), invoiceReference: String(invoiceReference || ""), purchaseCost: purchaseCost === null || purchaseCost === "" ? null : Number(purchaseCost), actor: String(actor || ""), operationId, recordedAt: now };
  const next = { ...before, ...resulting, confirmed: confirmed === true || before.confirmed, lastMovementId: movement.id, updatedAt: now, lowStockThreshold: product.lowStockThreshold };
  const oldInventory = inventory.slice();
  const oldMovements = movements.slice();
  if (index >= 0) inventory[index] = next; else inventory.push(next);
  movements.push(movement);
  if (!saveCollection("inventory", INVENTORY_KEY, inventory) || !saveCollection("movements", MOVEMENTS_KEY, movements)) {
    saveCollection("inventory", INVENTORY_KEY, oldInventory);
    saveCollection("movements", MOVEMENTS_KEY, oldMovements);
    return { ok: false, error: "Inventory movement could not be saved; no confirmed change was recorded." };
  }
  return { ok: true, duplicate: false, movement, inventory: next };
}

export function recordOpeningStock({ productId, sealedPacks = 0, loosePieces = 0, individualUnits = 0, operationId, actor = "", reason = "Opening count" } = {}) {
  const values = [sealedPacks, loosePieces, individualUnits].map(nonnegative);
  if (values.some((value) => value === null)) return { ok: false, error: "Opening quantities must be whole numbers 0 or greater." };
  const current = getInventory().find((row) => row.productId === productId) || baseRecord(productId);
  return applyInventoryMovement({ productId, type: "opening_stock", delta: { sealedPacks: values[0] - current.sealedPacks, loosePieces: values[1] - current.loosePieces, individualUnits: values[2] - current.individualUnits }, operationId, actor, reason, confirmed: true });
}
export function receiveStock({ productId, sealedPacks = 0, loosePieces = 0, individualUnits = 0, operationId, actor = "", supplierReference = "", invoiceReference = "", purchaseCost = null, reference = "", reason = "Stock received" } = {}) {
  const values = [sealedPacks, loosePieces, individualUnits].map(nonnegative);
  if (values.some((value) => value === null) || values.every((value) => value === 0)) return { ok: false, error: "Received quantities must be whole numbers and at least one must be greater than zero." };
  return applyInventoryMovement({ productId, type: "stock_received", delta: { sealedPacks: values[0], loosePieces: values[1], individualUnits: values[2] }, operationId, actor, supplierReference, invoiceReference, purchaseCost, reference, reason });
}
export function openSealedPacks({ productId, packs, operationId, actor = "", reason = "Pack opened" } = {}) {
  const count = nonnegative(packs);
  if (count === null || count < 1) return { ok: false, error: "Packs to open must be a positive whole number." };
  const product = getItems().find((item) => item.id === productId);
  const current = getInventory().find((row) => row.productId === productId);
  if (!product || !current || !product.piecesPerPack || !product.unitVerifiedAt) return { ok: false, error: "A confirmed pieces-per-pack unit is required before opening packs." };
  if (current.sealedPacks < count) return { ok: false, error: "There are not enough sealed packs to open." };
  return applyInventoryMovement({ productId, type: "pack_opened", delta: { sealedPacks: -count, loosePieces: count * product.piecesPerPack, individualUnits: 0 }, operationId, actor, piecesPerPack: product.piecesPerPack, reason });
}
export function adjustStock({ productId, sealedPacks = 0, loosePieces = 0, individualUnits = 0, operationId, actor = "", reason = "" } = {}) {
  const values = [sealedPacks, loosePieces, individualUnits].map(signed);
  if (values.some((value) => value === null) || values.every((value) => value === 0)) return { ok: false, error: "Adjustments must be whole numbers and include a nonzero change." };
  const type = values.some((value) => value < 0) ? "negative_adjustment" : "positive_adjustment";
  return applyInventoryMovement({ productId, type, delta: { sealedPacks: values[0], loosePieces: values[1], individualUnits: values[2] }, operationId, actor, reason });
}
export function equivalentPieces(item, record) {
  if (!record || !item || !item.piecesPerPack) return null;
  return record.sealedPacks * item.piecesPerPack + record.loosePieces;
}
export function inventoryStatus(item, record) {
  if (!record || !record.confirmed) return { code: "unconfirmed", label: "Stock not confirmed" };
  if (!record.sealedPacks && !record.loosePieces && !record.individualUnits) return { code: "out", label: "Out of stock" };
  const threshold = record.lowStockThreshold ?? item?.lowStockThreshold;
  const total = item?.piecesPerPack ? equivalentPieces(item, record) : record.sealedPacks + record.loosePieces + record.individualUnits;
  if (threshold !== null && threshold !== undefined && total <= threshold) return { code: "low", label: "Low stock" };
  return { code: "available", label: "Available" };
}
