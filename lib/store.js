import { isDemoMode, isLocalOnlyMode, DEMO_KEY } from "./dataMode.js";
import { createDemoStorage } from "./demoStorage.js";
import { SEED_PRODUCTS } from "./seedData.js";
import { computeCheckout } from "./cart.js";
import { applyCatalogPull, planCatalogPull } from "./catalogSync.js";
import { getLocalPersistence } from "./localDatabase.js";

const ITEMS_KEY = "crystal_items";
const SALES_KEY = "crystal_sales";
// Keys that are never included in a backup file (sessions / auth tokens).
const BACKUP_EXCLUDED_KEYS = new Set(["crystal_session", "crystal_staff_profile"]);

function isBrowser() {
  return typeof window !== "undefined";
}

function read(key, fallback) {
  if (!isBrowser()) return fallback;
  try {
    if (isDemoMode() || isLocalOnlyMode()) return createDemoStorage(window.localStorage).read(key === ITEMS_KEY ? "items" : "sales");
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.error("store read error", key, e);
    return fallback;
  }
}

// Returns true only if the value was stored.
function write(key, value) {
  if (!isBrowser()) return false;
  try {
    if (isDemoMode() || isLocalOnlyMode()) createDemoStorage(window.localStorage).write(key === ITEMS_KEY ? "items" : "sales", value);
    else window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.error("store write error", key, e);
    return false;
  }
}

// Distinguishes "nothing stored yet" (null) from "stored but unreadable" (message).
function readError(key) {
  if (!isBrowser()) return null;
  try {
    if (isDemoMode() || isLocalOnlyMode()) return createDemoStorage(window.localStorage).error();
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    return Array.isArray(JSON.parse(raw)) ? null : "Saved data is not a list.";
  } catch (e) {
    return `Saved data could not be read (${e.message || e}).`;
  }
}

