// Pure planning for the owner's MANUAL catalog upload/download. Nothing here
// touches storage or the network. The shared fields are the original 8
// catalog fields; unit, cost and threshold stay local. Pulls also understand
// the active column prepared by the security migration.

const SHARED_FIELDS = ["name", "brand", "category", "size", "price", "note"];

function sameShared(local, cloud) {
  return SHARED_FIELDS.every((f) =>
    f === "price" ? Number(local.price) === Number(cloud.price) : (local[f] ?? "") === (cloud[f] ?? "")
  );
}

function time(v) {
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

// Upload plan. A product is uploaded only when it is new to the cloud, or the
// device copy is clearly newer than the cloud copy. Unedited seed products are
// never uploaded. Anything else is reported as a conflict for the owner,
// never overwritten.
export function planCatalogPush(localItems, cloudRows, isUnmodifiedSeed) {
  const cloudById = new Map(cloudRows.map((r) => [r.id, r]));
  const plan = { toPush: [], conflicts: [], skippedSeed: [], unchanged: 0, invalid: [] };
  for (const item of localItems) {
    if (!item.id) continue;
    if (item.price === null || !Number.isFinite(Number(item.price))) {
      plan.invalid.push({ id: item.id, name: item.name, reason: "missing or invalid price" });
      continue;
    }
    const cloud = cloudById.get(item.id);
    if (cloud && sameShared(item, cloud)) {
      plan.unchanged++;
      continue;
    }
    if (isUnmodifiedSeed(item)) {
      plan.skippedSeed.push(item.id);
      continue;
    }
    if (!cloud) {
      plan.toPush.push(item);
      continue;
    }
    const localT = time(item.updatedAt);
    const cloudT = time(cloud.updated_at);
    if (localT !== null && cloudT !== null && localT > cloudT) plan.toPush.push(item);
    else plan.conflicts.push({ id: item.id, name: item.name, local: item, cloud, reason: cloudT === null || localT === null ? "unknown edit time" : "cloud copy is newer" });
  }
  return plan;
}

// A download has no common server revision or last-synced baseline. A differing
// existing record therefore always needs reconciliation; device clocks are not
// sufficient authority to replace it. Timestamps only explain the conflict.
function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function archiveState(value) {
  if (value === true || value === false) return value;
  if (value === 1 || value === "1" || (typeof value === "string" && value.trim().toLowerCase() === "true")) return true;
  if (value === 0 || value === "0" || (typeof value === "string" && value.trim().toLowerCase() === "false")) return false;
  return null;
}

// PostgREST numeric values may be numbers or decimal strings. No coercion of
// null, booleans, objects, hexadecimal or blank strings into selling prices.
function downloadPrice(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const price = Number(value);
  return Number.isFinite(price) && price >= 0 ? price : null;
}

export function planCatalogPull(localItems, cloudRows) {
  const plan = { added: [], changed: [], same: 0, localOnly: [], invalid: [], conflicts: [] };
  if (!Array.isArray(localItems) || !Array.isArray(cloudRows)) {
    plan.invalid.push({ reason: "Catalog response is not a list." });
    return plan;
  }
  const localById = new Map();
  const localCounts = new Map();
  const cloudCounts = new Map();
  for (const i of localItems) {
    if (!record(i) || typeof i.id !== "string" || !i.id.trim()) continue;
    localById.set(i.id, i);
    localCounts.set(i.id, (localCounts.get(i.id) || 0) + 1);
  }
  for (const row of cloudRows) {
    if (record(row) && typeof row.id === "string") cloudCounts.set(row.id, (cloudCounts.get(row.id) || 0) + 1);
  }
  cloudRows.forEach((row, index) => {
    // Report positions and fixed reasons only, never arbitrary response values.
    const reject = (reason) => plan.invalid.push({ row: index + 1, reason });
    if (!record(row) || typeof row.id !== "string" || !row.id.trim()) return reject("Missing or invalid product ID.");
    if (cloudCounts.get(row.id) !== 1) return reject("Duplicate product ID in download.");
    if (localCounts.get(row.id) > 1) return reject("Duplicate product ID on this device; reconcile first.");
    const price = downloadPrice(row.price);
    if (price === null) return reject("Missing or invalid selling price.");
    if (typeof row.name !== "string" || !row.name.trim()) return reject("Missing or invalid product name.");
    for (const f of ["brand", "category", "size", "note"]) {
      if (row[f] !== undefined && row[f] !== null && typeof row[f] !== "string") return reject("Invalid product text field.");
    }
    const local = localById.get(row.id);
    const missingActive = !Object.prototype.hasOwnProperty.call(row, "active");
    const active = missingActive ? (local ? archiveState(local.active === undefined ? true : local.active) : null) : archiveState(row.active);
    if (active === null) return reject(missingActive ? "Archive state missing for a new product." : "Invalid archive state.");
    // Copy only known catalog fields. Raw input cannot carry costs or tokens
    // into the device through this path. A missing timestamp stays unknown.
    const safe = { id: row.id, name: row.name, price, active, updated_at: typeof row.updated_at === "string" ? row.updated_at : null };
    for (const f of ["brand", "category", "size", "note"]) safe[f] = row[f] ?? "";
    if (!local) plan.added.push(safe);
    else if (downloadPrice(local.price) !== null && sameShared(local, safe) && archiveState(local.active === undefined ? true : local.active) === active) plan.same++;
    else {
      const localT = time(local.updatedAt);
      const cloudT = time(safe.updated_at);
      const reason = localT === null || cloudT === null ? "Unknown edit time; reconcile manually."
        : cloudT < localT ? "Downloaded copy is older; local record kept."
        : cloudT === localT ? "Different records at the same edit time; reconcile manually."
        : "No shared revision to resolve edits safely; reconcile manually.";
      plan.conflicts.push({ id: row.id, row: index + 1, reason });
    }
  });
  plan.localOnly = [...localById.keys()].filter((id) => !cloudCounts.has(id));
  return plan;
}

// Revalidate at apply time. Never overwrite an ID that appeared locally after
// the preview (including another tab), and never apply old/handcrafted updates.
export function applyCatalogPull(rawItems, plan) {
  const items = rawItems.slice();
  const checked = planCatalogPull(rawItems, Array.isArray(plan.added) ? plan.added : []);
  for (const row of checked.added) {
    items.push({
      id: row.id, name: row.name, brand: row.brand, category: row.category,
      size: row.size, price: row.price, note: row.note, active: row.active,
      updatedAt: row.updated_at,
      baseUnit: null, unitVerifiedAt: null, cost: null, lowStockThreshold: null,
    });
  }
  return items;
}
