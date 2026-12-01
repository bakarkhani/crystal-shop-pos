// Owner-reviewed prepared-catalog import planner. It is intentionally
// independent from Supabase and never activates inventory or overwrites an
// existing product without an explicit existingPosId and approval marker.

const ALLOWED_CATEGORIES = new Set(["Baby Diapers", "Baby Care"]);

function money(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function integer(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function slug(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "product";
}

// Small RFC-4180 parser for the prepared review file; storage CSV parsing is
// kept separate so this module can be tested without importing the store.
function parseRows(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const src = String(text ?? "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (quoted) throw new Error("Prepared catalog CSV contains an unclosed quoted field.");
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ""));
}

export function planPreparedCatalogImport(existingItems, csvText) {
  const plan = { rows: [], approved: [], pending: [], conflicts: [], invalid: [], totalRows: 0 };
  let rows;
  try { rows = parseRows(csvText); } catch (error) { plan.invalid.push({ row: 1, reason: error.message }); return plan; }
  if (!rows.length) return plan;
  const headers = rows[0].map((h) => String(h).trim());
  const index = new Map(headers.map((h, i) => [h, i]));
  const required = ["productFamily", "brand", "category", "size", "piecesPerPack", "proposedPhysicalShopPricePKR", "existingPosId", "proposedPosId", "approvalStatus"];
  const missing = required.filter((h) => !index.has(h));
  if (missing.length) { plan.invalid.push({ row: 1, reason: `Prepared catalog is missing columns: ${missing.join(", ")}.` }); return plan; }
  plan.totalRows = rows.length - 1;
  const existing = new Map((Array.isArray(existingItems) ? existingItems : []).map((item) => [String(item.id), item]));
  const seen = new Set();
  rows.slice(1).forEach((raw, offset) => {
    const row = offset + 2;
    const get = (name) => String(raw[index.get(name)] ?? "").trim();
    const family = get("productFamily");
    const brand = get("brand");
    const category = get("category");
    const size = get("size");
    const proposedPosId = get("proposedPosId");
    const existingPosId = get("existingPosId");
    const approval = get("approvalStatus").toUpperCase();
    const price = money(get("proposedPhysicalShopPricePKR"));
    const pieces = integer(get("piecesPerPack"));
    const reasons = [];
    if (!family) reasons.push("product family is missing");
    if (!ALLOWED_CATEGORIES.has(category)) reasons.push("category is not an approved POS category");
    if (!size) reasons.push("structured size is missing");
    if (pieces === null) reasons.push("pieces per pack is missing or invalid");
    if (!get("proposedSku") && !get("barcode")) reasons.push("SKU or barcode is required");
    if (!get("sourceReference")) reasons.push("approval source reference is required");
    if (!get("imageStatus")) reasons.push("approved image reference is required");
    if (!proposedPosId && !existingPosId) reasons.push("no proposed or matched POS ID");
    if (proposedPosId && seen.has(proposedPosId)) reasons.push("duplicate proposed POS ID");
    if (proposedPosId) seen.add(proposedPosId);
    if (approval !== "APPROVED") reasons.push("approvalStatus is not APPROVED");
    if (price === null || price === 0) reasons.push("approved physical-shop price is missing");
    if (existingPosId && !existing.has(existingPosId)) reasons.push("existingPosId does not exist locally");
    if (reasons.length) { plan.pending.push({ row, family, category, proposedPosId, existingPosId, reasons }); return; }
    const id = existingPosId || proposedPosId;
    const item = {
      id,
      name: family,
      brand,
      category,
      size,
      note: [get("manufacturerVariant"), get("conflictNotes"), get("sourceReference")].filter(Boolean).join(" | "),
      productFamily: family,
      diaperStyle: get("diaperStyle"),
      packType: get("packType"),
      piecesPerPack: pieces,
      price,
      regularPackPrice: get("packType").toLowerCase().includes("pack") ? price : null,
      regularLoosePrice: money(get("loosePieceSellingPricePKR")),
      cost: null,
      sku: get("proposedSku"),
      barcode: get("barcode"),
      imageRef: get("imageStatus"),
      sourceReference: get("sourceReference"),
      pendingReview: false,
      // Prepared records are drafts: they never become sellable automatically.
      active: false,
      unitVerified: false,
    };
    if (existingPosId) plan.conflicts.push({ row, id, reason: "Existing product requires explicit owner review before update.", item });
    else plan.approved.push({ row, id, item });
  });
  plan.rows = [...plan.approved, ...plan.conflicts];
  return plan;
}

export function reviewCatalogId(value) {
  return `review-${slug(value)}`;
}
