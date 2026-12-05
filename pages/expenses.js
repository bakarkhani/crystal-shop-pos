import { useEffect, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import SectionLinks from "../components/SectionLinks";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { addDemoExpense, DEFAULT_EXPENSE_CATEGORIES, getDemoRegisterState } from "../lib/cashRegister";
import { callTrustedOperation, fetchCurrentRegister, fetchFinanceData } from "../lib/supabase";
import { formatRs } from "../lib/salesHistory";
import { getBrowserOperationQueue } from "../lib/offlineQueue";
import { getOperationSync, OFFLINE_SYNC_ENABLED } from "../lib/offlineSync";
import { getLocalPersistence } from "../lib/localDatabase";

const EMPTY = { categoryId: "", description: "", amount: "", paymentMethod: "bank", sessionId: "" };

function ExpensesPage() {
  const [data, setData] = useState({ categories: [], expenses: [], session: null });
  const [form, setForm] = useState(EMPTY);
  const [newCategory, setNewCategory] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [retryRequest, setRetryRequest] = useState(null);

  async function load() {
    if (isDemoMode()) {
      const demo = getDemoRegisterState();
      const names = demo.categories.length ? demo.categories : DEFAULT_EXPENSE_CATEGORIES;
      setData({ categories: names.map((name) => ({ id: name, name, active: true })), expenses: demo.expenses, session: demo.sessions.find((row) => row.status === "open") || null });
      return;
    }
    const [finance, register] = await Promise.all([fetchFinanceData(), fetchCurrentRegister()]);
    if (!finance.ok) setStatus(finance.reason || "Finance data is unavailable.");
    setData({ categories: finance.categories.filter((row) => row.active), expenses: finance.expenses, session: register.ok && register.session?.status === "open" ? register.session : null });
  }
  useEffect(() => { load(); }, []);
  function change(field, value) { setRetryRequest(null); setForm((current) => ({ ...current, [field]: value })); }

  async function createCategory() {
    if (isDemoMode()) return setStatus("Demo categories are fixed sample data.");
    const name = newCategory.trim();
    if (!name) return setStatus("Enter a category name.");
    setBusy(true);
    const response = await callTrustedOperation("create-expense-category", { operation_id: crypto.randomUUID(), name });
    setBusy(false);
    setStatus(response.ok ? "Expense category created." : `Category NOT created: ${response.reason}`);
    if (response.ok) { setNewCategory(""); await load(); }
  }

  async function submit(event) {
    event.preventDefault();
    if (isDemoMode()) {
      const result = addDemoExpense({ operationId: crypto.randomUUID(), category: form.categoryId, description: form.description, amount: form.amount, expenseDate: new Date().toISOString().slice(0, 10), paymentMethod: form.paymentMethod, sessionId: form.paymentMethod === "cash" ? form.sessionId : null });
      setStatus(result.ok ? "Expense recorded in Demo Mode." : result.error);
      if (result.ok) { await getLocalPersistence(); setForm(EMPTY); await load(); }
      return;
    }
    if (!form.categoryId || !form.description.trim() || !(Number(form.amount) > 0)) return setStatus("Category, description and a positive amount are required.");
    const request = retryRequest || { operation_id: crypto.randomUUID(), category_id: form.categoryId, description: form.description.trim(), amount: Number(form.amount), payment_method: form.paymentMethod, register_session_id: form.paymentMethod === "cash" ? form.sessionId : null };
    setRetryRequest(request); setBusy(true);
    const response = await callTrustedOperation("record-expense", request);
    if (!response.ok && OFFLINE_SYNC_ENABLED && ["OFFLINE", "NETWORK"].includes(response.code)) {
      const queued = await getBrowserOperationQueue()?.enqueue("record-expense", request).catch(() => null);
      if (queued?.ok) { setStatus("Expense saved as pending. It is not recorded until synchronization commits it."); setRetryRequest(null); setForm(EMPTY); await getOperationSync()?.refresh(); setBusy(false); return; }
    }
    setBusy(false);
    setStatus(response.ok ? "Expense committed." : `Expense NOT recorded: ${response.reason}. Retry uses the same operation ID.`);
    if (response.ok) { setRetryRequest(null); setForm(EMPTY); await load(); }
  }

  return <><Head><title>Expenses | Crystal Shop</title></Head><Nav title="Finance" /><main className="container">
    <SectionLinks section="finance" />
    <div className="card"><h2>Record shop expense</h2><p className="hint">The shared database is authoritative. Cash expenses require an open register; bank and digital expenses do not reduce register cash.</p>
      {!isDemoMode() && <div className="form-grid"><input aria-label="New expense category" placeholder="New category" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /><button className="btn secondary" type="button" disabled={busy} onClick={createCategory}>Add category</button></div>}
      <form onSubmit={submit}><label>Category<select required value={form.categoryId} onChange={(e) => change("categoryId", e.target.value)}><option value="">Select category</option>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Description<input required value={form.description} onChange={(e) => change("description", e.target.value)} /></label><div className="form-grid"><label>Amount PKR<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => change("amount", e.target.value)} /></label><label>Payment method<select value={form.paymentMethod} onChange={(e) => change("paymentMethod", e.target.value)}><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="digital">Digital payment</option></select></label></div>{form.paymentMethod === "cash" && <label>Open register<select required value={form.sessionId} onChange={(e) => change("sessionId", e.target.value)}><option value="">Select register</option>{data.session && <option value={data.session.id}>{data.session.registerReference}</option>}</select></label>}<button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : retryRequest ? "Retry expense" : "Record expense"}</button></form>{status && <p className="hint" role="status">{status}</p>}</div>
    <div className="card"><h2>Expense history</h2>{data.expenses.length === 0 ? <p className="hint">No expenses recorded.</p> : data.expenses.map((expense) => <div className="totals-row" key={expense.id}><span>{expense.description}<small>{expense.category_snapshot || expense.category} · {expense.expense_date || expense.expenseDate} · {expense.payment_method || expense.paymentMethod}</small></span><span>{formatRs(expense.amount)}</span></div>)}</div>
  </main></>;
}

export default function Expenses() { return <RequireAuth role="owner"><ExpensesPage /></RequireAuth>; }
