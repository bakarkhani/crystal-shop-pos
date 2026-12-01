import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import { fetchEcommerceCatalog, filterCatalog } from "../lib/ecommerceCatalogClient";
import { formatRs } from "../lib/salesHistory";

// Public, read-only price list. E-commerce owns public catalog content; this
// projection is never treated as POS stock, cost, or a checkout variant map.
export default function Home() {
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState([]);
  const [state, setState] = useState({ status: "loading", message: "" });

  useEffect(() => {
    let current = true;
    fetchEcommerceCatalog().then((result) => {
      if (!current) return;
      if (result.ok) {
        setCatalog(result.items);
        setState(result.items.length ? { status: "ready", message: "" } : { status: "empty", message: "No approved Baby Care products are currently available." });
        return;
      }
      setCatalog([]);
      setState({ status: "error", message: result.reason });
    });
    return () => { current = false; };
  }, []);

  const items = useMemo(() => filterCatalog(catalog, query), [catalog, query]);
  const grouped = useMemo(() => {
    const map = Object.create(null);
    items.forEach((item) => {
      const key = item.category || "Other";
      if (!map[key]) map[key] = [];
      map[key].push(item);
    });
    return map;
  }, [items]);

  return (
    <>
      <Head><title>Crystal Shop — Price List</title></Head>
      <Nav title="Crystal Shop" />
      <div className="container">
        <input className="search-box" placeholder="Search item, brand, SKU, or category…" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
        {state.status === "loading" ? (
          <p className="hint">Loading…</p>
        ) : state.status === "error" || state.status === "empty" ? (
          <div className="empty-state">{state.message}</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No products match “{query.trim()}”.</div>
        ) : (
          <>
            {Object.keys(grouped).sort().map((category) => (
              <div key={category}>
                <div className="section-title">{category}</div>
                {grouped[category].map((item) => (
                  <div className="card item-row" key={item.id}>
                    <div>
                      <div className="item-name">{item.name}{item.size ? ` — ${item.size}` : ""}</div>
                      <div className="item-meta">{[item.brand !== item.name ? item.brand : "", item.sku || ""].filter(Boolean).join(" · ")}</div>
                    </div>
                    <div className="item-price">{item.price === null ? "—" : formatRs(item.price)}</div>
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
    </>
  );
}
