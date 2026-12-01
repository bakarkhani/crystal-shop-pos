import { test } from "node:test";
import assert from "node:assert/strict";
import * as h from "../lib/salesHistory.js";

const L = (y, mo, d, hh = 12, mi = 0) => new Date(y, mo - 1, d, hh, mi).toISOString();
const now = new Date(2026, 9, 27, 10, 0);
const recs = [
  { id: "late-yday", dateISO: L(2026, 10, 26, 23, 59), lines: [{ name: "A", qty: 2, unitPrice: 50, lineTotal: 100 }], total: 100, amountReceived: 100, change: 0 },
  { id: "early-today", dateISO: L(2026, 10, 27, 0, 0), lines: [{ name: "B", qty: 1, unitPrice: 30, lineTotal: 30 }], total: 30, amountReceived: 50, change: 20 },
  { id: "legacy-short", dateISO: L(2026, 10, 27, 9, 0), lines: [{ name: "C", qty: 1, unitPrice: 35, lineTotal: 35 }], total: 35, amountReceived: 0, change: -35 },
];
const sales = h.sortNewestFirst(recs.map(h.normalizeSale));
const ids = (f) => h.filterSales(sales, h.getDateRange(f, now)).map((s) => s.id).join();

test("local-day filters include 00:00 and 23:59 boundaries; end date inclusive", () => {
  assert.equal(ids({ mode: "today" }), "legacy-short,early-today");
  assert.equal(ids({ mode: "yesterday" }), "late-yday");
  assert.equal(ids({ mode: "range", start: "2026-10-26", end: "2026-10-26" }), "late-yday");
  assert.ok(h.getDateRange({ mode: "range", start: "2026-10-27", end: "2026-10-01" }).error);
});

test("summary uses stored values; a legacy negative change counts as 0 returned", () => {
  const s = h.summarizeSales(h.filterSales(sales, h.getDateRange({ mode: "today" }, now)));
  assert.deepEqual([s.revenue, s.count, s.units, s.received, s.change], [65, 2, 2, 50, 20]);
  const empty = h.summarizeSales([]);
  assert.ok(Object.values(empty).every(Number.isFinite));
});

test("malformed legacy records are shown, flagged and never mutated", () => {
  const bad = [null, "oops", {}, { id: 7, dateISO: "x", lines: "x", total: "abc" }, { id: "t", dateISO: L(2026, 10, 27), lines: [{ name: "E", qty: "2", unitPrice: "15" }] }];
  const snapshot = JSON.stringify(bad);
  const norm = bad.map(h.normalizeSale);
  assert.equal(JSON.stringify(bad), snapshot);
  assert.ok(norm[0].issues.includes("Record is not a sale"));
  assert.equal(norm[3].id, "7");
  assert.equal(norm[4].total, 30);
  assert.ok(Object.values(h.summarizeSales(norm)).every(Number.isFinite));
  assert.equal(h.formatRs(NaN), "—");
});
