import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { getItems } from "../lib/store";
import { adjustStock, equivalentPieces, getInventory, getMovements, inventoryStatus, openSealedPacks, receiveStock, recordOpeningStock } from "../lib/inventory";
import { isDemoMode } from "../lib/dataMode";
import { openDemoPacksWithCost, recordDemoReceipt } from "../lib/costing";

const EMPTY = { sealedPacks: "", loosePieces: "", individualUnits: "", packs: "", reason: "", supplierReference: "", invoiceReference: "", purchaseCost: "", reference: "" };

function InventoryPage() {
  const [items, setItems] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [operation, setOperation] = useState("opening");
  const [receiveUnit, setReceiveUnit] = useState("pack");
  const [status, setStatus] = useState("");

  function refresh() { setItems(getItems()); setInventory(getInventory()); setMovements(getMovements().slice(-30).reverse()); }
  useEffect(refresh, []);
  const selected = items.find((item) => item.id === selectedId) || null;
  const rows = useMemo(() => items.filter((item) => !query || [item.name, item.brand, item.category, item.size, item.packType].join(" ").toLowerCase().includes(query.toLowerCase())), [items, query]);
  const record = inventory.find((row) => row.productId === selectedId) || null;

  function change(field, value) { setForm((current) => ({ ...current, [field]: value })); }
  function submit(event) {
    event.preventDefault();
    if (!selected) return setStatus("Select a product variant first.");
    const operationId = `${operation}-${selected.id}-${Date.now()}`;
    const common = { productId: selected.id, operationId, actor: "owner-ui" };
    let result;
    if (operation === "opening") result = recordOpeningStock({ ...common, sealedPacks: form.sealedPacks || 0, loosePieces: form.loosePieces || 0, individualUnits: form.individualUnits || 0, reason: form.reason || "Opening count" });
    if (operation === "receive") {
      const unit = receiveUnit;
      const quantity = Number(unit === "pack" ? form.sealedPacks : unit === "loose" ? form.loosePieces : form.individualUnits);
      result = isDemoMode() ? recordDemoReceipt({ ...common, sellingUnit: unit, quantity, unitCost: form.purchaseCost === "" ? null : form.purchaseCost, supplierReference: form.supplierReference, invoiceReference: form.invoiceReference, reference: form.reference }) : receiveStock({ ...common, sealedPacks: form.sealedPacks || 0, loosePieces: form.loosePieces || 0, individualUnits: form.individualUnits || 0, supplierReference: form.supplierReference, invoiceReference: form.invoiceReference, purchaseCost: form.purchaseCost === "" ? null : form.purchaseCost, reference: form.reference });
    }
    if (operation === "open") result = isDemoMode() ? openDemoPacksWithCost({ ...common, packs: form.packs, piecesPerPack: selected.piecesPerPack, reason: form.reason || "Pack opened" }) : openSealedPacks({ ...common, packs: form.packs, reason: form.reason || "Pack opened" });
    if (operation === "adjust") result = adjustStock({ ...common, sealedPacks: form.sealedPacks || 0, loosePieces: form.loosePieces || 0, individualUnits: form.individualUnits || 0, reason: form.reason });
    setStatus(result.ok ? `${operation} recorded locally.` : result.error);
    if (result.ok) { setForm(EMPTY); refresh(); }
  }

  return <>
    <Head><title>Inventory | Crystal Shop</title></Head>
    <Nav title="Inventory" />
    <main className="container">
      <div className="card">
        <h2>Physical stock</h2>
        <p className="hint">Local movement foundation only. Cloud writes, sales deductions and replay remain disabled.</p>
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
          {(operation === "adjust" || operation === "opening" || operation === "open") && <label>Reason{operation === "adjust" ? " (required)" : ""}<input value={form.reason} onChange={(e) => change("reason", e.target.value)} required={operation === "adjust"} /></label>}
          <label>Reference/notes<input value={form.reference} onChange={(e) => change("reference", e.target.value)} /></label>
          <button className="btn" type="submit" disabled={!selected}>Record movement</button>
          {status && <p className="hint" role="status">{status}</p>}
        </form>
      </div>
      <div className="card"><h2>Recent movements</h2>{movements.length === 0 ? <p className="hint">No movements recorded.</p> : <div className="table-wrap"><table><thead><tr><th>Time</th><th>Product</th><th>Type</th><th>Change</th><th>Reason</th></tr></thead><tbody>{movements.map((movement) => <tr key={movement.id}><td>{new Date(movement.recordedAt).toLocaleString()}</td><td>{movement.productName || movement.productId}</td><td>{movement.type}</td><td>{movement.sealedPacksChange}/{movement.loosePiecesChange}/{movement.individualUnitsChange}</td><td>{movement.reason || "—"}</td></tr>)}</tbody></table></div>}</div>
    </main>
  </>;
}

export default function ProtectedInventoryPage() { return <RequireAuth role="owner"><InventoryPage /></RequireAuth>; }
