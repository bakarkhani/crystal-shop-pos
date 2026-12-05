import { isDemoMode as isDemoModeBase, isLocalOnlyMode, DEMO_KEY } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import SectionLinks from "../components/SectionLinks";
import RequireAuth from "../components/RequireAuth";
import { getSales, getSalesReadError, getPendingSales, exportBackup } from "../lib/store";
import { downloadJSON, stamp } from "../lib/download";
import { supabaseEnabled, fetchFinancialData, callTrustedOperation } from "../lib/supabase";
import { onSyncStatus } from "../lib/sync";
import {
  normalizeSale,
  sortNewestFirst,
  getDateRange,
  filterSales,
  summarizeSales,
  formatRs,
  localDateKey,
} from "../lib/salesHistory";
import { createDemoReturn, getDemoReturns, returnStatus } from "../lib/returns";
import { receiptHtml } from "../lib/receipt";
import { getLocalPersistence } from "../lib/localDatabase";

const FILTERS = [
  ["all", "All"],
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["date", "Pick a date"],
  ["range", "Date range"],
];

function formatDateTime(date) {
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function SalesPage() {
  const [sales, setSales] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ mode: "all", date: "", start: "", end: "" });
  const [expanded, setExpanded] = useState({});
  const [returns, setReturns] = useState([]);
  const [search, setSearch] = useState("");
  const [returnFilter, setReturnFilter] = useState("all");

  async function load() {
    if (!isDemoMode() && supabaseEnabled) {
      const result = await fetchFinancialData();
      if (!result.ok) { setError(result.reason || "Shared sales could not be loaded."); setLoaded(true); return; }
      const lineBySale = new Map();
      result.saleLines.forEach((line) => {
        const rows = lineBySale.get(line.sale_id) || [];
        rows.push({ id: line.id, productId: line.product_variant_id, name: line.product_snapshot?.name || line.product_snapshot?.family || line.product_snapshot?.item_id || line.product_variant_id, brand: line.product_snapshot?.brand || "", category: "", size: line.product_snapshot?.size || line.product_snapshot?.diaper_size || "", sellingUnit: line.selling_unit, qty: Number(line.quantity), unitPrice: Number(line.actual_unit_price), actualUnitPrice: Number(line.actual_unit_price), lineTotal: Number(line.line_total), cogsComplete: line.cost_complete, cogs: Number(line.cogs || 0) });
        lineBySale.set(line.sale_id, rows);
      });
      const refundBySale = new Map();
      result.returns.forEach((record) => refundBySale.set(record.sale_id, (refundBySale.get(record.sale_id) || 0) + Number(record.refund_total)));
      const sharedSales = result.sales.map((sale) => ({
        id: sale.id, dateISO: sale.date_iso, lines: lineBySale.get(sale.id) || [], total: Number(sale.total), grossTotal: Number(sale.total), amountReceived: Number(sale.amount_received), change: Number(sale.change),
        cogsComplete: (lineBySale.get(sale.id) || []).every((line) => line.cogsComplete), totalCogs: (lineBySale.get(sale.id) || []).reduce((sum, line) => sum + line.cogs, 0),
        synced: true,
      }));
      setError("");
      setSales(sortNewestFirst(sharedSales.map(normalizeSale)));
      setReturns(result.returns.map((record) => ({
        id: record.id, operationId: record.operation_id, saleId: record.sale_id, refundAmount: Number(record.refund_total), refundMethod: record.refund_method, reason: record.reason, recordedAt: record.created_at,
        lines: result.returnLines.filter((line) => line.return_id === record.id).map((line) => ({ saleLineId: line.sale_line_id, quantity: Number(line.quantity), condition: line.condition, refundAmount: Number(line.refund_amount), costReversalAmount: Number(line.cost_reversal || 0) })),
      })));
      setLoaded(true);
      return;
    }
    try {
      const readError = getSalesReadError();
      const raw = getSales();
      if (readError || !Array.isArray(raw)) {
        setError(readError || "Saved sales data is not a list of sales.");
        setSales([]);
      } else {
        setError("");
        setSales(sortNewestFirst(raw.map(normalizeSale)));
      }
      setReturns(getDemoReturns());
    } catch (e) {
      setError(`Sales could not be loaded (${e.message || e}).`);
      setSales([]);
    }
    setLoaded(true);
  }

  useEffect(() => {
    load();
    // Auto-sync can finish after this page loads; re-read so sync badges stay current.
    const unsubscribe = onSyncStatus((status) => {
      if (status.state === "ok" || status.state === "failed") load();
    });
    const onStorage = (e) => { if (!e.key || e.key === (isDemoMode() ? DEMO_KEY : "crystal_sales")) load(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", load);
      unsubscribe();
    };
  }, []);

  const range = getDateRange(filter);
  const filtered = useMemo(() => filterSales(sales, range).filter((sale) => {
    const status = returnStatus(sale, returns).code;
    const text = [sale.id, ...sale.lines.map((line) => `${line.name} ${line.brand} ${line.category}`)].join(" ").toLowerCase();
    return (!search || text.includes(search.toLowerCase())) && (returnFilter === "all" || status === returnFilter);
  }), [sales, range.start, range.end, range.error, returns, search, returnFilter]);
  const summary = useMemo(() => summarizeSales(filtered), [filtered]);
  const undatedCount = sales.filter((s) => !s.date).length;

  function selectMode(mode) {
    setFilter((f) => ({ ...f, mode, date: mode === "date" && !f.date ? localDateKey(new Date()) : f.date }));
  }

  function toggle(key) {
    setExpanded((e) => ({ ...e, [key]: !e[key] }));
  }

  function printReceipt(sale) {
    const popup = window.open("", "_blank", "noopener,noreferrer,width=420,height=700");
    if (!popup) return;
    popup.document.write(receiptHtml(sale));
    popup.document.close();
    popup.focus();
    popup.print();
  }

  async function returnLine(sale, lineIndex) {
    const line = sale.lines[lineIndex];
    const already = returns.filter((record) => record.saleId === sale.id).flatMap((record) => record.lines || []).filter((entry) => entry.saleLineIndex === lineIndex).reduce((sum, entry) => sum + (entry.quantity || 0), 0);
    const remaining = (line.qty || 0) - already;
    if (remaining < 1) return;
    const quantity = Number(window.prompt(`Quantity to return (1-${remaining})`, String(remaining)));
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > remaining) return;
    const reason = window.prompt("Return reason (required)", "Customer return");
    if (!reason?.trim()) return;
    const condition = window.prompt("Condition: unopened_resellable, opened_inspection, damaged, or unsuitable", "unopened_resellable");
    if (!isDemoMode() && supabaseEnabled) {
      const line = sale.lines[lineIndex];
      const result = await callTrustedOperation("return", {
        operation_id: crypto.randomUUID(),
        sale_id: sale.id,
        reason: reason.trim(),
        refund_method: "bank",
        lines: [{ sale_line_id: line.id, quantity, selling_unit: line.sellingUnit, condition }],
      });
      if (!result.ok) { window.alert(result.reason); return; }
      await load();
      return;
    }
    const result = createDemoReturn({ operationId: `return-${sale.id}-${lineIndex}-${Date.now()}`, saleId: sale.id, lines: [{ saleLineIndex: lineIndex, quantity, condition }], reason });
    if (!result.ok) window.alert(result.error);
    else { await getLocalPersistence(); await load(); }
  }

  return (
    <>
      <Head>
        <title>Sales History — Crystal Shop</title>
      </Head>
      <Nav title="Sales History" />
      <div className="container">
        <SectionLinks section="sales" />
        <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
          {isDemoMode() ? "Demonstration transactions only. Business sales are not included." : "Sales recorded on this device. Dates and times use this device's clock."}
        </p>
        <div className="toolbar">
          <input aria-label="Search sales" placeholder="Search receipt, product or brand" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select aria-label="Return status" value={returnFilter} onChange={(e) => setReturnFilter(e.target.value)}><option value="all">All return statuses</option><option value="completed">Completed</option><option value="partially_returned">Partially returned</option><option value="fully_returned">Fully returned</option></select>
        </div>
        <div className="toolbar">
          <button type="button" className="btn secondary" onClick={() => downloadJSON(`crystal-shop-pending-sales-${stamp()}.json`, { app: "crystal-shop-pos", exportedAt: new Date().toISOString(), pendingSales: getPendingSales() })}>
            Download pending sales
          </button>
          <button type="button" className="btn secondary" onClick={() => downloadJSON(`crystal-shop-backup-${stamp()}.json`, exportBackup())}>
            Download full backup
          </button>
        </div>

        <div className="toolbar">
          {FILTERS.map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`btn${filter.mode === mode ? "" : " secondary"}`}
              onClick={() => selectMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>

        {filter.mode === "date" && (
          <div className="field">
            <label htmlFor="sales-date">Date</label>
            <input
              id="sales-date"
              type="date"
              value={filter.date}
              onChange={(e) => setFilter((f) => ({ ...f, date: e.target.value }))}
            />
          </div>
        )}
        {filter.mode === "range" && (
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div>
              <label htmlFor="sales-start">From</label>
              <input
                id="sales-start"
                type="date"
                value={filter.start}
                onChange={(e) => setFilter((f) => ({ ...f, start: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="sales-end">To (inclusive)</label>
              <input
                id="sales-end"
                type="date"
                value={filter.end}
                onChange={(e) => setFilter((f) => ({ ...f, end: e.target.value }))}
              />
            </div>
          </div>
        )}
        {range.error && <p className="error-text">{range.error}</p>}

        {!loaded ? (
          <p className="hint">Loading sales…</p>
        ) : error ? (
          <div className="card">
            <p className="error-text" style={{ marginTop: 0 }}>
              {error}
            </p>
            <p className="hint">
              The saved data has not been changed. Please don't clear this browser's data. Avoid
              completing new sales on this device until the data has been checked, because a new
              sale may overwrite it.
            </p>
          </div>
        ) : (
          <>
            <div className="summary-grid">
              <div className="card summary-tile">
                <div className="item-meta">Revenue</div>
                <div className="item-price">{formatRs(summary.revenue)}</div>
              </div>
              <div className="card summary-tile">
                <div className="item-meta">Transactions</div>
                <div className="item-price">{summary.count}</div>
              </div>
              <div className="card summary-tile">
                <div className="item-meta">Units sold</div>
                <div className="item-price">{Math.round(summary.units * 100) / 100}</div>
              </div>
              <div className="card summary-tile">
                <div className="item-meta">Average sale</div>
                <div className="item-price">{formatRs(summary.average)}</div>
              </div>
              <div className="card summary-tile">
                <div className="item-meta">Cash received</div>
                <div className="item-price">{formatRs(summary.received)}</div>
              </div>
              <div className="card summary-tile">
                <div className="item-meta">Change returned</div>
                <div className="item-price">{formatRs(summary.change)}</div>
              </div>
            </div>

            {filter.mode !== "all" && undatedCount > 0 && (
              <p className="hint">
                {plural(undatedCount, "sale")} without a valid date {undatedCount === 1 ? "is" : "are"} only
                listed under All.
              </p>
            )}

            <div className="section-title">{plural(filtered.length, "sale")}</div>
            {filtered.length === 0 ? (
              <div className="empty-state">
                {sales.length === 0 ? "No sales recorded on this device yet." : "No sales match this filter."}
              </div>
            ) : (
              filtered.map((s) => {
                const open = Boolean(expanded[s.key]);
                return (
                  <div className="card" key={s.key}>
                    <button
                      type="button"
                      className="sale-summary"
                      onClick={() => toggle(s.key)}
                      aria-expanded={open}
                    >
                      <div>
                        <div className="item-name">{s.date ? formatDateTime(s.date) : "Unknown date"}</div>
                        <div className="item-meta">
                          {s.id || "No sale ID"} · {plural(s.lines.length, "item")},{" "}
                          {plural(Math.round(s.units * 100) / 100, "unit")}
                        </div>
                        <div className="item-meta">
                          Received {formatRs(s.amountReceived)} · Change {formatRs(Math.max(0, s.change ?? NaN))}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="item-price">{formatRs(s.total)}</div>
                        <div className="item-meta">{returnStatus(s, returns).label}</div>
                        <div className="item-meta">{open ? "Hide ▲" : "Details ▼"}</div>
                      </div>
                    </button>

                    {open && (
                      <div className="sale-details">
                        <div className="toolbar"><button type="button" className="btn secondary" onClick={() => printReceipt(s)}>Reprint receipt</button>{s.demo && <span className="hint">Demo receipt — simulated refund only</span>}</div>
                        {s.issues.length > 0 && <p className="error-text">{s.issues.join(" · ")}</p>}
                        {s.lines.length === 0 ? (
                          <p className="hint">No item lines saved for this sale.</p>
                        ) : (
                          s.lines.map((l, i) => {
                            const already = returns.filter((record) => record.saleId === s.id).flatMap((record) => record.lines || []).filter((entry) => entry.saleLineIndex === i).reduce((sum, entry) => sum + (entry.quantity || 0), 0);
                            const remaining = Math.max(0, (l.qty || 0) - already);
                            return (
                            <div className="totals-row" key={i}>
                              <span>
                                {l.name}
                                {l.size ? ` (${l.size})` : ""} × {l.qty ?? "?"}
                                <span className="item-meta"> @ {formatRs(l.actualUnitPrice ?? l.unitPrice)} · {l.sellingUnit} · returnable {remaining}</span>
                              </span>
                              <span className="amount">{formatRs(l.lineTotal)} {remaining > 0 && <button type="button" className="btn secondary" onClick={() => returnLine(s, i)}>Return</button>}</span>
                            </div>
                            );
                          })
                        )}
                        <div className="totals-row grand">
                          <span>Total</span>
                          <span className="amount">{formatRs(s.total)}</span>
                        </div>
                        <div className="totals-row"><span>Refunded</span><span className="amount">{formatRs(returns.filter((record) => record.saleId === s.id).reduce((sum, record) => sum + (record.refundAmount || 0), 0))}</span></div>
                        <div className="totals-row"><span>Net after refunds</span><span className="amount">{formatRs((s.total || 0) - returns.filter((record) => record.saleId === s.id).reduce((sum, record) => sum + (record.refundAmount || 0), 0))}</span></div>
                        <div className="totals-row">
                          <span>Cash received</span>
                          <span className="amount">{formatRs(s.amountReceived)}</span>
                        </div>
                        <div className="totals-row">
                          <span>Change returned</span>
                          <span className="amount">
                            {s.change !== null && s.change < 0
                              ? `Rs. 0 (short ${formatRs(-s.change)})`
                              : formatRs(s.change)}
                          </span>
                        </div>
                        <div className="hint">
                          Sale ID: {s.id || "none"}
                          {supabaseEnabled ? ` · ${s.synced ? "Synced to cloud" : "Not yet synced to cloud"}` : ""}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function Sales() {
  return (
    <RequireAuth role="owner">
      <SalesPage />
    </RequireAuth>
  );
}
