import DemoControls from "../components/DemoControls";
import { isDemoMode } from "../lib/dataMode";
import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import {
  getItems,
  getItemsReadError,
  upsertItem,
  setItemActive,
  itemsToCSV,
  planItemsImport,
  applyItemsImport,
  exportBackup,
  isUnmodifiedSeed,
  productReadiness,
  applyCloudPull,
} from "../lib/store";
import { planCatalogPush, planCatalogPull } from "../lib/catalogSync";
import { supabaseEnabled, fetchCloudItems, upsertCloudItems } from "../lib/supabase";
import { downloadJSON, downloadText, stamp } from "../lib/download";
import { formatRs } from "../lib/salesHistory";
import { planPreparedCatalogImport } from "../lib/catalogImport";

const BLANK = { id: "", name: "", brand: "", category: "", size: "", productFamily: "", diaperStyle: "", packType: "", piecesPerPack: "", sku: "", barcode: "", imageRef: "", sourceReference: "", pendingReview: false, price: "", note: "", baseUnit: "", unitVerified: false, cost: "", lowStockThreshold: "", regularPackPrice: "", minimumPackPrice: "", regularLoosePrice: "", minimumLoosePrice: "", authorizedDiscountPercent: "", authorizedDiscountAmount: "" };

function backupNow(reason) {
  downloadJSON(`crystal-shop-backup-${reason}-${stamp()}.json`, exportBackup());
}

