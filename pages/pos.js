import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { searchItems, addSale } from "../lib/store";
import { supabaseEnabled } from "../lib/supabase";
import { syncNow } from "../lib/sync";

function PosPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [cart, setCart] = useState([]); // { itemId, name, size, unitPrice, qty }
  const [received, setReceived] = useState("");
  const [lastSale, setLastSale] = useState(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    setResults(query ? searchItems(query).slice(0, 8) : []);
  }, [query]);

  function addToCart(item) {
    setCart((c) => {
      const idx = c.findIndex((l) => l.itemId === item.id);
      if (idx >= 0) {
        const copy = [...c];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [
        ...c,
        { itemId: item.id, name: item.name, size: item.size, unitPrice: item.price, qty: 1 },
      ];
    });
    setQuery("");
    setResults([]);
  }

  function changeQty(itemId, delta) {
    setCart((c) =>
      c
        .map((l) => (l.itemId === itemId ? { ...l, qty: Math.max(1, l.qty + delta) } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function removeLine(itemId) {
    setCart((c) => c.filter((l) => l.itemId !== itemId));
  }

  const total = useMemo(
    () => cart.reduce((sum, l) => sum + l.unitPrice * l.qty, 0),
    [cart]
  );
  const receivedNum = Number(received) || 0;
  const change = receivedNum - total;

  function handleCompleteSale() {
    if (cart.length === 0) return;
    const lines = cart.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      size: l.size,
      qty: l.qty,
      unitPrice: l.unitPrice,
      lineTotal: l.unitPrice * l.qty,
    }));
    const sale = addSale({
      lines,
      total,
      amountReceived: receivedNum,
      change,
    });
    setLastSale(sale);
    setCart([]);
    setReceived("");
    setStatus("Sale recorded — saved on this device.");

    if (supabaseEnabled) {
      syncNow().then((res) => {
        if (res.ok) {
          setStatus("Sale recorded and synced to the cloud.");
        } else if (res.reason === "Offline") {
          setStatus("Sale recorded — offline, will sync automatically once back online.");
        } else {
          setStatus(`Sale recorded locally. Will retry cloud sync automatically (${res.reason}).`);
        }
      });
    }
  }

  return (
    <>
      <Head>
        <title>Point of Sale — Crystal Shop</title>
      </Head>
      <Nav title="Point of Sale" />
      <div className="container">
        <input
          className="search-box"
          placeholder="Search item to add…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {results.map((i) => (
          <div className="card item-row" key={i.id} onClick={() => addToCart(i)} style={{ cursor: "pointer" }}>
            <div>
              <div className="item-name">
                {i.name}
                {i.size ? ` — ${i.size}` : ""}
              </div>
              <div className="item-meta">{i.category}</div>
            </div>
            <div className="item-price">Rs. {i.price}</div>
          </div>
        ))}

        <div className="section-title">Cart</div>
        {cart.length === 0 ? (
          <div className="empty-state">Cart is empty — search an item above to add it.</div>
        ) : (
          <div className="card">
            {cart.map((l) => (
              <div className="cart-line" key={l.itemId}>
                <div>
                  <div className="item-name">
                    {l.name}
                    {l.size ? ` — ${l.size}` : ""}
                  </div>
                  <div className="item-meta">Rs. {l.unitPrice} each</div>
                </div>
                <div className="qty-controls">
                  <button onClick={() => changeQty(l.itemId, -1)}>−</button>
                  <span>{l.qty}</span>
                  <button onClick={() => changeQty(l.itemId, 1)}>+</button>
                  <button onClick={() => removeLine(l.itemId)} style={{ marginLeft: 6, color: "#b91c1c" }}>
                    ✕
                  </button>
                </div>
                <div className="item-price">Rs. {l.unitPrice * l.qty}</div>
              </div>
            ))}
          </div>
        )}

        <div className="totals-box">
          <div className="totals-row grand">
            <span>Total</span>
            <span>Rs. {total}</span>
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label>Amount Received (Rs.)</label>
            <input
              type="number"
              min="0"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="totals-row">
            <span>Change Due</span>
            <span>Rs. {change >= 0 ? change : 0}</span>
          </div>
          {received !== "" && change < 0 && (
            <p className="error-text">Amount received is Rs. {Math.abs(change)} short.</p>
          )}
        </div>

        <button
          className="btn"
          style={{ width: "100%", marginTop: 14 }}
          disabled={cart.length === 0}
          onClick={handleCompleteSale}
        >
          Complete Sale
        </button>
        {status && <p className="ok-text">{status}</p>}

        {lastSale && (
          <div className="card" style={{ marginTop: 16 }}>
            <div className="section-title" style={{ marginTop: 0 }}>Last Receipt</div>
            {lastSale.lines.map((l) => (
              <div className="totals-row" key={l.itemId}>
                <span>
                  {l.name} {l.size ? `(${l.size})` : ""} × {l.qty}
                </span>
                <span>Rs. {l.lineTotal}</span>
              </div>
            ))}
            <div className="totals-row grand">
              <span>Total</span>
              <span>Rs. {lastSale.total}</span>
            </div>
            <div className="totals-row">
              <span>Received</span>
              <span>Rs. {lastSale.amountReceived}</span>
            </div>
            <div className="totals-row">
              <span>Change Given</span>
              <span>Rs. {lastSale.change}</span>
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
