import DemoControls from "../components/DemoControls";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import SectionLinks from "../components/SectionLinks";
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
import { supabaseEnabled, fetchCloudItems, upsertCloudItems, fetchSharedProducts, fetchSharedDatabaseBackup, callProductAdminOperation } from "../lib/supabase";
import { downloadJSON, downloadText, stamp } from "../lib/download";
import { formatRs } from "../lib/salesHistory";
import { planPreparedCatalogImport } from "../lib/catalogImport";
import { getBrowserOperationQueue } from "../lib/offlineQueue";
import { createLocalBackup, restoreLocalBackup, validateLocalBackup } from "../lib/localBackup";

const BLANK = { id: "", variantId: "", itemUpdatedAt: "", variantUpdatedAt: "", name: "", brand: "", category: "", size: "", productFamily: "", diaperStyle: "", packType: "", piecesPerPack: "", sku: "", barcode: "", imageRef: "", sourceReference: "", pendingReview: false, price: "", sellingUnit: "unit", note: "", baseUnit: "", unitVerified: false, cost: "", lowStockThreshold: "", regularPackPrice: "", minimumPackPrice: "", regularLoosePrice: "", minimumLoosePrice: "", authorizedDiscountPercent: "", authorizedDiscountAmount: "" };

function sharedProductToItem(row) {
  const prices = row.prices || {}; const variant = row.variant || {};
  const sellingUnit = ["pack", "loose", "unit"].includes(variant.primary_selling_unit) ? variant.primary_selling_unit : prices.regular_pack !== null && prices.regular_pack !== undefined ? "pack" : prices.regular_loose !== null && prices.regular_loose !== undefined ? "loose" : "unit";
  const price = sellingUnit === "pack" ? prices.regular_pack : sellingUnit === "loose" ? prices.regular_loose : prices.regular_unit;
  return { id: row.id, variantId: variant.id || "", itemUpdatedAt: row.updated_at || null, variantUpdatedAt: variant.updated_at || null, name: row.name || "", brand: row.brand || "", category: row.category || "", size: row.size || "", piecesPerPack: variant.pieces_per_pack, sku: variant.sku || "", barcode: variant.barcode || "", price, sellingUnit, active: row.active === true && variant.active === true && prices.approved === true, note: "", baseUnit: sellingUnit, unitVerifiedAt: row.updated_at || null, productFamily: "", diaperStyle: "", packType: sellingUnit === "pack" ? "Pack" : "", imageRef: "", sourceReference: "", pendingReview: false, cost: null, lowStockThreshold: null, regularPackPrice: prices.regular_pack, minimumPackPrice: null, regularLoosePrice: prices.regular_loose, minimumLoosePrice: null, authorizedDiscountPercent: null, authorizedDiscountAmount: null };
}

async function backupNow(reason) {
  if (isLocalOnlyMode()) { downloadJSON(`crystal-shop-local-backup-${reason}-${stamp()}.json`, await createLocalBackup()); return; }
  downloadJSON(`crystal-shop-backup-${reason}-${stamp()}.json`, exportBackup());
}

async function sharedBackupNow(setStatus) {
  const result = await fetchSharedDatabaseBackup();
  if (!result.ok) {
    setStatus(`Shared backup NOT created: ${result.reason}`);
    return;
  }
  downloadJSON(`crystal-shop-shared-backup-${stamp()}.json`, result);
  setStatus("Authoritative shared database backup downloaded.");
}

