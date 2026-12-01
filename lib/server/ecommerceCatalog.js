import fs from "node:fs/promises";
import path from "node:path";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const REQUIRED_CATEGORY = "baby-care";
const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function mapEcommerceProduct(raw) {
  if (!raw || typeof raw !== "object" || !Number.isSafeInteger(Number(raw.id)) || Number(raw.id) < 1) return null;
  const name = clean(raw.title);
  const rawPrice = raw?.price?.max;
  const price = Number(rawPrice);
  if (!name || rawPrice === null || rawPrice === undefined || rawPrice === "" || !Number.isFinite(price) || price < 0) return null;
  return {
    id: `ecommerce:${Number(raw.id)}`, externalId: String(Number(raw.id)), name,
    brand: clean(raw.brand?.[0]?.type, 80), category: clean(raw.category?.[0]?.type, 80), price,
    sku: clean(raw.sku, 100) || null, imageRef: clean(raw.imgf, 300) || null,
    available: raw.inStock === true, source: "ecommerce-read-only",
  };
}

export async function readEcommerceCatalog({ catalogPath = process.env.ECOMMERCE_CATALOG_PATH } = {}) {
  if (!catalogPath) return { ok: false, status: 503, reason: "The e-commerce catalog source is not configured.", items: [] };
  try {
    const resolved = path.resolve(catalogPath);
    const stat = await fs.stat(resolved);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error("invalid source");
    const document = JSON.parse(await fs.readFile(resolved, "utf8"));
    const envelope = !Array.isArray(document);
    const validEnvelope = envelope && document?.schemaVersion === 1
      && document?.source === "tazzbazar-approved-export"
      && Array.isArray(document.products)
      && (document.products.length === 0 ? ["pending", "approved"].includes(document.approvalStatus) : document.approvalStatus === "approved");
    const parsed = Array.isArray(document) ? document : validEnvelope ? document.products : null;
    if (!parsed) throw new Error("invalid catalog");
    if (envelope && parsed.some((entry) => entry?.approvalStatus !== "approved")) throw new Error("unapproved catalog record");
    const mapped = parsed.map(mapEcommerceProduct).filter(Boolean);
    if (new Set(mapped.map((item) => item.id)).size !== mapped.length) return { ok: false, status: 503, reason: "The e-commerce catalog contains duplicate product identifiers.", items: [] };
    const babyCare = mapped.filter((item) => item.category === REQUIRED_CATEGORY);
    return {
      ok: true, status: 200, source: envelope ? "approved-export-read-only" : "source-audit-read-only", scope: REQUIRED_CATEGORY,
      items: babyCare.filter((item) => item.available),
      unavailableCount: babyCare.filter((item) => !item.available).length,
      excludedCategoryCount: mapped.length - babyCare.length,
      invalidCount: parsed.length - mapped.length,
    };
  } catch {
    return { ok: false, status: 503, reason: "The e-commerce catalog source is unavailable.", items: [] };
  }
}

export function createEcommerceCatalogHandler(dependencies = {}) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0"); res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ ok: false, reason: "This catalog endpoint is read-only." }); }
    const result = await readEcommerceCatalog(dependencies);
    return res.status(result.status).json(result);
  };
}
