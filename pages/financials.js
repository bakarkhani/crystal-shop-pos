import { useEffect, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { createDemoStorage } from "../lib/demoStorage";
import { getItems } from "../lib/store";
import { buildValuation, summarizeFinancials } from "../lib/financials";
import { formatRs } from "../lib/salesHistory";
import { fetchFinancialData, fetchInventoryData, fetchSharedProducts, supabaseEnabled } from "../lib/supabase";

function FinancialsPage() {
  const [report, setReport] = useState(null);
  const [valuation, setValuation] = useState([]);
  const [status, setStatus] = useState("");
  async function load() {
    if (!isDemoMode() && supabaseEnabled) {
      const [financial, inventory, products] = await Promise.all([fetchFinancialData(), fetchInventoryData(), fetchSharedProducts()]);
      if (!financial.ok) { setStatus(financial.reason || "Authoritative financial data could not be loaded."); setReport(null); setValuation([]); return; }
      const lineBySale = new Map();
      financial.saleLines.forEach((line) => {
        const rows = lineBySale.get(line.sale_id) || [];
        rows.push({ id: line.id, productId: line.product_variant_id, sellingUnit: line.selling_unit, quantity: Number(line.quantity), qty: Number(line.quantity), actualUnitPrice: Number(line.actual_unit_price), unitCostCents: line.purchase_cost_snapshot === null ? null : Math.round(Number(line.purchase_cost_snapshot) * 100), cogsComplete: line.cost_complete, cogs: Number(line.cogs || 0), lineTotalCents: Math.round(Number(line.line_total) * 100) });
        lineBySale.set(line.sale_id, rows);
      });
      const sales = financial.sales.map((sale) => {
        const lines = lineBySale.get(sale.id) || [];
        return { id: sale.id, dateISO: sale.date_iso, lines, grossTotal: Number(sale.total), totalDiscount: 0, total: Number(sale.total), totalCogs: lines.reduce((sum, line) => sum + Number(line.cogs || 0), 0), cogsComplete: lines.every((line) => line.cogsComplete) };
      });
      const returns = financial.returns.map((record) => ({
        id: record.id, saleId: record.sale_id, refundAmount: Number(record.refund_total), recordedAt: record.created_at,
        lines: financial.returnLines.filter((line) => line.return_id === record.id).map((line) => ({
          quantity: Number(line.quantity),
          condition: line.condition,
          costReversalAmount: line.cost_reversal === null ? 0 : Number(line.cost_reversal),
        })),
      }));
      const reportValue = summarizeFinancials(sales, returns, { expenses: financial.expenses });
      setReport(reportValue);
      const items = products.ok ? products.products.map((row) => {
        const variant = row.variant || {};
        const prices = row.prices || {};
        return { id: row.id, name: row.name, brand: row.brand, category: row.category, size: row.size, active: row.active, piecesPerPack: variant.pieces_per_pack,
          regularPackPrice: prices.regular_pack, regularLoosePrice: prices.regular_loose, price: prices.regular_unit };
      }) : [];
      const inventoryRows = inventory.balances.map((row) => ({ productId: row.product_variant_id, sealedPacks: Number(row.sealed_packs), loosePieces: Number(row.loose_pieces), individualUnits: Number(row.individual_units), confirmed: row.confirmation_status === "confirmed" }));
      const pools = inventory.costPools.map((row) => ({ productId: row.product_variant_id, sellingUnit: row.selling_unit, knownQuantity: Number(row.known_quantity), unknownQuantity: Number(row.unknown_quantity), knownCost: Number(row.known_value), weightedAverageCost: row.average_unit_cost === null ? null : Number(row.average_unit_cost) }));
      setValuation(buildValuation(items, inventoryRows, pools));
      setStatus("");
      return;
    }
    try { const state = createDemoStorage(window.localStorage); const doc = { sales: state.read("sales"), returns: state.read("returns"), expenses: state.read("expenses"), inventory: state.read("inventory"), costPools: state.read("costPools") }; setReport(summarizeFinancials(doc.sales, doc.returns, { expenses: doc.expenses })); setValuation(buildValuation(getItems(), doc.inventory, doc.costPools)); setStatus(""); } catch (error) { setStatus(error.message || "Financial data could not be read safely."); }
  }
  useEffect(() => { void load(); }, []);
  return <><Head><title>Financials | Crystal Shop</title></Head><Nav title="Financials" /><main className="container"><div className="card"><h2>Financial foundation</h2><p className="hint">{isDemoMode() ? "Demo-only owner view." : "Authoritative owner view from committed sales, returns, expenses and cost pools."} Values remain incomplete when acquisition costs are unknown.</p>{status && <p className="error-text">{status}</p>}{report && <div className="summary-grid"><div className="card summary-tile"><div className="item-meta">Gross sales</div><div className="item-price">{formatRs(report.grossSales)}</div></div><div className="card summary-tile"><div className="item-meta">Discounts</div><div className="item-price">{formatRs(report.discounts)}</div></div><div className="card summary-tile"><div className="item-meta">Refunds</div><div className="item-price">{formatRs(report.refunds)}</div></div><div className="card summary-tile"><div className="item-meta">Known COGS</div><div className="item-price">{formatRs(report.knownCogs)}</div></div><div className="card summary-tile"><div className="item-meta">Gross profit</div><div className="item-price">{report.grossProfit === null ? "Incomplete" : formatRs(report.grossProfit)}</div></div><div className="card summary-tile"><div className="item-meta">Operating expenses</div><div className="item-price">{formatRs(report.operatingExpenses)}</div></div><div className="card summary-tile">  <div className="item-meta">Net profit</div><div className="item-price">{report.operatingProfit === null ? "Incomplete" : formatRs(report.operatingProfit)}</div></div><div className="card summary-tile"><div className="item-meta">Cost coverage</div><div className="item-price">{report.incompleteSales ? `${report.incompleteSales} incomplete sale(s)` : "Complete"}</div></div></div>}</div><div className="card"><h2>Inventory valuation</h2>{valuation.length === 0 ? <p className="hint">No confirmed inventory.</p> : <div className="table-wrap"><table><thead><tr><th>Product</th><th>Unit</th><th>Qty</th><th>Avg cost</th><th>Known value</th><th>Missing cost qty</th><th>Potential retail</th></tr></thead><tbody>{valuation.map((row) => <tr key={`${row.productId}-${row.sellingUnit}`}><td>{row.name}<small>{row.brand} {row.size}</small></td><td>{row.sellingUnit}</td><td>{row.quantity}</td><td>{row.weightedAverageCost === null ? "Unknown" : formatRs(row.weightedAverageCost)}</td><td>{row.knownValue === null ? "Incomplete" : formatRs(row.knownValue)}</td><td>{row.missingCostQuantity}</td><td>{formatRs(row.sellingValue)}</td></tr>)}</tbody></table></div>}</div></main></>;
}
export default function Financials() { return <RequireAuth role="owner"><FinancialsPage /></RequireAuth>; }
