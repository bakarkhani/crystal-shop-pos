import { isDemoMode as isDemoModeBase, isLocalOnlyMode, checkoutStorageKey } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import SectionLinks from "../components/SectionLinks";
import RequireAuth from "../components/RequireAuth";
import { searchItems, newSaleId, getSales } from "../lib/store";
import { callTrustedOperation, fetchCheckoutCatalog } from "../lib/supabase";
import { computeCheckout, lineTotal } from "../lib/cart";
import { calculateDiscountedCheckout } from "../lib/pricing";
import { completeDemoCheckout } from "../lib/checkoutTransaction";
import { getDemoRegisterState } from "../lib/cashRegister";
import { formatRs } from "../lib/salesHistory";
import { getBrowserOperationQueue } from "../lib/offlineQueue";
import { getOperationSync, OFFLINE_SYNC_ENABLED } from "../lib/offlineSync";
import { getLocalPersistence } from "../lib/localDatabase";

function mapOperationalCatalog(rows) {
  return rows.map((row) => ({
    id: row.product_variant_id, productVariantId: row.product_variant_id, itemId: row.item_id,
    name: row.name, brand: row.brand, category: row.category, size: row.diaper_size || row.size,
    packType: row.pack_type, piecesPerPack: row.pieces_per_pack, sku: row.sku || null,
    regularPackPrice: row.regular_pack == null ? null : Number(row.regular_pack),
    regularLoosePrice: row.regular_loose == null ? null : Number(row.regular_loose),
    regularUnitPrice: row.regular_unit == null ? null : Number(row.regular_unit),
    price: row.regular_pack ?? row.regular_unit ?? row.regular_loose ?? null,
  }));
}

function PosPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [operationalCatalog, setOperationalCatalog] = useState([]);
  const [catalogStatus, setCatalogStatus] = useState("loading");
  const [cart, setCart] = useState([]); // { itemId, name, size, unitPrice, qty }
  const [received, setReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [billDiscountType, setBillDiscountType] = useState("none");
  const [billDiscountValue, setBillDiscountValue] = useState("");
  const [ownerApproved, setOwnerApproved] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [registerSessionId, setRegisterSessionId] = useState(null);
  const [lastSale, setLastSale] = useState(null);
  const [status, setStatus] = useState({ kind: "", text: "" });
  const [saving, setSaving] = useState(false);
  // One id per checkout: repeated clicks or retries save the same sale once.
  // The id is kept after saving and replaced only when the next cart starts,
  // so even a stale second click resolves to the already-saved sale.
  const checkoutId = useRef(null);
  const checkoutDone = useRef(false);
  const savingRef = useRef(false);
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => {
    if (isDemoMode()) setRegisterSessionId(getDemoRegisterState().sessions.find((session) => session.status === "open")?.id || null);
    else try { setRegisterSessionId(sessionStorage.getItem("crystal_operational_register_session") || null); } catch { setRegisterSessionId(null); }
    try {
      const draft = JSON.parse(sessionStorage.getItem(checkoutStorageKey()) || "null");
      if (draft && typeof draft.id === "string" && Array.isArray(draft.cart) && draft.cart.every((l) => l && typeof l.itemId === "string" && typeof l.name === "string" && Number.isSafeInteger(l.qty) && l.qty > 0 && Number.isFinite(l.unitPrice) && l.unitPrice >= 0)) {
        const sales = getSales();
        const saved = Array.isArray(sales) && sales.find((s) => s && s.id === draft.id);
        if (saved) {
          if (Array.isArray(saved.lines) && saved.lines.every((l) => l && typeof l.name === "string")) setLastSale(saved);
          setStatus({ kind: "ok", text: "Previous checkout was saved. Duplicate submission prevented." });
        } else {
          checkoutId.current = draft.id;
          setCart(draft.cart);
          setReceived(typeof draft.received === "string" ? draft.received : "");
        }
      }
    } catch { /* unavailable storage: never submit automatically */ }
    setDraftReady(true);
  }, []);
  useEffect(() => {
    if (!draftReady) return;
    try {
      if (cart.length) sessionStorage.setItem(checkoutStorageKey(), JSON.stringify({ id: checkoutId.current, cart, received, billDiscountType, billDiscountValue, ownerApproved, approvalReason }));
      else sessionStorage.removeItem(checkoutStorageKey());
    } catch {
      setStatus({ kind: "warn", text: "Checkout recovery storage is unavailable. Keep this page open until the sale is saved." });
    }
  }, [cart, received, billDiscountType, billDiscountValue, ownerApproved, approvalReason, draftReady]);

  useEffect(() => {
    if (isDemoMode()) {
      setCatalogStatus("ready");
      setResults(query ? searchItems(query).slice(0, 8) : []);
      return;
    }
    const q = query.trim().toLowerCase();
    setResults(q ? operationalCatalog.filter((item) => [item.name, item.brand, item.category, item.size, item.sku].filter(Boolean).some((value) => String(value).toLowerCase().includes(q))).slice(0, 8) : []);
  }, [query, operationalCatalog]);

  useEffect(() => {
    if (isDemoMode()) return;
    let active = true;
    fetchCheckoutCatalog().then(async (result) => {
      if (!active) return;
      const queue = getBrowserOperationQueue();
      if (!result.ok) {
        const cached = OFFLINE_SYNC_ENABLED ? await queue?.loadSnapshot("checkout-catalog").catch(() => null) : null;
        if (active && cached?.value?.length) {
          setOperationalCatalog(mapOperationalCatalog(cached.value));
          setCatalogStatus("cached");
          setStatus({ kind: "warn", text: "Using the last synchronized catalog. Stock and prices will be revalidated when queued sales synchronize." });
          return;
        }
        setCatalogStatus("error"); setStatus({ kind: "error", text: `Operational catalog unavailable: ${result.reason}` }); return;
      }
      setOperationalCatalog(mapOperationalCatalog(result.items));
      if (OFFLINE_SYNC_ENABLED && queue) await queue.saveSnapshot("checkout-catalog", result.items).catch(() => null);
      setCatalogStatus(result.items.length ? "ready" : "empty");
    });
    return () => { active = false; };
  }, []);

  function startNewCheckoutIfNeeded() {
    if (!checkoutId.current || checkoutDone.current) {
      checkoutId.current = isDemoMode() ? newSaleId() : crypto.randomUUID();
      checkoutDone.current = false;
    }
  }

  function defaultUnit(item) { return item.regularPackPrice !== null || item.packType ? "pack" : "unit"; }
  function addToCart(item, sellingUnit = defaultUnit(item)) {
    if (!item.id || !item.name || item.price === null) {
      setStatus({ kind: "error", text: `${item.name} has no valid price. Fix it in Manage before selling.` });
      return;
    }
    startNewCheckoutIfNeeded();
    setStatus({ kind: "", text: "" });
    setCart((c) => {
      const idx = c.findIndex((l) => l.itemId === item.id && l.sellingUnit === sellingUnit);
      if (idx >= 0) {
        const copy = [...c];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      const unitPrice = sellingUnit === "loose" ? item.regularLoosePrice : sellingUnit === "pack" ? (item.regularPackPrice ?? item.price) : item.price;
      const minimumUnitPrice = sellingUnit === "loose" ? item.minimumLoosePrice : sellingUnit === "pack" ? item.minimumPackPrice : null;
      if (unitPrice === null || unitPrice === undefined) return c;
      return [...c, { itemId: item.id, name: item.name, brand: item.brand, category: item.category, productFamily: item.productFamily, size: item.size, packType: item.packType, sellingUnit, unitPrice: Number(unitPrice), minimumUnitPrice, qty: 1 }];
    });
    setQuery("");
    setResults([]);
  }

  function changeQty(itemId, sellingUnit, delta) {
    setCart((c) => c.map((l) => (l.itemId === itemId && l.sellingUnit === sellingUnit ? { ...l, qty: Math.max(1, l.qty + delta) } : l)));
  }

  function removeLine(itemId, sellingUnit) {
    setCart((c) => c.filter((l) => !(l.itemId === itemId && l.sellingUnit === sellingUnit)));
  }

  const pricingPreview = useMemo(() => calculateDiscountedCheckout(cart.map((line) => ({ ...line, discountType: line.discountType || "none" })), { billDiscountType, billDiscountValue: billDiscountValue === "" ? 0 : billDiscountValue, actorRole: "staff", ownerApproved }), [cart, billDiscountType, billDiscountValue, ownerApproved]);
  const checkout = useMemo(() => {
    const total = pricingPreview.ok ? pricingPreview.total : 0;
    const parsed = paymentMethod === "cash" ? (received.trim() === "" ? null : Number(received)) : total;
    const validReceived = parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
    const change = validReceived === null ? null : Math.round((validReceived - total) * 100) / 100;
    return { total, received: validReceived, change, canComplete: pricingPreview.ok && cart.length > 0 && validReceived !== null && change >= 0, reason: !pricingPreview.ok ? pricingPreview.reason : validReceived === null ? "Enter the amount received." : change < 0 ? `Amount received is Rs. ${Math.abs(change)} short.` : "" };
  }, [pricingPreview, received, cart.length, paymentMethod]);

  async function handleCompleteSale() {
    if (savingRef.current || checkoutDone.current || !checkout.canComplete) return;
    savingRef.current = true;
    setSaving(true);
    if (!checkoutId.current) startNewCheckoutIfNeeded();
    const lines = cart.map((l) => ({
      itemId: l.itemId,
      productId: l.itemId,
      sellingUnit: l.sellingUnit || "unit",
      name: l.name,
      size: l.size,
      qty: l.qty,
      unitPrice: l.unitPrice,
      lineTotal: lineTotal(l),
      negotiatedUnitPrice: l.negotiatedUnitPrice,
    }));
    if (isDemoMode()) {
      const demoResult = completeDemoCheckout({ operationId: checkoutId.current, lines, billDiscountType, billDiscountValue: billDiscountValue === "" ? 0 : billDiscountValue, amountReceived: checkout.received, actor: "demo-owner", ownerApproved, approvalReason, registerSessionId, requireRegisterSession: true });
      if (!demoResult.ok) { setStatus({ kind: "error", text: `Sale NOT saved: ${demoResult.error}` }); savingRef.current = false; setSaving(false); return; }
      await getLocalPersistence();
      setLastSale(demoResult.record); setCart([]); setReceived(""); setBillDiscountValue(""); setApprovalReason(""); checkoutDone.current = true; setStatus({ kind: "ok", text: demoResult.duplicate ? "This demo sale was already saved." : "Demo sale and stock movement saved in the isolated demo workspace." }); savingRef.current = false; setSaving(false); return;
    }
    if (paymentMethod === "cash" && !registerSessionId) {
      setStatus({ kind: "error", text: "Open and refresh an authorized register session before a cash checkout." });
      savingRef.current = false;
      setSaving(false);
      return;
    }
    const request = {
      operation_id: checkoutId.current,
      lines: cart.map((line) => ({
        product_variant_id: line.productVariantId || line.itemId,
        selling_unit: line.sellingUnit || "unit",
        quantity: line.qty,
        unit_price: line.negotiatedUnitPrice ?? line.unitPrice,
      })),
      payment_method: paymentMethod,
      amount_received: paymentMethod === "cash" ? checkout.received : 0,
      ...(paymentMethod === "cash" ? { register_session_id: registerSessionId } : {}),
    };
    const res = await callTrustedOperation("checkout", request);
    if (!res.ok) {
      if (OFFLINE_SYNC_ENABLED && ["OFFLINE", "NETWORK"].includes(res.code)) {
        const queue = getBrowserOperationQueue();
        const queued = queue ? await queue.enqueue("checkout", request).catch(() => ({ ok: false })) : { ok: false };
        if (queued.ok) {
          setCart([]); setReceived(""); checkoutDone.current = true;
          setStatus({ kind: "warn", text: "Sale saved as pending. It is not committed and stock is not deducted until synchronization succeeds." });
          await getOperationSync()?.refresh();
          savingRef.current = false; setSaving(false); return;
        }
      }
      setStatus({ kind: "error", text: `Sale NOT completed: ${res.reason}` });
      savingRef.current = false;
      setSaving(false);
      return;
    }
    setLastSale({ id: res.result.sale_id, lines, total: Number(res.result.total), amountReceived: checkout.received, change: Number(res.result.change) });
    setCart([]);
    setReceived("");
    checkoutDone.current = true;
    setStatus({
      kind: "ok",
      text: "Sale committed by the trusted transaction service.",
    });
    savingRef.current = false;
    setSaving(false);


  }

  return (
    <>
      <Head>
        <title>Point of Sale — Crystal Shop</title>
      </Head>
      <Nav title="Point of Sale" />
      <div className="container">
        <SectionLinks section="sales" />
        <input
          className="search-box"
          placeholder="Search item to add…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!isDemoMode() && catalogStatus === "loading" && <p className="hint">Loading approved operational variants...</p>}
        {!isDemoMode() && catalogStatus === "empty" && <p className="hint">No approved Baby Care variants are configured for sale. Product mapping and opening stock are still required.</p>}
        {query && results.length === 0 && <p className="hint">No active products match "{query}".</p>}
        {results.map((i) => (
          <div key={i.id} className="card item-row result-row">
            <button type="button" style={{ border: 0, background: "transparent", padding: 0, textAlign: "left", flex: 1 }} onClick={() => addToCart(i)}>
              <div>
                <div className="item-name">{i.name}{i.size ? ` — ${i.size}` : ""}</div>
                <div className="item-meta">{[i.category, i.note].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="item-price">{i.price === null ? "No price" : formatRs(i.regularPackPrice ?? i.price)}</div>
            </button>
            {i.regularLoosePrice !== null && <button type="button" className="btn secondary" onClick={() => addToCart(i, "loose")}>Loose {formatRs(i.regularLoosePrice)}</button>}
          </div>
        ))}

        <div className="section-title">Cart</div>
        {cart.length === 0 ? (
          <div className="empty-state">Cart is empty — search an item above to add it.</div>
        ) : (
          <div className="card">
            {cart.map((l, lineIndex) => (
              <div className="cart-line" key={`${l.itemId}-${l.sellingUnit}`}>
                <div>
                  <div className="item-name">
                    {l.name}
                    {l.size ? ` — ${l.size}` : ""}
                  </div>
                  <div className="item-meta">{formatRs(l.unitPrice)} per {l.sellingUnit || "unit"}{l.minimumUnitPrice !== null && l.minimumUnitPrice !== undefined ? ` · minimum ${formatRs(l.minimumUnitPrice)}` : ""}</div>
                </div>
                <div className="qty-controls">
                  <button type="button" aria-label="Decrease quantity" onClick={() => changeQty(l.itemId, l.sellingUnit, -1)}>−</button>
                  <span>{l.qty}</span>
                  <button type="button" aria-label="Increase quantity" onClick={() => changeQty(l.itemId, l.sellingUnit, 1)}>+</button>
                  <button type="button" aria-label="Remove line" onClick={() => removeLine(l.itemId, l.sellingUnit)} style={{ marginLeft: 6, color: "#b91c1c" }}>
                    ✕
                  </button>
                </div>
                <div className="field" style={{ marginTop: 6 }}><label>Negotiated unit price<input type="number" min="0" step="0.01" value={l.negotiatedUnitPrice ?? ""} onChange={(e) => setCart((c) => c.map((line) => line.itemId === l.itemId && line.sellingUnit === l.sellingUnit ? { ...line, negotiatedUnitPrice: e.target.value === "" ? undefined : Number(e.target.value) } : line))} /></label></div>
                <div className="item-price">{formatRs(lineTotal(l))}</div>
                {pricingPreview.ok && pricingPreview.lines[lineIndex] && <div className="item-meta">Original {formatRs(pricingPreview.lines[lineIndex].originalSubtotal)} · Discount {formatRs(pricingPreview.lines[lineIndex].discountAmount)} · Final {formatRs(pricingPreview.lines[lineIndex].finalLineTotal)}</div>}
              </div>
            ))}
          </div>
        )}

        <div className="totals-box">
          {isDemoMode() && !registerSessionId && <p className="error-text">Open a Demo cash register session before completing a cash sale.</p>}
          <div className="totals-row grand">
            <span>Total</span>
            <span>{formatRs(checkout.total)}</span>
          </div>
          <div className="form-grid" style={{ marginTop: 10 }}>
            <label>Bill discount<select value={billDiscountType} onChange={(e) => setBillDiscountType(e.target.value)}><option value="none">None</option><option value="fixed">Fixed amount</option><option value="percent">Percentage</option></select></label>
            <label>Discount value<input type="number" min="0" step="0.01" value={billDiscountValue} onChange={(e) => setBillDiscountValue(e.target.value)} /></label>
          </div>
          <label><input type="checkbox" checked={ownerApproved} onChange={(e) => setOwnerApproved(e.target.checked)} /> Synthetic owner approval for exceptional demo discounts</label>
          {ownerApproved && <label>Exceptional discount reason<input value={approvalReason} onChange={(e) => setApprovalReason(e.target.value)} placeholder="Required for exceptional discounts" /></label>}
          {pricingPreview.ok && <div className="hint">Gross {formatRs(pricingPreview.grossTotal)} · Discount {formatRs(pricingPreview.discountTotal)} · Net {formatRs(pricingPreview.total)}</div>}
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="payment-method">Payment method</label>
            <select id="payment-method" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="cash">Cash</option><option value="digital">Digital</option><option value="bank">Bank</option></select>
          </div>
          {paymentMethod === "cash" && <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="received">Amount Received (Rs.)</label>
            <input
              id="received"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder="0"
            />
          </div>}
          <div className="totals-row">
            <span>Change Due</span>
            <span>{checkout.change !== null && checkout.change >= 0 ? formatRs(checkout.change) : formatRs(0)}</span>
          </div>
          {cart.length > 0 && !checkout.canComplete && <p className="error-text">{checkout.reason}</p>}
        </div>

        <button
          type="button"
          className="btn"
          style={{ width: "100%", marginTop: 14 }}
          disabled={!draftReady || !checkout.canComplete || saving}
          onClick={handleCompleteSale}
        >
          {saving ? "Saving…" : "Complete Sale"}
        </button>
        {status.text && <p className={status.kind === "error" ? "error-text" : status.kind === "warn" ? "warn-text" : "ok-text"}>{status.text}</p>}

        {lastSale && (
          <div className="card" style={{ marginTop: 16 }}>
            <div className="section-title" style={{ marginTop: 0 }}>Last Receipt</div>
            <div className="item-meta" style={{ marginBottom: 6 }}>
              {new Date(lastSale.dateISO).toLocaleString()} · {lastSale.id}
            </div>
            {lastSale.lines.map((l) => (
              <div className="totals-row" key={l.itemId}>
                <span>
                  {l.name} {l.size ? `(${l.size})` : ""} × {l.qty}
                </span>
                <span>{formatRs(l.lineTotal)}</span>
              </div>
            ))}
            <div className="totals-row grand">
              <span>Total</span>
              <span>{formatRs(lastSale.total)}</span>
            </div>
            <div className="totals-row">
              <span>Received</span>
              <span>{formatRs(lastSale.amountReceived)}</span>
            </div>
            <div className="totals-row">
              <span>Change Given</span>
              <span>{formatRs(lastSale.change)}</span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function Pos() {
  return (
    <RequireAuth>
      <PosPage />
    </RequireAuth>
  );
}
