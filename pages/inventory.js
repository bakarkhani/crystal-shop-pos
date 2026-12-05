import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import SectionLinks from "../components/SectionLinks";
import RequireAuth from "../components/RequireAuth";
import { getItems } from "../lib/store";
import { adjustStock, equivalentPieces, getInventory, getMovements, inventoryStatus, recordOpeningStock } from "../lib/inventory";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { openDemoPacksWithCost, recordDemoReceipt } from "../lib/costing";
import { callTrustedOperation, fetchCheckoutCatalog, fetchInventoryData } from "../lib/supabase";
import { getBrowserOperationQueue } from "../lib/offlineQueue";
import { getOperationSync, OFFLINE_SYNC_ENABLED } from "../lib/offlineSync";
import { formatRs } from "../lib/salesHistory";
import { getLocalPersistence } from "../lib/localDatabase";

const EMPTY = { sealedPacks: "", loosePieces: "", individualUnits: "", packs: "", reason: "", supplierReference: "", invoiceReference: "", purchaseCost: "", reference: "" };

function InventoryPage() {
  const [items, setItems] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [costPools, setCostPools] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [invoiceLines, setInvoiceLines] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [operation, setOperation] = useState("opening");
  const [receiveUnit, setReceiveUnit] = useState("pack");
  const [status, setStatus] = useState("");

  function refresh() {
    if (isDemoMode()) { setItems(getItems()); setInventory(getInventory()); setMovements(getMovements().slice(-30).reverse()); }
  }
  async function refreshOperational() {
    const [catalog, data] = await Promise.all([fetchCheckoutCatalog(), fetchInventoryData()]);
    if (!catalog.ok) { setStatus(`Operational inventory catalog unavailable: ${catalog.reason}`); return false; }
    if (!data.ok) { setStatus(`Operational inventory unavailable: ${data.reason}`); return false; }
    setItems(catalog.items.map((row) => ({ id: row.product_variant_id, name: row.name, brand: row.brand, category: row.category, size: row.diaper_size || row.size, packType: row.pack_type, piecesPerPack: row.pieces_per_pack, active: true })));
    setInventory(data.balances.map((row) => ({
      productId: row.product_variant_id,
      sealedPacks: Number(row.sealed_packs),
      loosePieces: Number(row.loose_pieces),
      individualUnits: Number(row.individual_units),
      confirmed: row.confirmation_status === "confirmed",
      updatedAt: row.updated_at,
    })));
    setMovements(data.movements.map((row) => ({
      id: row.id,
      operationId: row.operation_id,
      productId: row.product_variant_id,
      type: row.movement_type,
      sealedPacksChange: Number(row.sealed_pack_delta),
      loosePiecesChange: Number(row.loose_piece_delta),
      individualUnitsChange: Number(row.individual_unit_delta),
      reason: row.reason,
      recordedAt: row.created_at,
    })).slice(0, 30));
    setCostPools(data.costPools);
    setInvoices(data.invoices);
    setInvoiceLines(data.invoiceLines);
    setSuppliers(data.suppliers);
    setStatus("");
    return true;
  }
  useEffect(() => {
    if (isDemoMode()) { refresh(); return; }
    let active = true;
    refreshOperational().then((ok) => { if (!active || !ok) return; });
    return () => { active = false; };
  }, []);
  const selected = items.find((item) => item.id === selectedId) || null;
  const rows = useMemo(() => items.filter((item) => !query || [item.name, item.brand, item.category, item.size, item.packType].join(" ").toLowerCase().includes(query.toLowerCase())), [items, query]);
  const record = inventory.find((row) => row.productId === selectedId) || null;

  function change(field, value) { setForm((current) => ({ ...current, [field]: value })); }
  async function submit(event) {
    event.preventDefault();
    if (!selected) return setStatus("Select a product variant first.");
    if (operation === "receive") {
      const quantity = Number(receiveUnit === "pack" ? form.sealedPacks : receiveUnit === "loose" ? form.loosePieces : form.individualUnits);
      const cost = Number(form.purchaseCost);
      if (!Number.isFinite(quantity) || quantity <= 0) return setStatus("Enter a positive received quantity.");
      if (form.purchaseCost === "" || !Number.isFinite(cost) || cost < 0) return setStatus("Enter a valid nonnegative purchase cost.");
    }
    const operationId = crypto.randomUUID();
    const common = { productId: selected.id, operationId, actor: "owner-ui" };
    let result;
    if (isDemoMode() && operation === "opening") result = recordOpeningStock({ ...common, sealedPacks: form.sealedPacks || 0, loosePieces: form.loosePieces || 0, individualUnits: form.individualUnits || 0, reason: form.reason || "Opening count" });
    if (isDemoMode() && operation === "receive") {
      const unit = receiveUnit;
      const quantity = Number(unit === "pack" ? form.sealedPacks : unit === "loose" ? form.loosePieces : form.individualUnits);
      result = recordDemoReceipt({ ...common, sellingUnit: unit, quantity, unitCost: form.purchaseCost === "" ? null : form.purchaseCost, supplierReference: form.supplierReference, invoiceReference: form.invoiceReference, reference: form.reference });
    }
    if (isDemoMode() && operation === "open") result = openDemoPacksWithCost({ ...common, packs: form.packs, piecesPerPack: selected.piecesPerPack, reason: form.reason || "Pack opened" });
    if (isDemoMode() && operation === "adjust") result = adjustStock({ ...common, sealedPacks: form.sealedPacks || 0, loosePieces: form.loosePieces || 0, individualUnits: form.individualUnits || 0, reason: form.reason });
    if (isDemoMode()) {
      await getLocalPersistence();
      setStatus(result.ok ? `${operation} recorded in Demo Mode.` : result.error);
      if (result.ok) { setForm(EMPTY); refresh(); }
      return;
    }
    if (operation === "receive" && (form.purchaseCost === "" || !Number.isFinite(Number(form.purchaseCost)) || Number(form.purchaseCost) < 0)) {
      setStatus("Enter the actual nonnegative purchase cost. Unknown cost is never recorded as zero.");
      return;
    }
    const requests = {
      opening: ["opening-stock", { operation_id: operationId, product_variant_id: selected.id, sealed_packs: Number(form.sealedPacks || 0), loose_pieces: Number(form.loosePieces || 0), individual_units: Number(form.individualUnits || 0), reason: form.reason || "Opening count" }],
      receive: ["receive-stock", { operation_id: operationId, product_variant_id: selected.id, selling_unit: receiveUnit, quantity: Number(receiveUnit === "pack" ? form.sealedPacks : receiveUnit === "loose" ? form.loosePieces : form.individualUnits), unit_cost: Number(form.purchaseCost), reason: form.reason || "Supplier receipt", purchase_id: form.invoiceReference || operationId }],
      open: ["open-pack", { operation_id: operationId, product_variant_id: selected.id, pack_count: Number(form.packs), reason: form.reason || "Pack opened" }],
      adjust: ["adjust-inventory", { operation_id: operationId, product_variant_id: selected.id, sealed_pack_delta: Number(form.sealedPacks || 0), loose_piece_delta: Number(form.loosePieces || 0), individual_unit_delta: Number(form.individualUnits || 0), reason: form.reason }],
    };
    const [trustedOperation, request] = requests[operation];
    const response = await callTrustedOperation(trustedOperation, request);
    if (!response.ok && OFFLINE_SYNC_ENABLED && ["OFFLINE", "NETWORK"].includes(response.code)) {
      const queue = getBrowserOperationQueue();
      const queued = queue ? await queue.enqueue(trustedOperation, request).catch(() => ({ ok: false })) : null;
      if (queued?.ok) { setStatus("Movement saved as pending. Inventory is unchanged until synchronization commits it."); setForm(EMPTY); await getOperationSync()?.refresh(); return; }
    }
    setStatus(response.ok ? "Inventory movement committed and cost recorded." : `Movement NOT completed: ${response.reason}`);
    if (response.ok) { setForm(EMPTY); if (!isDemoMode()) await refreshOperational(); }
  }

  return <>
    <Head><title>Inventory | Crystal Shop</title></Head>
    <Nav title="Inventory" />
    <main className="container">
      <SectionLinks section="inventory" />
      <div className="card">
        <h2>Physical stock</h2>
        <p className="hint">{isDemoMode() ? "Isolated demonstration inventory." : "Approved variants from the shared database. Balance history remains unavailable until its protected read model is accepted."}</p>
        <div className="toolbar"><input aria-label="Search inventory" placeholder="Search products" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div className="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Sealed</th><th>Loose</th><th>Units</th><th>Equivalent pieces</th><th>Status</th></tr></thead><tbody>
          {rows.map((item) => { const row = inventory.find((entry) => entry.productId === item.id); const state = inventoryStatus(item, row); return <tr key={item.id} onClick={() => { setSelectedId(item.id); setStatus(""); }} className={selectedId === item.id ? "selected-row" : ""}><td>{item.name}<small>{item.brand} {item.size}</small></td><td>{item.category || "—"}</td><td>{row?.sealedPacks ?? "—"}</td><td>{row?.loosePieces ?? "—"}</td><td>{row?.individualUnits ?? "—"}</td><td>{row ? (equivalentPieces(item, row) ?? "—") : "—"}</td><td>{state.label}</td></tr>; })}
        </tbody></table></div>
      </div>
      <div className="card">
        <h2>Record movement</h2>
        <p className="hint">{selected ? `${selected.name} — ${selected.packType || "unit not classified"}` : "Select a product row above."}</p>
        <form onSubmit={submit}>
          <label>Operation<select value={operation} onChange={(e) => setOperation(e.target.value)}><option value="opening">Opening stock</option><option value="receive">Receive stock</option><option value="open">Open sealed pack</option><option value="adjust">Adjust stock</option></select></label>
          {operation === "open" ? <label>Packs to open<input type="number" min="1" step="1" value={form.packs} onChange={(e) => change("packs", e.target.value)} required /></label> : <div className="form-grid"><label>Sealed packs<input type="number" min={operation === "adjust" ? undefined : "0"} step="1" value={form.sealedPacks} onChange={(e) => change("sealedPacks", e.target.value)} /></label><label>Loose pieces<input type="number" min={operation === "adjust" ? undefined : "0"} step="1" value={form.loosePieces} onChange={(e) => change("loosePieces", e.target.value)} /></label><label>Individual units<input type="number" min={operation === "adjust" ? undefined : "0"} step="1" value={form.individualUnits} onChange={(e) => change("individualUnits", e.target.value)} /></label></div>}
          {operation === "receive" && <><label>Receiving unit<select value={receiveUnit} onChange={(e) => setReceiveUnit(e.target.value)}><option value="pack">Sealed pack</option><option value="loose">Loose piece</option><option value="unit">Individual unit</option></select></label><div className="form-grid"><label>Supplier reference<input value={form.supplierReference} onChange={(e) => change("supplierReference", e.target.value)} /></label><label>Invoice/reference<input value={form.invoiceReference} onChange={(e) => change("invoiceReference", e.target.value)} /></label><label>Purchase cost per unit<input type="number" min="0" step="0.01" value={form.purchaseCost} onChange={(e) => change("purchaseCost", e.target.value)} /></label></div></>}
          {operation === "receive" && !isDemoMode() && (() => {
            const quantity = Number(receiveUnit === "pack" ? form.sealedPacks : receiveUnit === "loose" ? form.loosePieces : form.individualUnits);
            const unitCost = Number(form.purchaseCost);
            const total = Number.isFinite(quantity) && quantity > 0 && Number.isFinite(unitCost) && unitCost >= 0 ? quantity * unitCost : null;
            return total === null ? null : <p className="hint">Review: {quantity} {receiveUnit}(s) at the entered unit cost totals {formatRs(total)}. This value is an acquisition cost preview, not a sale.</p>;
          })()}
          {(operation === "adjust" || operation === "opening" || operation === "open") && <label>Reason{operation === "adjust" ? " (required)" : ""}<input value={form.reason} onChange={(e) => change("reason", e.target.value)} required={operation === "adjust"} /></label>}
          <label>Reference/notes<input value={form.reference} onChange={(e) => change("reference", e.target.value)} /></label>
          <button className="btn" type="submit" disabled={!selected}>Record movement</button>
          {status && <p className="hint" role="status">{status}</p>}
        </form>
      </div>
      {!isDemoMode() && <div className="card"><h2>Cost layers</h2>{costPools.length === 0 ? <p className="hint">No authoritative acquisition cost is recorded.</p> : <div className="table-wrap"><table><thead><tr><th>Variant</th><th>Unit</th><th>Known quantity</th><th>Known value</th><th>Average cost</th></tr></thead><tbody>{costPools.map((pool) => <tr key={`${pool.product_variant_id}-${pool.selling_unit}`}><td>{pool.product_variant_id}</td><td>{pool.selling_unit}</td><td>{pool.known_quantity}</td><td>{formatRs(Number(pool.known_value))}</td><td>{pool.average_unit_cost === null ? "Unknown" : formatRs(Number(pool.average_unit_cost))}</td></tr>)}</tbody></table></div>}</div>}
      {!isDemoMode() && <div className="card"><h2>Purchase history</h2>{invoices.length === 0 ? <p className="hint">No purchase receipts recorded.</p> : <div className="table-wrap"><table><thead><tr><th>Date</th><th>Supplier</th><th>Reference</th><th>Lines</th><th>Total</th></tr></thead><tbody>{invoices.map((invoice) => {
        const supplier = suppliers.find((row) => row.id === invoice.supplier_id);
        const lines = invoiceLines.filter((line) => line.purchase_id === invoice.id);
        return <tr key={invoice.id}><td>{invoice.purchase_date}</td><td>{supplier?.name || invoice.supplier_snapshot?.name || "Supplier"}</td><td>{invoice.supplier_invoice_reference || invoice.id}</td><td>{lines.map((line) => `${line.quantity} ${line.selling_unit}${line.quantity === 1 ? "" : "s"} × ${formatRs(Number(line.unit_cost))}`).join("; ") || "—"}</td><td>{formatRs(Number(invoice.total))}</td></tr>;
      })}</tbody></table></div>}</div>}
      <div className="card"><h2>Recent movements</h2>{movements.length === 0 ? <p className="hint">No movements recorded.</p> : <div className="table-wrap"><table><thead><tr><th>Time</th><th>Product</th><th>Type</th><th>Change</th><th>Reason</th></tr></thead><tbody>{movements.map((movement) => <tr key={movement.id}><td>{new Date(movement.recordedAt).toLocaleString()}</td><td>{movement.productName || movement.productId}</td><td>{movement.type}</td><td>{movement.sealedPacksChange}/{movement.loosePiecesChange}/{movement.individualUnitsChange}</td><td>{movement.reason || "—"}</td></tr>)}</tbody></table></div>}</div>
    </main>
  </>;
}

export default function ProtectedInventoryPage() { return <RequireAuth role="owner"><InventoryPage /></RequireAuth>; }