function ManagePage() {
  const [items, setItems] = useState([]);
  const [readError, setReadError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [packFilter, setPackFilter] = useState("");
  const [sizeFilter, setSizeFilter] = useState("");
  const [show, setShow] = useState("active");
  const [form, setForm] = useState(BLANK);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);
  const preparedInputRef = useRef(null);

  function refresh() {
    setReadError(getItemsReadError() || "");
    setItems(getItems());
  }

  useEffect(() => {
    refresh();
  }, []);

  function handleFormChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSave(e) {
    e.preventDefault();
    const name = form.name.trim();
    const price = Number(form.price);
    if (!name || form.price === "" || !Number.isFinite(price) || price < 0) {
      setStatus("Name and a valid price are required.");
      return;
    }
    if (form.cost !== "" && !(Number(form.cost) >= 0)) {
      setStatus("Cost must be empty (unknown) or a number ≥ 0.");
      return;
    }
    if (form.lowStockThreshold !== "" && !(Number.isInteger(Number(form.lowStockThreshold)) && Number(form.lowStockThreshold) >= 0)) {
      setStatus("Low-stock threshold must be empty or a whole number ≥ 0.");
      return;
    }
    if (form.unitVerified && !form.baseUnit.trim()) {
      setStatus("Enter the base unit before marking it verified.");
      return;
    }
    const res = upsertItem({
      id: form.id || undefined,
      name,
      brand: form.brand.trim(),
      category: form.category.trim(),
      size: form.size.trim(),
      productFamily: form.productFamily.trim(),
      diaperStyle: form.diaperStyle.trim(),
      packType: form.packType.trim(),
      piecesPerPack: form.piecesPerPack,
      sku: form.sku.trim(),
      barcode: form.barcode.trim(),
      imageRef: form.imageRef.trim(),
      sourceReference: form.sourceReference.trim(),
      pendingReview: Boolean(form.pendingReview),
      note: form.note.trim(),
      price,
      baseUnit: form.baseUnit,
      unitVerified: form.unitVerified,
      cost: form.cost,
      lowStockThreshold: form.lowStockThreshold,
      regularPackPrice: form.regularPackPrice,
      minimumPackPrice: form.minimumPackPrice,
      regularLoosePrice: form.regularLoosePrice,
      minimumLoosePrice: form.minimumLoosePrice,
      authorizedDiscountPercent: form.authorizedDiscountPercent,
      authorizedDiscountAmount: form.authorizedDiscountAmount,
    });
    if (!res.ok) {
      setStatus(res.error);
      return;
    }
    setForm(BLANK);
    setStatus("Saved on this device.");
    refresh();
  }

  function handleEdit(item) {
    setForm({
      id: item.id,
      name: item.name,
      brand: item.brand,
      category: item.category,
      size: item.size,
      productFamily: item.productFamily,
      diaperStyle: item.diaperStyle,
      packType: item.packType,
      piecesPerPack: item.piecesPerPack === null ? "" : String(item.piecesPerPack),
      sku: item.sku,
      barcode: item.barcode,
      imageRef: item.imageRef,
      sourceReference: item.sourceReference,
      pendingReview: item.pendingReview,
      price: item.price === null ? "" : String(item.price),
      note: item.note,
      baseUnit: item.baseUnit || "",
      unitVerified: Boolean(item.baseUnit && item.unitVerifiedAt),
      cost: item.cost === null ? "" : String(item.cost),
      lowStockThreshold: item.lowStockThreshold === null ? "" : String(item.lowStockThreshold),
      regularPackPrice: item.regularPackPrice === null ? "" : String(item.regularPackPrice),
      minimumPackPrice: item.minimumPackPrice === null ? "" : String(item.minimumPackPrice),
      regularLoosePrice: item.regularLoosePrice === null ? "" : String(item.regularLoosePrice),
      minimumLoosePrice: item.minimumLoosePrice === null ? "" : String(item.minimumLoosePrice),
      authorizedDiscountPercent: item.authorizedDiscountPercent === null ? "" : String(item.authorizedDiscountPercent),
      authorizedDiscountAmount: item.authorizedDiscountAmount === null ? "" : String(item.authorizedDiscountAmount),
    });
    setStatus("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleArchive(item) {
    const next = !item.active;
    const msg = next
      ? `Restore "${item.name}"? It will be sellable and on the public price list again.`
      : `Archive "${item.name}"? It disappears from the POS and the public price list. Past sales keep their link to it.`;
    if (!window.confirm(msg)) return;
    const res = setItemActive(item.id, next);
    setStatus(res.ok ? (next ? "Product restored." : "Product archived.") : res.error);
    refresh();
  }

  function handleExportCSV() {
    downloadText(`crystal-shop-prices-${new Date().toISOString().slice(0, 10)}.csv`, itemsToCSV(items), "text/csv");
  }

  function handleImportFile(e) {
    if (isDemoMode()) return setStatus("CSV import is unavailable in Demo Mode.");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const plan = planItemsImport(items, String(reader.result));
      const lines = [
        `Rows in file: ${plan.totalRows}`,
        `Products to update: ${plan.updates.length}`,
        `New products (with id): ${plan.creates.length}`,
        `Unchanged: ${plan.unchanged}`,
        `Rows WITHOUT id (skipped unless you confirm next): ${plan.noId.length}`,
        `Invalid rows (skipped): ${plan.invalid.length}`,
      ];
      if (plan.unknownColumns.length) lines.push(`Ignored columns: ${plan.unknownColumns.join(", ")}`);
      if (plan.invalid.length) lines.push("", ...plan.invalid.slice(0, 5).map((r) => `• line ${r.line}: ${r.reason}`));
      if (plan.updates.length + plan.creates.length + plan.noId.length === 0) {
        setStatus(`Nothing to import. ${lines.join(" · ")}`);
        return;
      }
      if (!window.confirm(`${lines.join("\n")}\n\nA backup file of this device's data will download first. Continue?`)) return;
      let includeNoId = false;
      if (plan.noId.length) {
        includeNoId = window.confirm(
          `${plan.noId.length} row(s) have no id, so they can't be matched to existing products.\n` +
            `Add them as NEW products? (Choose Cancel to skip them; that is safer if this file was exported from the app before.)`
        );
      }
      backupNow("before-import");
      const res = applyItemsImport(plan, { includeNoId });
      setStatus(res.ok ? `Import done: ${res.updated} updated, ${res.created} added. Units from CSV are never marked verified.` : res.error);
      refresh();
    };
    reader.readAsText(file);
  }

  function handlePreparedImportFile(e) {
    if (isDemoMode()) return setStatus("Prepared catalog import is unavailable in Demo Mode.");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const plan = planPreparedCatalogImport(items, String(reader.result));
      const summary = `Prepared rows: ${plan.totalRows}\nApproved rows: ${plan.approved.length}\nPending/deferred: ${plan.pending.length}\nExisting matches needing explicit review: ${plan.conflicts.length}\nInvalid: ${plan.invalid.length}`;
      if (!plan.approved.length) {
        setStatus(`${summary}\nNo approved rows were imported. Set approvalStatus=APPROVED and provide a physical-shop price before previewing again.`);
        return;
      }
      if (!window.confirm(`${summary}\n\nImport approved rows as inactive drafts? Existing products will not be overwritten.`)) return;
      backupNow("before-prepared-catalog-import");
      import("../lib/store").then(({ applyPreparedCatalogImport }) => {
        const res = applyPreparedCatalogImport(plan);
        setStatus(res.ok ? `Prepared catalog imported as inactive drafts: ${res.created} added, ${res.updated} updated. Pending rows were deferred.` : res.error);
        refresh();
      });
    };
    reader.readAsText(file);
  }

  async function handlePush() {
    if (isDemoMode()) return setStatus("Cloud uploads are unavailable in Demo Mode.");
    setBusy(true);
    setStatus("Comparing with the cloud catalog…");
    const cloud = await fetchCloudItems();
    if (!cloud.ok) {
      setBusy(false);
      setStatus(`Upload cancelled: ${cloud.reason}`);
      return;
    }
    const plan = planCatalogPush(items, cloud.items, isUnmodifiedSeed);
    const summary =
      `To upload: ${plan.toPush.length}\n` +
      `Unchanged: ${plan.unchanged}\n` +
      `Unedited seed products (never uploaded): ${plan.skippedSeed.length}\n` +
      `Conflicts (cloud copy newer or unclear; NOT uploaded): ${plan.conflicts.length}\n` +
      `Invalid (not uploaded): ${plan.invalid.length}`;
    if (plan.toPush.length === 0) {
      setBusy(false);
      setStatus(`Nothing to upload. ${summary.replace(/\n/g, " · ")}`);
      return;
    }
    if (!window.confirm(`${summary}\n\nUpload ${plan.toPush.length} product(s) to the shared catalog?`)) {
      setBusy(false);
      setStatus("Upload cancelled.");
      return;
    }
    const res = await upsertCloudItems(plan.toPush);
    setBusy(false);
    const conflicts = plan.conflicts.length ? ` ${plan.conflicts.length} conflict(s) left for review: ${plan.conflicts.slice(0, 5).map((c) => c.name || c.id).join(", ")}.` : "";
    setStatus(res.ok ? `Uploaded ${res.count} product(s).${conflicts}` : `Upload failed: ${res.reason}`);
  }

  async function handlePull() {
    if (isDemoMode()) return setStatus("Cloud downloads are unavailable in Demo Mode.");
    setBusy(true);
    setStatus("Reading the cloud catalog…");
    const cloud = await fetchCloudItems();
    setBusy(false);
    if (!cloud.ok) {
      setStatus(`Download cancelled: ${cloud.reason}`);
      return;
    }
    const plan = planCatalogPull(items, cloud.items);
    const issues = `${plan.invalid.length} rejected record(s), ${plan.conflicts.length} conflict(s) kept unchanged.`;
    const reasons = [...plan.invalid, ...plan.conflicts].slice(0, 3).map((r) => `Row ${r.row || "?"}: ${r.reason}`).join(" ");
    if (plan.added.length + plan.changed.length === 0) {
      setStatus(`Nothing to apply. ${plan.same} same, ${plan.localOnly.length} only on this device. ${issues} ${reasons}`);
      return;
    }
    const sample = plan.changed.slice(0, 5).map((c) => `• ${c.before.name}: ${formatRs(c.before.price)} → ${formatRs(Number(c.after.price))}`);
    const msg =
      `New from cloud: ${plan.added.length}\nExisting products are never overwritten.\nOnly on this device (kept): ${plan.localOnly.length}\n${issues} ${reasons}\n` +
      (sample.length ? `\n${sample.join("\n")}\n` : "") +
      `\nA backup file of this device's data will download first. Sales are not touched. Apply?`;
    if (!window.confirm(msg)) {
      setStatus("Download cancelled.");
      return;
    }
    backupNow("before-cloud-download");
    const res = applyCloudPull(plan);
    setStatus(res.ok ? `Applied: ${res.added} added. Existing products kept. ${issues} ${reasons} ${res.conflicts} additional apply-time conflict(s), ${res.invalid} additional rejected record(s).` : res.error);
    refresh();
  }

  const q = query.trim().toLowerCase();
  const filtered = items.filter(
    (i) =>
      (show === "all" || (show === "active" ? i.active : !i.active)) &&
      (!q || [i.name, i.brand, i.category, i.size, i.note, i.productFamily, i.diaperStyle, i.packType, i.sku].filter(Boolean).some((f) => String(f).toLowerCase().includes(q))) &&
      (!categoryFilter || i.category === categoryFilter) &&
      (!brandFilter || i.brand === brandFilter) &&
      (!packFilter || i.packType === packFilter) &&
      (!sizeFilter || i.size === sizeFilter)
  );
  const unverifiedCount = items.filter((i) => i.active && productReadiness(i).code === "unit_unverified").length;

  return (
    <>
      <Head>
        <title>Manage Products — Crystal Shop</title>
      </Head>
      <Nav title="Manage Products" />
      <div className="container">
        {readError && (
          <div className="card">
            <p className="error-text" style={{ marginTop: 0 }}>Saved products could not be read: {readError}</p>
            <p className="hint">Nothing will be saved over it. Download a backup and ask for help before editing.</p>
          </div>
        )}
        <form className="card" onSubmit={handleSave}>
          <div className="section-title" style={{ marginTop: 0 }}>
            {form.id ? "Edit product" : "Add new product"}
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="f-name">Name *</label>
              <input id="f-name" value={form.name} onChange={(e) => handleFormChange("name", e.target.value)} required />
            </div>
            <div>
              <label htmlFor="f-brand">Brand</label>
              <input id="f-brand" value={form.brand} onChange={(e) => handleFormChange("brand", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-category">Category</label>
              <input id="f-category" value={form.category} onChange={(e) => handleFormChange("category", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-size">Size</label>
              <input id="f-size" value={form.size} onChange={(e) => handleFormChange("size", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-family">Product family</label>
              <input id="f-family" value={form.productFamily} onChange={(e) => handleFormChange("productFamily", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-style">Diaper style</label>
              <input id="f-style" placeholder="e.g. Pants" value={form.diaperStyle} onChange={(e) => handleFormChange("diaperStyle", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-pack-type">Pack type</label>
              <input id="f-pack-type" placeholder="e.g. Economy / Small Pack" value={form.packType} onChange={(e) => handleFormChange("packType", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-pieces">Pieces per pack</label>
              <input id="f-pieces" type="number" min="1" step="1" placeholder="unknown" value={form.piecesPerPack} onChange={(e) => handleFormChange("piecesPerPack", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-sku">SKU</label>
              <input id="f-sku" value={form.sku} onChange={(e) => handleFormChange("sku", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-barcode">Barcode</label>
              <input id="f-barcode" value={form.barcode} onChange={(e) => handleFormChange("barcode", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-price">Selling price (Rs.) *</label>
              <input id="f-price" type="number" min="0" step="any" value={form.price} onChange={(e) => handleFormChange("price", e.target.value)} required />
            </div>
            <div>
              <label htmlFor="f-note">Note</label>
              <input id="f-note" value={form.note} onChange={(e) => handleFormChange("note", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-unit">Base unit (blank = not verified)</label>
              <input
                id="f-unit"
                placeholder="e.g. piece, pack, bottle"
                value={form.baseUnit}
                onChange={(e) => setForm((f) => ({ ...f, baseUnit: e.target.value, unitVerified: e.target.value.trim() === (f.baseUnit || "").trim() ? f.unitVerified : false }))}
              />
              <label className="check-label">
                <input type="checkbox" checked={form.unitVerified} onChange={(e) => handleFormChange("unitVerified", e.target.checked)} />
                I checked this unit and that the price is per this unit
              </label>
            </div>
            <div>
              <label htmlFor="f-cost">Cost per base unit (optional)</label>
              <input id="f-cost" type="number" min="0" step="any" placeholder="unknown" value={form.cost} onChange={(e) => handleFormChange("cost", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-pack-price">Regular pack price (optional)</label>
              <input id="f-pack-price" type="number" min="0" step="any" placeholder="not configured" value={form.regularPackPrice} onChange={(e) => handleFormChange("regularPackPrice", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-pack-min">Minimum pack price (owner limit)</label>
              <input id="f-pack-min" type="number" min="0" step="any" placeholder="not configured" value={form.minimumPackPrice} onChange={(e) => handleFormChange("minimumPackPrice", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-loose-price">Regular loose-piece price (optional)</label>
              <input id="f-loose-price" type="number" min="0" step="any" placeholder="not configured" value={form.regularLoosePrice} onChange={(e) => handleFormChange("regularLoosePrice", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-loose-min">Minimum loose-piece price (owner limit)</label>
              <input id="f-loose-min" type="number" min="0" step="any" placeholder="not configured" value={form.minimumLoosePrice} onChange={(e) => handleFormChange("minimumLoosePrice", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-discount-percent">Authorized discount limit (%)</label>
              <input id="f-discount-percent" type="number" min="0" max="100" step="any" placeholder="not configured" value={form.authorizedDiscountPercent} onChange={(e) => handleFormChange("authorizedDiscountPercent", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-discount-amount">Authorized discount limit (Rs.)</label>
              <input id="f-discount-amount" type="number" min="0" step="any" placeholder="not configured" value={form.authorizedDiscountAmount} onChange={(e) => handleFormChange("authorizedDiscountAmount", e.target.value)} />
            </div>
            <div>
              <label htmlFor="f-threshold">Low-stock threshold (optional)</label>
              <input id="f-threshold" type="number" min="0" step="1" placeholder="none" value={form.lowStockThreshold} onChange={(e) => handleFormChange("lowStockThreshold", e.target.value)} />
            </div>
          </div>
          <p className="hint">Negotiated prices are transaction-only; regular prices remain unchanged. Minimums and discount limits are optional owner settings. Stock counts, receiving and pack/carton conversions are not active yet.</p>
          <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
            <button className="btn" type="submit">
              {form.id ? "Save Changes" : "Add Product"}
            </button>
            {form.id && (
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  setForm(BLANK);
                  setStatus("");
                }}
              >
                Cancel
              </button>
            )}
          </div>
          {status && <p className="hint" style={{ marginTop: 10 }} role="status">{status}</p>}
        </form>

        <div className="toolbar">
          <button type="button" className="btn secondary" disabled={isDemoMode()} onClick={handleExportCSV}>
            Export CSV (open in Excel)
          </button>
          <button type="button" className="btn secondary" disabled={isDemoMode()} onClick={() => fileInputRef.current?.click()}>
            Import CSV
          </button>
          <button type="button" className="btn secondary" disabled={isDemoMode()} onClick={() => preparedInputRef.current?.click()}>
            Preview prepared catalog
          </button>
          <button type="button" className="btn secondary" onClick={() => { backupNow("manual"); setStatus("Backup file downloaded."); }}>
            Download backup
          </button>
          <input type="file" accept=".csv,text/csv" ref={fileInputRef} style={{ display: "none" }} onChange={handleImportFile} />
          <input type="file" accept=".csv,text/csv" ref={preparedInputRef} style={{ display: "none" }} onChange={handlePreparedImportFile} />
          {supabaseEnabled && !isDemoMode() && (
            <>
              <button type="button" className="btn secondary" disabled onClick={handlePush}>
                Upload changes ↑
              </button>
              <button type="button" className="btn secondary" disabled={busy} onClick={handlePull}>
                Download from cloud ↓
              </button>
            </>
          )}
        </div>
        {supabaseEnabled ? (
          <p className="hint">
            Cloud uploads are disabled pending security verification and catalog reconciliation. Downloads require owner review and preserve local sales.
          </p>
        ) : (
          <p className="hint">Cloud is not configured. Follow the security prerequisites in README before configuring a separate test project.</p>
        )}
        {unverifiedCount > 0 && <p className="hint">{unverifiedCount} active product(s) have no verified unit yet. They can't be used for inventory later until verified.</p>}

        <div className="toolbar">
          {[
            ["active", "Active"],
            ["archived", "Archived"],
            ["all", "All"],
          ].map(([key, label]) => (
            <button key={key} type="button" className={`btn${show === key ? "" : " secondary"}`} onClick={() => setShow(key)}>
              {label}
            </button>
          ))}
        </div>
        <input className="search-box" placeholder="Filter products…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="toolbar">
          <select aria-label="Filter category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option>{[...new Set(items.map((i) => i.category).filter(Boolean))].sort().map((v) => <option key={v} value={v}>{v}</option>)}</select>
          <select aria-label="Filter brand" value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}><option value="">All brands</option>{[...new Set(items.map((i) => i.brand).filter(Boolean))].sort().map((v) => <option key={v} value={v}>{v}</option>)}</select>
          <select aria-label="Filter pack type" value={packFilter} onChange={(e) => setPackFilter(e.target.value)}><option value="">All pack types</option>{[...new Set(items.map((i) => i.packType).filter(Boolean))].sort().map((v) => <option key={v} value={v}>{v}</option>)}</select>
          <select aria-label="Filter diaper size" value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)}><option value="">All sizes</option>{[...new Set(items.map((i) => i.size).filter(Boolean))].sort().map((v) => <option key={v} value={v}>{v}</option>)}</select>
        </div>

        {filtered.length === 0 && <div className="empty-state">No products match.</div>}
        {filtered.map((i, n) => {
          const readiness = productReadiness(i);
          return (
            <div className="card item-row" key={i.id || `noid-${n}`}>
              <div>
                <div className="item-name">
                  {i.name || "(no name)"}
                  {i.size ? ` — ${i.size}` : ""}
                </div>
                <div className="item-meta">
                  {[i.brand !== i.name ? i.brand : "", i.category, i.note].filter(Boolean).join(" · ")}
                </div>
                <div className="item-meta">
                  {[i.productFamily, i.diaperStyle, i.packType, i.piecesPerPack ? `${i.piecesPerPack} pcs` : "", i.pendingReview ? "Pending review" : ""].filter(Boolean).join(" · ")}
                </div>
                <div className="item-meta">
                  <span className={`badge ${readiness.code === "unit_verified" ? "badge-ok" : "badge-warn"}`}>{readiness.label}</span>
                  {i.baseUnit ? ` per ${i.baseUnit}` : ""}
                  {i.cost !== null ? ` · cost ${formatRs(i.cost)}` : ""}
                  {i.lowStockThreshold !== null ? ` · low at ${i.lowStockThreshold}` : ""}
                  {!i.id ? " · ⚠ no id" : ""}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="item-price" style={{ marginBottom: 6 }}>
                  {i.price === null ? "No price" : formatRs(i.price)}
                </div>
                <div className="row-actions">
                  <button type="button" className="btn secondary" disabled={!i.id} onClick={() => handleEdit(i)}>
                    Edit
                  </button>
                  <button type="button" className={`btn ${i.active ? "danger" : "secondary"}`} disabled={!i.id} onClick={() => handleArchive(i)}>
                    {i.active ? "Archive" : "Restore"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function Manage() {
  return (
    <>
      <DemoControls />
      <RequireAuth role="owner">
        <ManagePage />
      </RequireAuth>
    </>
  );
}