async function offlineRecoveryNow() {
  const queue = getBrowserOperationQueue();
  if (!queue) throw new Error("Offline recovery storage is unavailable in this browser.");
  downloadJSON(`crystal-shop-offline-recovery-${stamp()}.json`, await queue.exportData());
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
  const [retryRequest, setRetryRequest] = useState(null);
  const fileInputRef = useRef(null);
  const preparedInputRef = useRef(null);
  const backupInputRef = useRef(null);

  async function restoreLocalFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const value = JSON.parse(await file.text());
      const check = validateLocalBackup(value);
      if (!check.ok) { setStatus(check.error); return; }
      if (!window.confirm(`Restore ${check.counts.items} products and ${check.counts.sales} sales?`)) return;
      downloadJSON(`crystal-shop-pre-restore-${stamp()}.json`, await createLocalBackup());
      const result = await restoreLocalBackup(value);
      setStatus(result.ok ? "Local backup restored. Reloading…" : result.error);
      if (result.ok) window.setTimeout(() => window.location.reload(), 200);
    } catch (error) { setStatus(error.message || "Backup could not be restored."); }
  }

  async function refresh() {
    if (supabaseEnabled && !isDemoMode()) {
      const result = await fetchSharedProducts();
      if (!result.ok) { setReadError(result.reason || "Shared products could not be loaded."); setItems([]); return; }
      setReadError(""); setItems(result.products.map(sharedProductToItem)); return;
    }
    setReadError(getItemsReadError() || "");
    setItems(getItems());
  }

  useEffect(() => {
    refresh();
  }, []);

  function handleFormChange(field, value) {
    setRetryRequest(null);
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSave(e) {
    e.preventDefault();
    const name = form.name.trim();
    const price = Number(form.price);
    if (!name || form.price === "" || !Number.isFinite(price) || price < 0 || (supabaseEnabled && !isDemoMode() && price <= 0)) {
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
    if (supabaseEnabled && !isDemoMode()) {
      const existing = items.find((item) => item.id === form.id);
      const request = retryRequest || {
        operation_id: crypto.randomUUID(), action: form.id ? "update" : "create",
        ...(form.id ? { item_id: form.id, product_variant_id: form.variantId } : {}),
        ...(form.id ? { expected_item_updated_at: form.itemUpdatedAt || existing?.itemUpdatedAt, expected_variant_updated_at: form.variantUpdatedAt || existing?.variantUpdatedAt } : {}),
        name, category: form.category.trim(), brand: form.brand.trim() || null, size: form.size.trim() || null,
        pieces_per_pack: form.piecesPerPack === "" ? null : Number(form.piecesPerPack), sku: form.sku.trim() || null,
        barcode: form.barcode.trim() || null, selling_unit: form.sellingUnit, selling_price: price,
        active: existing ? existing.active : true,
      };
      if (!request.category) { setStatus("Category is required."); return; }
      if (request.selling_unit === "pack" && !(request.pieces_per_pack > 0)) { setStatus("Pieces per pack is required for pack pricing."); return; }
      setRetryRequest(request); setBusy(true);
      const response = await callProductAdminOperation(request);
      setBusy(false);
      setStatus(response.ok ? "Shared product saved." : `Product NOT saved: ${response.reason}. Retry uses the same operation ID.`);
      if (response.ok) { setRetryRequest(null); setForm(BLANK); await refresh(); }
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
      piecesPerPack: form.piecesPerPack === "" ? null : form.piecesPerPack,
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
      regularPackPrice: form.regularPackPrice === "" ? null : form.regularPackPrice,
      minimumPackPrice: form.minimumPackPrice === "" ? null : form.minimumPackPrice,
      regularLoosePrice: form.regularLoosePrice === "" ? null : form.regularLoosePrice,
      minimumLoosePrice: form.minimumLoosePrice === "" ? null : form.minimumLoosePrice,
      authorizedDiscountPercent: form.authorizedDiscountPercent === "" ? null : form.authorizedDiscountPercent,
      authorizedDiscountAmount: form.authorizedDiscountAmount === "" ? null : form.authorizedDiscountAmount,
    });
    if (!res.ok) {
      setStatus(res.error);
      return;
    }
    if (res.persisted) await res.persisted;
    setForm(BLANK);
    setStatus("Saved on this device.");
    refresh();
  }

  function handleEdit(item) {
    setForm({
      id: item.id,
      variantId: item.variantId || "",
      itemUpdatedAt: item.itemUpdatedAt || "",
      variantUpdatedAt: item.variantUpdatedAt || "",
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
      sellingUnit: item.sellingUnit || "unit",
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

  async function handleArchive(item) {
    const next = !item.active;
    const msg = next
      ? `Restore "${item.name}"? It will be sellable and on the public price list again.`
      : `Archive "${item.name}"? It disappears from the POS and the public price list. Past sales keep their link to it.`;
    if (!window.confirm(msg)) return;
    if (supabaseEnabled && !isDemoMode()) {
      setBusy(true);
      const response = await callProductAdminOperation({ operation_id: crypto.randomUUID(), action: "update", item_id: item.id, product_variant_id: item.variantId, expected_item_updated_at: item.itemUpdatedAt, expected_variant_updated_at: item.variantUpdatedAt, name: item.name, category: item.category, brand: item.brand || null, size: item.size || null, pieces_per_pack: item.piecesPerPack, sku: item.sku || null, barcode: item.barcode || null, selling_unit: item.sellingUnit || "unit", selling_price: item.price, active: next });
      setBusy(false); setStatus(response.ok ? (next ? "Shared product activated." : "Shared product archived.") : `Product NOT changed: ${response.reason}`);
      if (response.ok) await refresh();
      return;
    }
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
        <SectionLinks section="inventory" />
        {readError && (
          <div className="card">
            <p className="error-text" style={{ marginTop: 0 }}>Saved products could not be read: {readError}</p>
            <p className="hint">Nothing will be saved over it. Download a backup and ask for help before editing.</p>
          </div>
        )}
        <form className="card" onSubmit={handleSave}>
          {supabaseEnabled && !isDemoMode() && <p className="hint">Product metadata and approved selling prices are shared. Stock and acquisition cost are managed separately under Inventory and Purchases.</p>}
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
              <input id="f-price" type="number" min="0.01" step="0.01" value={form.price} onChange={(e) => handleFormChange("price", e.target.value)} required />
            </div>
            {supabaseEnabled && !isDemoMode() && <div><label htmlFor="f-selling-unit">Selling unit *</label><select id="f-selling-unit" value={form.sellingUnit} onChange={(e) => handleFormChange("sellingUnit", e.target.value)}><option value="unit">Individual unit</option><option value="loose">Loose piece</option><option value="pack">Sealed pack</option></select></div>}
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
            <button className="btn" type="submit" disabled={busy}>
              {busy ? "Saving…" : retryRequest ? "Retry Save" : form.id ? "Save Changes" : "Add Product"}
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
          <button type="button" className="btn secondary" onClick={async () => { await backupNow("manual"); setStatus("Backup file downloaded."); }}>
            Download backup
          </button>
          {isLocalOnlyMode() && <>
            <button type="button" className="btn secondary" onClick={() => backupInputRef.current?.click()}>Restore backup</button>
            <input type="file" accept="application/json,.json" ref={backupInputRef} style={{ display: "none" }} onChange={restoreLocalFile} />
          </>}
          {supabaseEnabled && !isDemoMode() && (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => void sharedBackupNow(setStatus)}>
              Download shared database backup
            </button>
          )}
          <button type="button" className="btn secondary" onClick={async () => {
            try { await offlineRecoveryNow(); setStatus("Offline queue recovery file downloaded."); }
            catch (error) { setStatus(error.message || "Offline recovery export failed."); }
          }}>
            Download pending sync recovery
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
                  <button type="button" className="btn secondary" disabled={!i.id || busy} onClick={() => handleEdit(i)}>
                    Edit
                  </button>
                  <button type="button" className={`btn ${i.active ? "danger" : "secondary"}`} disabled={!i.id || busy} onClick={() => handleArchive(i)}>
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