function newId(prefix) {
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${isDemoMode() ? "demo-" : ""}${prefix}-${uuid}`;
}

function toNumberOrNull(v) {
  if ((typeof v !== "number" && typeof v !== "string") || (typeof v === "string" && !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ---------- Items ----------

// Display-safe copy of a stored product. Older records simply lack the
// newer optional fields; nothing is written back.
export function normalizeItem(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const baseUnit = typeof raw.baseUnit === "string" && raw.baseUnit.trim() ? raw.baseUnit.trim() : null;
  const threshold = toNumberOrNull(raw.lowStockThreshold);
  const optionalMoney = (field) => {
    const n = toNumberOrNull(raw[field]);
    return n !== null && n >= 0 ? n : null;
  };
  const optionalPercent = toNumberOrNull(raw.authorizedDiscountPercent);
  return {
    ...raw,
    id: raw.id === undefined || raw.id === null ? "" : String(raw.id),
    name: typeof raw.name === "string" ? raw.name : "",
    brand: typeof raw.brand === "string" ? raw.brand : "",
    category: typeof raw.category === "string" ? raw.category : "",
    size: typeof raw.size === "string" ? raw.size : "",
    note: typeof raw.note === "string" ? raw.note : "",
    productFamily: typeof raw.productFamily === "string" ? raw.productFamily : "",
    diaperStyle: typeof raw.diaperStyle === "string" ? raw.diaperStyle : "",
    packType: typeof raw.packType === "string" ? raw.packType : "",
    piecesPerPack: Number.isSafeInteger(Number(raw.piecesPerPack)) && Number(raw.piecesPerPack) > 0 ? Number(raw.piecesPerPack) : null,
    sku: typeof raw.sku === "string" ? raw.sku : "",
    barcode: typeof raw.barcode === "string" ? raw.barcode : "",
    imageRef: typeof raw.imageRef === "string" ? raw.imageRef : "",
    sourceReference: typeof raw.sourceReference === "string" ? raw.sourceReference : "",
    pendingReview: raw.pendingReview === true,
    // null = missing or invalid price: shown as "—" and not sellable, never treated as 0.
    price: toNumberOrNull(raw.price) !== null && Number(raw.price) >= 0 ? Number(raw.price) : null,
    active: raw.active !== false,
    baseUnit,
    unitVerifiedAt: baseUnit && raw.unitVerifiedAt ? raw.unitVerifiedAt : null,
    cost: toNumberOrNull(raw.cost),
    lowStockThreshold: threshold !== null && Number.isInteger(threshold) && threshold >= 0 ? threshold : null,
    regularPackPrice: optionalMoney("regularPackPrice"),
    minimumPackPrice: optionalMoney("minimumPackPrice"),
    regularLoosePrice: optionalMoney("regularLoosePrice"),
    minimumLoosePrice: optionalMoney("minimumLoosePrice"),
    authorizedDiscountPercent: optionalPercent !== null && optionalPercent >= 0 && optionalPercent <= 100 ? optionalPercent : null,
    authorizedDiscountAmount: optionalMoney("authorizedDiscountAmount"),
  };
}

export function getItemsReadError() {
  return readError(ITEMS_KEY);
}

// Read only. Missing/empty catalogs stay empty; unreadable data is never replaced.
function readRawItems() {
  if (getItemsReadError()) return null;
  return read(ITEMS_KEY, []);
}

export function getItems() {
  const raw = readRawItems();
  return raw ? raw.map(normalizeItem).filter(Boolean) : [];
}

export function saveItems(items) {
  return write(ITEMS_KEY, items);
}

const EDITABLE_FIELDS = ["name", "brand", "category", "size", "note", "productFamily", "diaperStyle", "packType", "piecesPerPack", "sku", "barcode", "imageRef", "sourceReference", "pendingReview", "price", "baseUnit", "cost", "lowStockThreshold", "active", "regularPackPrice", "minimumPackPrice", "regularLoosePrice", "minimumLoosePrice", "authorizedDiscountPercent", "authorizedDiscountAmount"];

// Only the edited record changes; every other stored record is written back
// exactly as it was.
export function upsertItem(item) {
  const items = readRawItems();
  if (!items) return { ok: false, error: "Saved products could not be read; nothing was changed." };
  const now = new Date().toISOString();
  const idx = item.id ? items.findIndex((i) => i && i.id === item.id) : -1;
  if (item.price !== undefined && (item.price === null || item.price === "" || !Number.isFinite(Number(item.price)) || Number(item.price) < 0)) {
    return { ok: false, error: "A valid nonnegative selling price is required." };
  }
  if ((idx < 0 || item.name !== undefined) && (typeof item.name !== "string" || !item.name.trim())) {
    return { ok: false, error: "A product name is required." };
  }
  if (idx < 0 && item.price === undefined) return { ok: false, error: "A selling price is required for a new product." };
  if (item.piecesPerPack !== undefined && item.piecesPerPack !== null && (item.piecesPerPack === "" || !Number.isSafeInteger(Number(item.piecesPerPack)) || Number(item.piecesPerPack) < 1)) return { ok: false, error: "Pieces per pack must be a positive whole number or blank." };
  for (const field of ["regularPackPrice", "minimumPackPrice", "regularLoosePrice", "minimumLoosePrice", "authorizedDiscountAmount"]) {
    if (item[field] !== undefined && item[field] !== null && (item[field] === "" || !Number.isFinite(Number(item[field])) || Number(item[field]) < 0)) {
      return { ok: false, error: `${field} must be empty or a nonnegative amount.` };
    }
  }
  if (item.authorizedDiscountPercent !== undefined && item.authorizedDiscountPercent !== null && (item.authorizedDiscountPercent === "" || !Number.isFinite(Number(item.authorizedDiscountPercent)) || Number(item.authorizedDiscountPercent) < 0 || Number(item.authorizedDiscountPercent) > 100)) {
    return { ok: false, error: "Authorized discount percentage must be between 0 and 100." };
  }
  const current = idx >= 0 ? normalizeItem(items[idx]) : {};
  const nextPack = item.minimumPackPrice === undefined ? current.minimumPackPrice : toNumberOrNull(item.minimumPackPrice);
  const regularPack = item.regularPackPrice === undefined ? current.regularPackPrice : toNumberOrNull(item.regularPackPrice);
  if (nextPack !== null && regularPack !== null && nextPack > regularPack) return { ok: false, error: "Minimum pack price cannot exceed the regular pack price." };
  const nextLoose = item.minimumLoosePrice === undefined ? current.minimumLoosePrice : toNumberOrNull(item.minimumLoosePrice);
  const regularLoose = item.regularLoosePrice === undefined ? current.regularLoosePrice : toNumberOrNull(item.regularLoosePrice);
  if (nextLoose !== null && regularLoose !== null && nextLoose > regularLoose) return { ok: false, error: "Minimum loose-piece price cannot exceed the regular loose-piece price." };
  const changes = {};
  EDITABLE_FIELDS.forEach((f) => {
    if (item[f] !== undefined) changes[f] = item[f];
  });
  if (changes.price !== undefined) changes.price = Number(changes.price);
  if (changes.cost !== undefined) changes.cost = toNumberOrNull(changes.cost);
  if (changes.lowStockThreshold !== undefined) changes.lowStockThreshold = toNumberOrNull(changes.lowStockThreshold);
  if (changes.piecesPerPack !== undefined) changes.piecesPerPack = changes.piecesPerPack === "" || changes.piecesPerPack === null ? null : Number(changes.piecesPerPack);
  ["regularPackPrice", "minimumPackPrice", "regularLoosePrice", "minimumLoosePrice", "authorizedDiscountAmount", "authorizedDiscountPercent"].forEach((field) => {
    if (changes[field] !== undefined && changes[field] !== null && changes[field] !== "") changes[field] = Number(changes[field]);
    if (changes[field] === "") changes[field] = null;
  });
  if (changes.baseUnit !== undefined) changes.baseUnit = typeof changes.baseUnit === "string" && changes.baseUnit.trim() ? changes.baseUnit.trim() : null;

  let saved;
  if (idx >= 0) {
    const before = normalizeItem(items[idx]);
    saved = { ...items[idx], ...changes, updatedAt: now };
    const baseUnit = normalizeItem(saved).baseUnit;
    const unitChanged = baseUnit !== before.baseUnit;
    // A unit is verified only by an explicit owner confirmation, and stops
    // being verified as soon as it changes or is cleared.
    if (!baseUnit || item.unitVerified === false || (unitChanged && item.unitVerified !== true)) saved.unitVerifiedAt = null;
    else if (item.unitVerified === true && (unitChanged || !before.unitVerifiedAt)) saved.unitVerifiedAt = now;
    items[idx] = saved;
  } else {
    saved = {
      id: item.id || newId("item"),
      name: "",
      brand: "",
      category: "",
      size: "",
      price: 0,
      note: "",
      productFamily: "",
      diaperStyle: "",
      packType: "",
      piecesPerPack: null,
      sku: "",
      barcode: "",
      imageRef: "",
      sourceReference: "",
      pendingReview: false,
      active: true,
      baseUnit: null,
      unitVerifiedAt: null,
      cost: null,
      lowStockThreshold: null,
      regularPackPrice: null,
      minimumPackPrice: null,
      regularLoosePrice: null,
      minimumLoosePrice: null,
      authorizedDiscountPercent: null,
      authorizedDiscountAmount: null,
      ...changes,
      updatedAt: now,
    };
    if (item.unitVerified === true && saved.baseUnit) saved.unitVerifiedAt = now;
    items.push(saved);
  }
  if (!saveItems(items)) return { ok: false, error: "The product could not be saved on this device (storage full or blocked)." };
  return { ok: true, item: normalizeItem(saved), items, persisted: isLocalOnlyMode() ? getLocalPersistence() : null };
}

// Archive (active = false) or restore. Products are never hard-deleted, so
// historical sales keep pointing at a real product id.
export function setItemActive(id, active) {
  if (!getItems().some((i) => i.id === id)) return { ok: false, error: "Product not found; nothing was changed." };
  return upsertItem({ id, active: Boolean(active) });
}

export function searchItems(query, { includeInactive = false } = {}) {
  const items = getItems().filter((i) => includeInactive || i.active);
  if (!query || !query.trim()) return items;
  const q = query.trim().toLowerCase();
  return items.filter((i) =>
    [i.name, i.brand, i.category, i.size, i.note]
      .filter(Boolean)
      .some((f) => String(f).toLowerCase().includes(q))
  );
}

const SEED_BY_ID = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));
const SEED_COMPARED_FIELDS = ["name", "brand", "category", "size", "note", "productFamily", "diaperStyle", "packType", "piecesPerPack", "sku", "barcode", "imageRef", "sourceReference", "pendingReview", "regularPackPrice", "minimumPackPrice", "regularLoosePrice", "minimumLoosePrice", "authorizedDiscountPercent", "authorizedDiscountAmount"];

// True when a product is still exactly as seeded (never edited on this device).
// Such products are never uploaded over the shared cloud catalog.
export function isUnmodifiedSeed(item) {
  const seed = item && SEED_BY_ID.get(item.id);
  if (!seed) return false;
  return SEED_COMPARED_FIELDS.every((f) => f === "pendingReview" ? Boolean(item[f]) === Boolean(seed[f]) : (item[f] ?? "") === (seed[f] ?? "")) && Number(item.price) === Number(seed.price);
}

// Inventory readiness: units are never assumed. Stock tracking itself is not enabled yet.
export function productReadiness(item) {
  if (!item.active) return { code: "inactive", label: "Inactive" };
  if (!item.baseUnit || !item.unitVerifiedAt) return { code: "unit_unverified", label: "Unit not verified" };
  return { code: "unit_verified", label: "Unit verified" };
}

// ---------- CSV import/export (bridge to/from Excel) ----------

// The first 8 columns are the original export format and stay first, in order.
const CSV_LEGACY_HEADERS = ["id", "name", "brand", "category", "size", "price", "note", "updatedAt"];
const CSV_EXTRA_HEADERS = ["active", "base_unit", "unit_status"];
const CSV_PRICING_HEADERS = ["regular_pack_price", "minimum_pack_price", "regular_loose_price", "minimum_loose_price", "authorized_discount_percent", "authorized_discount_amount"];

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function itemsToCSV(items) {
  const rows = [[...CSV_LEGACY_HEADERS, ...CSV_EXTRA_HEADERS, ...CSV_PRICING_HEADERS].join(",")];
  items.map(normalizeItem).filter(Boolean).forEach((i) => {
    const legacy = CSV_LEGACY_HEADERS.map((h) => csvEscape(i[h]));
    const extra = [i.active ? "yes" : "no", csvEscape(i.baseUnit || ""), i.baseUnit && i.unitVerifiedAt ? "verified" : "unverified"];
    const pricing = CSV_PRICING_HEADERS.map((h) => csvEscape(i[{ regular_pack_price: "regularPackPrice", minimum_pack_price: "minimumPackPrice", regular_loose_price: "regularLoosePrice", minimum_loose_price: "minimumLoosePrice", authorized_discount_percent: "authorizedDiscountPercent", authorized_discount_amount: "authorizedDiscountAmount" }[h]]));
    rows.push([...legacy, ...extra, ...pricing].join(","));
  });
  return rows.join("\n");
}

// RFC 4180-style parser: quoted fields may contain commas, quotes ("") and
// line breaks. Handles CRLF and a leading UTF-8 BOM. Returns rows with the
// 1-based line number where each record starts.
export function parseCSV(text) {
  const src = String(text ?? "").replace(/^﻿/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowStart = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push({ line: rowStart, values: row });
      row = [];
      field = "";
      line++;
      rowStart = line;
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push({ line: rowStart, values: row });
  }
  if (inQuotes) throw new Error("CSV contains an unclosed quoted field.");
  return rows.filter((r) => r.values.some((v) => v.trim() !== ""));
}

const HEADER_ALIASES = {
  id: "id",
  name: "name",
  brand: "brand",
  category: "category",
  size: "size",
  price: "price",
  note: "note",
  updatedat: "updatedAt",
  updated_at: "updatedAt",
  active: "active",
  base_unit: "baseUnit",
  baseunit: "baseUnit",
  unit_status: "unitStatus",
  regular_pack_price: "regularPackPrice",
  minimum_pack_price: "minimumPackPrice",
  regular_loose_price: "regularLoosePrice",
  minimum_loose_price: "minimumLoosePrice",
  authorized_discount_percent: "authorizedDiscountPercent",
  authorized_discount_amount: "authorizedDiscountAmount",
};

function parseActive(v) {
  const s = v.trim().toLowerCase();
  if (["yes", "true", "1", "active"].includes(s)) return true;
  if (["no", "false", "0", "inactive"].includes(s)) return false;
  return undefined;
}

// Compares a CSV with the current catalog WITHOUT changing anything.
// Rules: match by id only; a column missing from the file leaves that field
// unchanged; rows without an id are reported (and only added if the owner
// explicitly asks); invalid rows are reported, never zeroed or guessed.
export function planItemsImport(existingItems, csvText) {
  let rows;
  const plan = { updates: [], creates: [], unchanged: 0, noId: [], invalid: [], unknownColumns: [], totalRows: 0 };
  try { rows = parseCSV(csvText); }
  catch (e) { plan.invalid.push({ line: 1, reason: e.message }); return plan; }
  if (rows.length === 0) return plan;
  const header = rows[0].values.map((h) => h.trim().toLowerCase());
  const fields = header.map((h) => HEADER_ALIASES[h] || null);
  if (fields.some((f, i) => f && fields.indexOf(f) !== i)) {
    plan.invalid.push({ line: rows[0].line, reason: "Duplicate CSV column names." });
    return plan;
  }
  plan.unknownColumns = header.filter((h, i) => h && !fields[i]);
  if (!fields.includes("id")) {
    plan.invalid.push({ line: rows[0].line, reason: "The file has no id column." });
    return plan;
  }
  const dataRows = rows.slice(1);
  plan.totalRows = dataRows.length;
  const byId = new Map(existingItems.map((i) => [i.id, i]));
  const idCounts = new Map();
  dataRows.forEach((r) => {
    const id = (r.values[fields.indexOf("id")] ?? "").trim();
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  });

  for (const r of dataRows) {
    const rec = {};
    fields.forEach((f, idx) => {
      if (f) rec[f] = r.values[idx] ?? "";
    });
    const id = (rec.id ?? "").trim();
    const label = `${(rec.name ?? "").trim() || "(no name)"}${rec.size ? " " + rec.size.trim() : ""}`;
    if (id && idCounts.get(id) > 1) {
      plan.invalid.push({ line: r.line, id, reason: `Id "${id}" appears ${idCounts.get(id)} times in the file.` });
      continue;
    }
    const changes = {};
    let error = null;
    for (const f of ["name", "brand", "category", "size", "note"]) {
      if (rec[f] !== undefined) changes[f] = rec[f].trim();
    }
    if (changes.name !== undefined && changes.name === "") error = "Name is empty.";
    if (rec.price !== undefined && rec.price.trim() !== "") {
      const n = Number(rec.price.trim());
      if (!Number.isFinite(n) || n < 0) error = `Price "${rec.price.trim()}" is not a valid amount.`;
      else changes.price = n;
    }
    if (rec.active !== undefined && rec.active.trim() !== "") {
      const a = parseActive(rec.active);
      if (a === undefined) error = `Active value "${rec.active.trim()}" is not yes/no.`;
      else changes.active = a;
    }
    for (const f of ["regularPackPrice", "minimumPackPrice", "regularLoosePrice", "minimumLoosePrice", "authorizedDiscountPercent", "authorizedDiscountAmount"]) {
      if (rec[f] !== undefined && rec[f].trim() !== "") {
        const n = Number(rec[f].trim());
        const valid = Number.isFinite(n) && n >= 0 && (f !== "authorizedDiscountPercent" || n <= 100);
        if (!valid) error = `${f} value "${rec[f].trim()}" is not valid.`;
        else changes[f] = n;
      }
    }
    if (rec.baseUnit !== undefined && rec.baseUnit.trim() !== "") changes.baseUnit = rec.baseUnit.trim();
    if (error) {
      plan.invalid.push({ line: r.line, id, reason: error });
      continue;
    }
    if (!id) {
      if (!changes.name || changes.price === undefined) {
        plan.invalid.push({ line: r.line, reason: "Row without id needs at least a name and a price." });
      } else {
        plan.noId.push({ line: r.line, label, item: changes });
      }
      continue;
    }
    const current = byId.get(id);
    if (!current) {
      if (!changes.name || changes.price === undefined) {
        plan.invalid.push({ line: r.line, id, reason: "A new product needs a name and a price." });
      } else {
        plan.creates.push({ line: r.line, id, item: changes });
      }
      continue;
    }
    const diff = {};
    Object.entries(changes).forEach(([k, v]) => {
      if (k === "price" ? Number(current.price) !== v : (current[k] ?? (k === "baseUnit" ? null : "")) !== v) diff[k] = v;
    });
    if (Object.keys(diff).length) plan.updates.push({ line: r.line, id, label, changes: diff });
    else plan.unchanged++;
  }
  return plan;
}

// Applies a plan from planItemsImport. Rows without an id are only added when
// includeNoId is true. Units arriving by CSV are never marked verified.
export function applyItemsImport(plan, { includeNoId = false } = {}) {
  if (isDemoMode() || isLocalOnlyMode()) return { ok: false, error: "CSV import is unavailable in local-only mode." };
  const items = readRawItems();
  if (!items) return { ok: false, error: "Saved products could not be read; nothing was changed." };
  const byId = new Map(items.map((i, idx) => [i && i.id, idx]));
  const now = new Date().toISOString();
  let updated = 0;
  let created = 0;
  for (const u of plan.updates) {
    const idx = byId.get(u.id);
    if (idx === undefined) continue;
    const before = normalizeItem(items[idx]);
    const next = { ...items[idx], ...u.changes, updatedAt: now };
    if (u.changes.baseUnit !== undefined && u.changes.baseUnit !== before.baseUnit) next.unitVerifiedAt = null;
    items[idx] = next;
    updated++;
  }
  const additions = [...plan.creates.map((c) => ({ id: c.id, ...c.item })), ...(includeNoId ? plan.noId.map((n) => ({ id: newId("item"), ...n.item })) : [])];
  for (const a of additions) {
    if (byId.has(a.id)) continue;
    items.push({ brand: "", category: "", size: "", note: "", active: true, baseUnit: null, cost: null, lowStockThreshold: null, ...a, unitVerifiedAt: null, updatedAt: now });
    byId.set(a.id, items.length - 1);
    created++;
  }
  if (!saveItems(items)) return { ok: false, error: "The import could not be saved on this device (storage full or blocked)." };
  return { ok: true, updated, created };
}

// Applies an owner-approved prepared catalog plan. New records are always
// inactive drafts; existing records are changed only when the caller names
// their stable id and explicitly opts into existing updates.
export function applyPreparedCatalogImport(plan, { selectedIds = [], includeExisting = false } = {}) {
  if (isDemoMode() || isLocalOnlyMode()) return { ok: false, error: "Prepared catalog import is unavailable in local-only mode." };
  const items = readRawItems();
  if (!items) return { ok: false, error: "Saved products could not be read; nothing was changed." };
  if (!plan || !Array.isArray(plan.approved) || !Array.isArray(plan.conflicts)) return { ok: false, error: "Prepared catalog preview is invalid." };
  const selected = new Set(selectedIds.length ? selectedIds : plan.approved.map((row) => row.id));
  const byId = new Map(items.map((item, index) => [item && item.id, index]));
  const now = new Date().toISOString();
  let created = 0;
  let updated = 0;
  for (const row of plan.approved) {
    if (!selected.has(row.id) || byId.has(row.id)) continue;
    items.push({ ...row.item, id: row.id, active: false, pendingReview: true, unitVerifiedAt: null, updatedAt: now });
    byId.set(row.id, items.length - 1);
    created++;
  }
  if (includeExisting) {
    for (const row of plan.conflicts) {
      if (!selected.has(row.id)) continue;
      const index = byId.get(row.id);
      if (index === undefined) continue;
      const before = items[index];
      items[index] = { ...before, ...row.item, id: before.id, active: before.active === true, pendingReview: true, unitVerifiedAt: null, updatedAt: now };
      updated++;
    }
  }
  if ((created || updated) && !saveItems(items)) return { ok: false, error: "Prepared catalog import could not be saved on this device." };
  return { ok: true, created, updated, skipped: plan.pending.length + plan.conflicts.length - (includeExisting ? updated : 0) };
}

// Applies a reviewed cloud download (planCatalogPull). Products that exist
// only on this device are kept; sales are not touched.
export function applyCloudPull(plan) {
  if (isDemoMode() || isLocalOnlyMode()) return { ok: false, error: "Cloud downloads are unavailable in local-only mode." };
  const items = readRawItems();
  if (!items) return { ok: false, error: "Saved products could not be read; nothing was changed." };
  if (!plan || !Array.isArray(plan.added) || (plan.changed && plan.changed.length)) {
    return { ok: false, error: "The catalog preview is invalid or contains unresolved changes. Download and review again." };
  }
  const checked = planCatalogPull(items, plan.added);
  const next = applyCatalogPull(items, checked);
  if (next.length !== items.length && !saveItems(next)) return { ok: false, error: "The download could not be saved on this device." };
  return { ok: true, added: next.length - items.length, changed: 0, conflicts: checked.conflicts.length, invalid: checked.invalid.length };

}

// ---------- Backup ----------

// Raw copy of every crystal_* key except sessions, exactly as stored (also
// when unreadable), so nothing can be lost by exporting.
export function exportBackup() {
  const keys = {};
  if (isBrowser() && (isDemoMode() || isLocalOnlyMode())) {
    keys[DEMO_KEY] = window.localStorage.getItem(DEMO_KEY);
    return { app: "crystal-shop-pos-demo", format: 1, exportedAt: new Date().toISOString(), keys };
  }
  if (isBrowser()) {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("crystal_") && !BACKUP_EXCLUDED_KEYS.has(k) && k !== DEMO_KEY) keys[k] = window.localStorage.getItem(k);
    }
  }
  return { app: "crystal-shop-pos", format: 1, exportedAt: new Date().toISOString(), keys };
}

// ---------- Sales (POS log) ----------

export function getSales() {
  return read(SALES_KEY, []);
}

// getSales() returns [] both for "no sales yet" and for unreadable data.
// This read-only check tells the two apart so the UI can say which.
export function getSalesReadError() {
  const err = readError(SALES_KEY);
  return err ? err.replace("Saved data", "Saved sales data").replace("a list.", "a list of sales.") : null;
}

export function newSaleId() {
  return newId("sale");
}

// Saves a sale on this device. Idempotent per id: saving the same checkout id
// twice (double click, retry) returns the first record instead of a duplicate.
// The write is verified; nothing is saved over unreadable sales data.
export function addSale({ id, lines, total, amountReceived, change }) {
  const readErr = getSalesReadError();
  if (readErr) return { ok: false, error: `${readErr} Nothing was saved, so the existing data is not overwritten.` };
  const sales = getSales();
  const saleId = id || newSaleId();
  const existing = sales.find((s) => s && s.id === saleId);
  if (existing) return { ok: true, record: existing, duplicate: true };
  const check = computeCheckout(lines, amountReceived);
  if (!check.canComplete || check.total !== total || check.change !== change) {
    return { ok: false, error: "Invalid checkout amounts or cart lines; nothing was saved." };
  }
    const record = { ...(isDemoMode() ? { demo: true } : { localOnly: true }), id: saleId, dateISO: new Date().toISOString(), synced: false, lines, total, amountReceived, change };
  sales.unshift(record);
  const stored = write(SALES_KEY, sales) && getSales().some((s) => s && s.id === saleId);
  if (!stored) return { ok: false, error: "The sale could not be saved on this device (storage full or blocked). Nothing was recorded." };
  return { ok: true, record, duplicate: false };
}

export function markSalesSynced(ids) {
  if (isDemoMode() || isLocalOnlyMode()) return;
  const current = getSales();
  if (!Array.isArray(current) || getSalesReadError()) return; // never overwrite data we couldn't read as a list
  const sales = current.map((s) => (s && ids.includes(s.id) ? { ...s, synced: true } : s));
  write(SALES_KEY, sales);
}

// Valid sale records not yet confirmed in the cloud.
export function getPendingSales() {
  if (isDemoMode() || isLocalOnlyMode()) return [];
  const sales = getSales();
  if (!Array.isArray(sales)) return [];
  return sales.filter((s) => s !== null && typeof s === "object" && !s.synced);
}


// Sync always reads the business collection, independent of the selected UI.
export function getBusinessSales() {
  if (!isBrowser()) return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(SALES_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
export function loadDemoData(records) {
  try { return createDemoStorage(window.localStorage).load(records); }
  catch { return { ok: false, error: "Demo storage is unavailable. Business records were not changed." }; }
}
export function resetDemoData(options) {
  try { return createDemoStorage(window.localStorage).reset(options); }
  catch { return { ok: false, error: "Demo storage is unavailable. Business records were not changed." }; }
}
