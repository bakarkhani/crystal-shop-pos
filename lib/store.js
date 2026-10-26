import { buildSeedItems } from "./seedData";

const ITEMS_KEY = "crystal_items";
const SALES_KEY = "crystal_sales";

function isBrowser() {
  return typeof window !== "undefined";
}

function read(key, fallback) {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.error("store read error", key, e);
    return fallback;
  }
}

function write(key, value) {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error("store write error", key, e);
  }
}

// ---------- Items ----------

export function getItems() {
  let items = read(ITEMS_KEY, null);
  if (!items) {
    items = buildSeedItems();
    write(ITEMS_KEY, items);
  }
  return items;
}

export function saveItems(items) {
  write(ITEMS_KEY, items);
}

export function upsertItem(item) {
  const items = getItems();
  const now = new Date().toISOString();
  const idx = items.findIndex((i) => i.id === item.id);
  if (idx >= 0) {
    items[idx] = { ...items[idx], ...item, updatedAt: now };
  } else {
    items.push({
      id: item.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: item.name || "",
      brand: item.brand || "",
      category: item.category || "",
      size: item.size || "",
      price: Number(item.price) || 0,
      note: item.note || "",
      updatedAt: now,
    });
  }
  saveItems(items);
  return items;
}

export function deleteItem(id) {
  const items = getItems().filter((i) => i.id !== id);
  saveItems(items);
  return items;
}

export function searchItems(query) {
  const items = getItems();
  if (!query || !query.trim()) return items;
  const q = query.trim().toLowerCase();
  return items.filter((i) =>
    [i.name, i.brand, i.category, i.size, i.note]
      .filter(Boolean)
      .some((f) => f.toLowerCase().includes(q))
  );
}

// ---------- CSV import/export (bridge to/from Excel) ----------

const CSV_HEADERS = ["id", "name", "brand", "category", "size", "price", "note", "updatedAt"];

export function itemsToCSV(items) {
  const escape = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [CSV_HEADERS.join(",")];
  items.forEach((i) => {
    rows.push(CSV_HEADERS.map((h) => escape(i[h])).join(","));
  });
  return rows.join("\n");
}

export function csvToItems(csvText) {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCSVLine(lines[0]);
  const items = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCSVLine(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => (obj[h] = cells[idx] ?? ""));
    items.push({
      id: obj.id || `local-${Date.now()}-${i}`,
      name: obj.name || "",
      brand: obj.brand || "",
      category: obj.category || "",
      size: obj.size || "",
      price: Number(obj.price) || 0,
      note: obj.note || "",
      updatedAt: obj.updatedAt || new Date().toISOString(),
    });
  }
  return items;
}

function parseCSVLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

// ---------- Sales (POS log) ----------

export function getSales() {
  return read(SALES_KEY, []);
}

export function addSale(sale) {
  const sales = getSales();
  const record = {
    id: `sale-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dateISO: new Date().toISOString(),
    synced: false,
    ...sale,
  };
  sales.unshift(record);
  write(SALES_KEY, sales);
  return record;
}

export function markSalesSynced(ids) {
  const sales = getSales().map((s) => (ids.includes(s.id) ? { ...s, synced: true } : s));
  write(SALES_KEY, sales);
}
