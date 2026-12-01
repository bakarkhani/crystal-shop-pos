export function filterCatalog(items, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => [item.name, item.brand, item.category, item.sku].filter(Boolean).some((value) => String(value).toLowerCase().includes(q)));
}

export async function fetchEcommerceCatalog(fetchFn = globalThis.fetch) {
  try {
    const response = await fetchFn("/api/catalog/ecommerce", { method: "GET", cache: "no-store", credentials: "omit", redirect: "error" });
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.ok !== true || !Array.isArray(body.items)) return { ok: false, status: response.status, reason: body?.reason || "The product catalog is unavailable.", items: [] };
    return { ok: true, items: body.items, source: body.source, scope: body.scope, unavailableCount: Number(body.unavailableCount) || 0, excludedCategoryCount: Number(body.excludedCategoryCount) || 0, invalidCount: Number(body.invalidCount) || 0 };
  } catch { return { ok: false, status: 503, reason: "The product catalog is unavailable.", items: [] }; }
}
