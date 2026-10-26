import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import { searchItems } from "../lib/store";

export default function Home() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setItems(searchItems(""));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    setItems(searchItems(query));
  }, [query, ready]);

  const grouped = useMemo(() => {
    const map = {};
    items.forEach((i) => {
      const key = i.category || "Other";
      if (!map[key]) map[key] = [];
      map[key].push(i);
    });
    return map;
  }, [items]);

  return (
    <>
      <Head>
        <title>Crystal Shop — Price List</title>
      </Head>
      <Nav title="Crystal Shop" />
      <div className="container">
        <input
          className="search-box"
          placeholder="Search item, brand, or size…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />

        {!ready ? (
          <p className="hint">Loading…</p>
        ) : items.length === 0 ? (
          <div className="empty-state">No items match "{query}".</div>
        ) : (
          Object.keys(grouped)
            .sort()
            .map((cat) => (
              <div key={cat}>
                <div className="section-title">{cat}</div>
                {grouped[cat].map((i) => (
                  <div className="card item-row" key={i.id}>
                    <div>
                      <div className="item-name">
                        {i.name}
                        {i.size ? ` — ${i.size}` : ""}
                      </div>
                      <div className="item-meta">
                        {[i.brand !== i.name ? i.brand : "", i.note].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div className="item-price">Rs. {i.price}</div>
                  </div>
                ))}
              </div>
            ))
        )}
      </div>
    </>
  );
}
