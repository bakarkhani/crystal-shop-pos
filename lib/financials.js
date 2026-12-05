import { inventoryValuation } from "./costing.js";

export function summarizeFinancials(sales = [], returns = [], { start = null, end = null, expenses = [] } = {}) {
  const inRange = (date) => { const key = date ? new Date(date).toISOString().slice(0, 10) : null; return (!start || (key && key >= start)) && (!end || (key && key <= end)); };
  const selected = sales.filter((sale) => inRange(sale.dateISO));
  const returnRows = returns.filter((record) => inRange(record.recordedAt));
  const grossSales = selected.reduce((sum, sale) => sum + Number(sale.grossTotal ?? sale.total ?? 0), 0);
  const discounts = selected.reduce((sum, sale) => sum + Number(sale.totalDiscount ?? 0), 0);
  const refunds = returnRows.reduce((sum, record) => sum + Number(record.refundAmount || 0), 0);
  const knownCogs = selected.filter((sale) => sale.cogsComplete === true).reduce((sum, sale) => sum + Number(sale.totalCogs || 0), 0);
  const cogsRestored = returnRows.reduce((sum, record) => sum + (record.lines || []).reduce((lineSum, line) => {
    if (line.condition !== "unopened_resellable") return lineSum;
    const reversal = Number(line.costReversalAmount || 0);
    if (!Number.isFinite(reversal)) return lineSum;
    const quantity = Number(line.quantity || 0);
    return lineSum + (reversal * (quantity > 0 ? quantity : 1));
  }, 0), 0);
  const adjustedKnownCogs = Math.max(0, knownCogs - cogsRestored);
  const incompleteSales = selected.filter((sale) => sale.cogsComplete !== true).length;
  const netSales = selected.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const netAfterRefunds = netSales - refunds;
  const operatingExpenses = expenses.filter((expense) => inRange(expense.expenseDate)).reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const grossProfit = incompleteSales ? null : netAfterRefunds - adjustedKnownCogs;
  return { grossSales, discounts, netSales, refunds, netAfterRefunds, knownCogs: adjustedKnownCogs, cogsRestored, grossProfit, operatingExpenses, operatingProfit: grossProfit === null ? null : grossProfit - operatingExpenses, incompleteSales, saleCount: selected.length };
}

export function buildValuation(items, inventory, pools) {
  return inventoryValuation(items, inventory, pools).flatMap((entry) => entry.rows.map((row) => ({ productId: entry.item?.id || entry.stock.productId, name: entry.item?.name || entry.stock.productId, brand: entry.item?.brand || "", category: entry.item?.category || "", size: entry.item?.size || "", sellingUnit: row.unit, quantity: row.quantity, weightedAverageCost: row.weightedAverageCost, knownValue: row.knownCost, missingCostQuantity: row.missingCostQuantity, sellingValue: row.quantity * Number(row.unit === "pack" ? (entry.item?.regularPackPrice ?? entry.item?.price ?? 0) : row.unit === "loose" ? (entry.item?.regularLoosePrice ?? 0) : (entry.item?.price ?? 0)) })));
}
