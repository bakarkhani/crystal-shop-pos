// Pure helpers for the Sales History page (pages/sales.js). Nothing here
// touches storage — callers pass in the array from getSales() — and stored
// records are never modified, only copied into a display-safe shape.

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function toNumber(value) {
  if ((typeof value !== "number" && typeof value !== "string") || (typeof value === "string" && !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// "YYYY-MM-DD" in the device's local time zone (same format as <input type="date">).
export function localDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseSaleDate(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeLine(raw) {
  const line = raw && typeof raw === "object" ? raw : {};
  const qty = toNumber(line.qty);
  const unitPrice = toNumber(line.unitPrice);
  let lineTotal = toNumber(line.lineTotal);
  if (lineTotal === null && qty !== null && unitPrice !== null) lineTotal = qty * unitPrice;
  return {
    id: typeof line.id === "string" ? line.id : null,
    productId: typeof line.productId === "string" ? line.productId : null,
    name: typeof line.name === "string" && line.name ? line.name : "Unknown item",
    brand: typeof line.brand === "string" ? line.brand : "",
    category: typeof line.category === "string" ? line.category : "",
    productFamily: typeof line.productFamily === "string" ? line.productFamily : "",
    size: typeof line.size === "string" ? line.size : "",
    packType: typeof line.packType === "string" ? line.packType : "",
    sellingUnit: typeof line.sellingUnit === "string" ? line.sellingUnit : "unit",
    qty,
    unitPrice: unitPrice ?? toNumber(line.actualUnitPrice ?? line.regularUnitPrice),
    regularUnitPrice: toNumber(line.regularUnitPrice),
    actualUnitPrice: toNumber(line.actualUnitPrice),
    lineDiscount: toNumber(line.lineDiscount),
    billDiscount: toNumber(line.billDiscount),
    lineTotal,
  };
}

export function normalizeSale(record, index) {
  const isObject = record !== null && typeof record === "object" && !Array.isArray(record);
  const r = isObject ? record : {};
  const date = parseSaleDate(r.dateISO);
  const lines = Array.isArray(r.lines) ? r.lines.map(normalizeLine) : [];

  // Prefer the stored total; only fall back to the stored line totals.
  let total = toNumber(r.total);
  const totalFromLines = total === null && lines.some((l) => l.lineTotal !== null);
  if (totalFromLines) total = lines.reduce((sum, l) => sum + (l.lineTotal ?? 0), 0);

  const issues = [];
  if (!isObject) {
    issues.push("Record is not a sale");
  } else {
    if (!date) issues.push("Missing or invalid date");
    if (!Array.isArray(r.lines)) issues.push("No item lines saved");
    if (toNumber(r.total) === null) {
      issues.push(totalFromLines ? "Total missing, added up from saved lines" : "Total missing");
    }
  }

  const hasId = r.id !== undefined && r.id !== null && r.id !== "";
  return {
    key: `${index}-${hasId ? String(r.id) : ""}`,
    index,
    id: hasId ? String(r.id) : null,
    date,
    dateKey: date ? localDateKey(date) : null,
    lines,
    units: lines.reduce((sum, l) => sum + (l.qty ?? 0), 0),
    total,
    amountReceived: toNumber(r.amountReceived),
    change: toNumber(r.change),
    grossTotal: toNumber(r.grossTotal),
    totalDiscount: toNumber(r.totalDiscount),
    paymentMethod: typeof r.paymentMethod === "string" ? r.paymentMethod : "cash",
    actor: typeof r.actor === "string" ? r.actor : "",
    demo: r.demo === true,
    synced: r.synced === true,
    issues,
  };
}

// Newest first; undated records go last, keeping their stored order.
export function sortNewestFirst(sales) {
  return [...sales].sort((a, b) => {
    if (a.date && b.date) return b.date - a.date || a.index - b.index;
    if (a.date) return -1;
    if (b.date) return 1;
    return a.index - b.index;
  });
}

// filter: { mode: "all" | "today" | "yesterday" | "date" | "range", date, start, end }
// Returns inclusive local date keys; a null bound is open-ended.
export function getDateRange(filter, now = new Date()) {
  const valid = (k) => typeof k === "string" && DATE_KEY_RE.test(k);
  switch (filter.mode) {
    case "today": {
      const key = localDateKey(now);
      return { start: key, end: key, error: "" };
    }
    case "yesterday": {
      const key = localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
      return { start: key, end: key, error: "" };
    }
    case "date":
      if (!valid(filter.date)) return { start: null, end: null, error: "Pick a date." };
      return { start: filter.date, end: filter.date, error: "" };
    case "range": {
      const start = valid(filter.start) ? filter.start : null;
      const end = valid(filter.end) ? filter.end : null;
      if (!start && !end) return { start, end, error: "Pick a start and/or end date." };
      if (start && end && start > end) {
        return { start, end, error: "Start date is after end date." };
      }
      return { start, end, error: "" };
    }
    default:
      return { start: null, end: null, error: "" };
  }
}

export function filterSales(sales, range) {
  if (range.error) return [];
  if (!range.start && !range.end) return sales;
  return sales.filter(
    (s) =>
      s.dateKey !== null &&
      (!range.start || s.dateKey >= range.start) &&
      (!range.end || s.dateKey <= range.end)
  );
}

export function summarizeSales(sales) {
  let revenue = 0;
  let units = 0;
  let received = 0;
  let change = 0;
  sales.forEach((s) => {
    revenue += s.total ?? 0;
    units += s.units;
    received += s.amountReceived ?? 0;
    // A negative stored change means the customer paid short; nothing was returned.
    change += Math.max(0, s.change ?? 0);
  });
  const count = sales.length;
  return { count, revenue, units, average: count > 0 ? revenue / count : 0, received, change };
}

export function formatRs(value) {
  return Number.isFinite(value) ? `Rs. ${Math.round(value * 100) / 100}` : "—";
}
