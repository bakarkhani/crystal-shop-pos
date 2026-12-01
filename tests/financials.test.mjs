import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFinancials } from "../lib/financials.js";

test("financial summary keeps unknown-cost sales incomplete and separates refunds", () => {
  const report = summarizeFinancials([
    { dateISO: "2026-01-01T10:00:00Z", grossTotal: 100, totalDiscount: 5, total: 95, totalCogs: 60, cogsComplete: true },
    { dateISO: "2026-01-01T11:00:00Z", grossTotal: 50, totalDiscount: 0, total: 50, totalCogs: null, cogsComplete: false },
  ], [{ recordedAt: "2026-01-01T12:00:00Z", refundAmount: 20 }], { expenses: [{ expenseDate: "2026-01-01", amount: 15 }] });
  assert.equal(report.grossSales, 150);
  assert.equal(report.discounts, 5);
  assert.equal(report.refunds, 20);
  assert.equal(report.knownCogs, 60);
  assert.equal(report.grossProfit, null);
  assert.equal(report.incompleteSales, 1);
  assert.equal(report.operatingExpenses, 15);
  assert.equal(report.operatingProfit, null);
});
