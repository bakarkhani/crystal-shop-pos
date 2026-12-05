import { useEffect, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { getDemoRegisterState } from "../lib/cashRegister";
import { createPurchaseDraft, createSupplier, finalizePurchase, getDemoPurchases, recordSupplierPayment, supplierStatement } from "../lib/purchases";
import { getItems } from "../lib/store";
import { formatRs } from "../lib/salesHistory";
import { callTrustedOperation, fetchCheckoutCatalog, fetchInventoryData } from "../lib/supabase";
import { getLocalPersistence } from "../lib/localDatabase";

function PurchasesPage() {
  const [data, setData] = useState({ suppliers: [], invoices: [], payments: [] }); const [products, setProducts] = useState([]); const [register, setRegister] = useState({ sessions: [] }); const [supplierName, setSupplierName] = useState(""); const [selectedSupplier, setSelectedSupplier] = useState(""); const [selectedProduct, setSelectedProduct] = useState(""); const [unit, setUnit] = useState("pack"); const [quantity, setQuantity] = useState(""); const [unitCost, setUnitCost] = useState(""); const [payment, setPayment] = useState(""); const [paymentMethod, setPaymentMethod] = useState("bank"); const [dueDate, setDueDate] = useState(""); const [ownerAuthorized, setOwnerAuthorized] = useState(false); const [registerSessionId, setRegisterSessionId] = useState(""); const [status, setStatus] = useState("");
  async function load() {
    if (isDemoMode()) { setData(getDemoPurchases()); setProducts(getItems()); setRegister(getDemoRegisterState()); return; }
    const [inventory, catalog] = await Promise.all([fetchInventoryData(), fetchCheckoutCatalog()]);
    if (!inventory.ok) { setStatus(inventory.reason); return; }
    setData({ suppliers: inventory.suppliers, invoices: inventory.invoices, payments: inventory.payments });
    setProducts(catalog.ok ? catalog.items.map((row) => ({ id: row.product_variant_id, name: row.name, size: row.diaper_size || row.size, piecesPerPack: row.pieces_per_pack, active: true })) : []);
  }
  useEffect(() => { void load(); }, []);
  async function addSupplier() {
    if (isDemoMode()) { const result = createSupplier({ operationId: `supplier-${Date.now()}`, name: supplierName }); setStatus(result.ok ? "Supplier saved." : result.error); if (result.ok) { await getLocalPersistence(); setSupplierName(""); await load(); setSelectedSupplier(result.supplier.id); } return; }
    if (!supplierName.trim()) return setStatus("Enter a supplier name.");
    const result = await callTrustedOperation("create-supplier", { operation_id: crypto.randomUUID(), name: supplierName.trim() });
    setStatus(result.ok ? "Supplier saved." : `Supplier NOT saved: ${result.reason}`);
    if (result.ok) { setSupplierName(""); await load(); setSelectedSupplier(result.result.supplier_id); }
  }
  async function finalize() {
    const product = products.find((item) => item.id === selectedProduct);
    if (!selectedSupplier || !product) return setStatus("Select a supplier and product.");
    if (isDemoMode()) {
      const draft = createPurchaseDraft({ operationId: `draft-${Date.now()}`, supplierId: selectedSupplier, lines: [{ productId: product.id, sellingUnit: unit, quantity, unitCost }] });
      if (!draft.ok) return setStatus(draft.error);
      const result = finalizePurchase({ operationId: `finalize-${Date.now()}`, purchaseId: draft.invoice.id, amountPaid: payment || 0, paymentMethod, dueDate: payment && Number(payment) >= draft.invoice.total ? null : dueDate, ownerAuthorized, registerSessionId: paymentMethod === "cash" ? registerSessionId : null });
      setStatus(result.ok ? `Purchase ${result.invoice.paymentStatus}. Inventory received.` : result.error);
      if (result.ok) { await getLocalPersistence(); setPayment(""); setQuantity(""); setUnitCost(""); await load(); }
      return;
    }
    const receivedQuantity = Number(quantity);
    const receivedCost = Number(unitCost);
    const amountPaid = Number(payment || 0);
    if (!Number.isFinite(receivedQuantity) || receivedQuantity <= 0) return setStatus("Enter a positive received quantity.");
    if (!Number.isFinite(receivedCost) || receivedCost < 0) return setStatus("Enter a valid nonnegative purchase cost.");
    if (unit === "pack" && !product.piecesPerPack) return setStatus("This variant does not have a confirmed pack size.");
    if (amountPaid > 0 && (!Number.isFinite(amountPaid) || amountPaid < 0)) return setStatus("Enter a valid amount paid.");
    const subtotal = receivedQuantity * receivedCost;
    if (amountPaid < subtotal && !dueDate) return setStatus("Enter a due date for unpaid purchase credit.");
    const request = {
      operation_id: crypto.randomUUID(),
      supplier_id: selectedSupplier,
      lines: [{ product_variant_id: product.id, selling_unit: unit, quantity: receivedQuantity, unit_cost: receivedCost }],
      amount_paid: amountPaid,
      payment_method: paymentMethod,
      due_date: amountPaid < subtotal ? dueDate : null,
      invoice_reference: "",
      purchase_date: new Date().toISOString().slice(0, 10),
    };
    if (paymentMethod === "cash" && !registerSessionId) return setStatus("Select an open register session for a cash purchase payment.");
    if (paymentMethod === "cash") request.register_session_id = registerSessionId;
    const result = await callTrustedOperation("finalize-purchase", request);
    setStatus(result.ok ? `Purchase finalized. Inventory and acquisition cost received: ${formatRs(result.result.total)}.` : `Purchase NOT completed: ${result.reason}`);
    if (result.ok) { setPayment(""); setQuantity(""); setUnitCost(""); await load(); }
  }
  async function pay(invoice) {
    if (!isDemoMode()) return setStatus("Supplier installment payments are available after purchase finalization; use the trusted purchase-payment operation.");
    const value = window.prompt(`Outstanding ${formatRs(invoice.outstanding)}. Payment amount:`);
    if (value === null) return;
    const result = recordSupplierPayment({ operationId: `payment-${Date.now()}`, purchaseId: invoice.id, amount: value, paymentMethod: "bank" });
    setStatus(result.ok ? "Supplier payment recorded." : result.error);
    if (result.ok) { await getLocalPersistence(); await load(); }
  }
  return <><Head><title>Purchases | Crystal Shop</title></Head><Nav title="Purchases" /><main className="container"><div className="card"><h2>Supplier</h2><div className="form-grid"><input placeholder="New supplier name" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} /><button className="btn secondary" type="button" onClick={addSupplier}>Add supplier</button></div><select value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)}><option value="">Select supplier</option>{data.suppliers.filter((supplier) => supplier.active).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></div><div className="card"><h2>Finalize purchase</h2><p className="hint">Drafts do not change stock. Finalization receives inventory and records acquisition cost. Supplier credit requires owner authorization and a due date.</p><div className="form-grid"><label>Product<select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}><option value="">Select product</option>{products.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.name} {item.size}</option>)}</select></label><label>Receiving unit<select value={unit} onChange={(e) => setUnit(e.target.value)}><option value="pack">Pack</option><option value="loose">Loose piece</option><option value="unit">Retail unit</option></select></label><label>Quantity<input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label><label>Purchase cost per unit<input type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} /></label></div><div className="form-grid"><label>Amount paid<input type="number" min="0" step="0.01" value={payment} onChange={(e) => setPayment(e.target.value)} /></label><label>Payment method<select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option value="bank">Bank transfer</option><option value="digital">Digital</option><option value="cash">Cash</option></select></label><label>Due date for outstanding balance<input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label></div>{paymentMethod === "cash" && <label>Open register session<select value={registerSessionId} onChange={(e) => setRegisterSessionId(e.target.value)}><option value="">Select session</option>{register.sessions.filter((session) => session.status === "open").map((session) => <option key={session.id} value={session.id}>{session.registerId}</option>)}</select></label>  }<label><input type="checkbox" checked={ownerAuthorized} onChange={(e) => setOwnerAuthorized(e.target.checked)} /> Synthetic owner authorization for supplier credit</label><button className="btn" type="button" onClick={finalize}>Finalize and receive</button>{status && <p className="hint" role="status">{status}</p>}</div><div className="card"><h2>Purchase history and supplier balances</h2>{data.invoices.length === 0 ? <p className="hint">No purchase invoices.</p> : data.invoices.slice().reverse().map((invoice) => <div className="totals-row" key={invoice.id}><span>{invoice.supplierSnapshot?.name || "Supplier"}<small>{invoice.purchaseDate} · {invoice.paymentStatus} · {invoice.supplierInvoiceReference || invoice.id}</small></span><span>{formatRs(invoice.total)} {invoice.outstanding > 0 && <button className="btn secondary" type="button" onClick={() => pay(invoice)}>Pay {formatRs(invoice.outstanding)}</button>}</span></div>)}</div></main></>;
}
export default function Purchases() { return <RequireAuth role="owner"><PurchasesPage /></RequireAuth>; }
