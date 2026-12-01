import { useEffect, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { isDemoMode } from "../lib/dataMode";
import { createDemoStorage } from "../lib/demoStorage";
import { getItems } from "../lib/store";
import { buildValuation, summarizeFinancials } from "../lib/financials";
import { formatRs } from "../lib/salesHistory";

function FinancialsPage() {
  const [report, setReport] = useState(null);
  const [valuation, setValuation] = useState([]);
  const [status, setStatus] = useState("");
  function load() {
    if (!isDemoMode()) { setStatus("Financial views are restricted to isolated Demo Mode until trusted owner authorization exists."); return; }
    try { const state = createDemoStorage(window.localStorage); const doc = { sales: state.read("sales"), returns: state.read("returns"), expenses: state.read("expenses"), inventory: state.read("inventory"), costPools: state.read("costPools") }; setReport(summarizeFinancials(doc.sales, doc.returns, { expenses: doc.expenses })); setValuation(buildValuation(getItems(), doc.inventory, doc.costPools)); setStatus(""); } catch (error) { setStatus(error.message || "Financial data could not be read safely."); }
  }
  useEffect(load, []);
  return <><Head><title>Financials | Crystal Shop</title></Head><Nav title="Financials" /><main className="container"><div className="card"><h2>Financial foundation</h2><p className="hint">Demo-only owner view. Values use recorded purchase-cost snapshots and remain incomplete when costs are unknown.</p>{status && <p className="error-text">{status}</p>}{report && <div className="summary-grid"><div className="card summary-tile"><div className="item-meta">Gross sales</div><div className="item-price">{formatRs(report.grossSales)}</div></div><div className="card summary-tile"><div className="item-meta">Discounts</div><div className="item-price">{formatRs(report.discounts)}</div></div><div className="card summary-tile"><div className="item-meta">Refunds</div><div className="item-price">{formatRs(report.refunds)}</div></div><div className="card summary-tile"><div className="item-meta">Known COGS</div><div className="item-price">{formatRs(report.knownCogs)}</div></div><div className="card summary-tile"><div className="item-meta">Gross profit</div><div className="item-price">{report.grossProfit === null ? "Incomplete" : formatRs(report.grossProfit)}</div></div><div className="card summary-tile"><div className="item-meta">Operating expenses</div><div className="item-price">{formatRs(report.operatingExpenses)}</div></div><div className="card summary-tile"><div className="item-meta">Operating profit</div><div className="item-price">{report.operatingProfit === null ? "Incomplete" : formatRs(report.operatingProfit)}</div></div><div className="card summary-tile"><div className="item-meta">Cost coverage</div><div className="item-price">{report.incompleteSales ? `${report.incompleteSales} incomplete sale(s)` : "Complete"}</div></div></div>}</div><div className="card"><h2>Inventory valuation</h2>{valuation.length === 0 ? <p className="hint">No confirmed inventory.</p> : <div className="table-wrap"><table><thead><tr><th>Product</th><th>Unit</th><th>Qty</th><th>Avg cost</th><th>Known value</th><th>Missing cost qty</th><th>Potential retail</th></tr></thead><tbody>{valuation.map((row) => <tr key={`${row.productId}-${row.sellingUnit}`}><td>{row.name}<small>{row.brand} {row.size}</small></td><td>{row.sellingUnit}</td><td>{row.quantity}</td><td>{row.weightedAverageCost === null ? "Unknown" : formatRs(row.weightedAverageCost)}</td><td>{row.knownValue === null ? "Incomplete" : formatRs(row.knownValue)}</td><td>{row.missingCostQuantity}</td><td>{formatRs(row.sellingValue)}</td></tr>)}</tbody></table></div>}</div></main></>;
}
export default function Financials() { return <RequireAuth role="owner"><FinancialsPage /></RequireAuth>; }
