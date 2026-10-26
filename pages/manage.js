import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import {
  getItems,
  upsertItem,
  deleteItem,
  itemsToCSV,
  csvToItems,
  saveItems,
} from "../lib/store";
import { supabaseEnabled, pushItemsToSupabase, pullItemsFromSupabase } from "../lib/supabase";

const BLANK = { id: "", name: "", brand: "", category: "", size: "", price: "", note: "" };

function ManagePage() {
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(BLANK);
  const [status, setStatus] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    setItems(getItems());
  }, []);

  function refresh() {
    setItems(getItems());
  }

  function handleFormChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSave(e) {
    e.preventDefault();
    if (!form.name || form.price === "") {
      setStatus("Name and price are required.");
      return;
    }
    upsertItem({ ...form, price: Number(form.price) });
    setForm(BLANK);
    setStatus("Saved.");
    refresh();
  }

  function handleEdit(item) {
    setForm({
      id: item.id,
      name: item.name,
      brand: item.brand,
      category: item.category,
      size: item.size,
      price: item.price,
      note: item.note,
    });
    setStatus("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleDelete(id) {
    if (!window.confirm("Delete this item?")) return;
    deleteItem(id);
    refresh();
  }

  function handleExportCSV() {
    const csv = itemsToCSV(items);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `crystal-shop-prices-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imported = csvToItems(String(reader.result));
      if (imported.length === 0) {
        setStatus("No rows found in that CSV.");
        return;
      }
      if (
        window.confirm(
          `Import ${imported.length} rows? This replaces items with the same ID and adds new ones.`
        )
      ) {
        const existing = getItems();
        const byId = new Map(existing.map((i) => [i.id, i]));
        imported.forEach((i) => byId.set(i.id, i));
        saveItems(Array.from(byId.values()));
        refresh();
        setStatus(`Imported ${imported.length} rows.`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  async function handlePush() {
    setStatus("Syncing to Supabase…");
    const res = await pushItemsToSupabase(items);
    setStatus(res.ok ? "Synced to Supabase." : `Sync failed: ${res.reason}`);
  }

  async function handlePull() {
    setStatus("Pulling from Supabase…");
    const res = await pullItemsFromSupabase();
    if (!res.ok) {
      setStatus(`Pull failed: ${res.reason}`);
      return;
    }
    if (res.items.length === 0) {
      setStatus("No items found in Supabase yet — push first.");
      return;
    }
    if (window.confirm(`Replace local catalog with ${res.items.length} items from Supabase?`)) {
      saveItems(res.items);
      refresh();
      setStatus("Pulled from Supabase.");
    }
  }

  const filtered = query
    ? items.filter((i) =>
        [i.name, i.brand, i.category, i.size].filter(Boolean).some((f) =>
          f.toLowerCase().includes(query.toLowerCase())
        )
      )
    : items;

  return (
    <>
      <Head>
        <title>Manage Prices — Crystal Shop</title>
      </Head>
      <Nav title="Manage Prices" />
      <div className="container">
        <form className="card" onSubmit={handleSave}>
          <div className="section-title" style={{ marginTop: 0 }}>
            {form.id ? "Edit item" : "Add new item"}
          </div>
          <div className="form-grid">
            <div>
              <label>Name *</label>
              <input value={form.name} onChange={(e) => handleFormChange("name", e.target.value)} required />
            </div>
            <div>
              <label>Brand</label>
              <input value={form.brand} onChange={(e) => handleFormChange("brand", e.target.value)} />
            </div>
            <div>
              <label>Category</label>
              <input value={form.category} onChange={(e) => handleFormChange("category", e.target.value)} />
            </div>
            <div>
              <label>Size</label>
              <input value={form.size} onChange={(e) => handleFormChange("size", e.target.value)} />
            </div>
            <div>
              <label>Price (Rs.) *</label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.price}
                onChange={(e) => handleFormChange("price", e.target.value)}
                required
              />
            </div>
            <div>
              <label>Note</label>
              <input value={form.note} onChange={(e) => handleFormChange("note", e.target.value)} />
            </div>
          </div>
          <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
            <button className="btn" type="submit">
              {form.id ? "Save Changes" : "Add Item"}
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
          {status && <p className="hint" style={{ marginTop: 10 }}>{status}</p>}
        </form>

        <div className="toolbar">
          <button className="btn secondary" onClick={handleExportCSV}>
            Export CSV (open in Excel)
          </button>
          <button className="btn secondary" onClick={handleImportClick}>
            Import CSV
          </button>
          <input
            type="file"
            accept=".csv,text/csv"
            ref={fileInputRef}
            style={{ display: "none" }}
            onChange={handleImportFile}
          />
          {supabaseEnabled && (
            <>
              <button className="btn secondary" onClick={handlePush}>
                Sync ↑ to Supabase
              </button>
              <button className="btn secondary" onClick={handlePull}>
                Sync ↓ from Supabase
              </button>
            </>
          )}
        </div>
        {!supabaseEnabled && (
          <p className="hint">
            Cloud sync is off — set NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY to enable it.
          </p>
        )}

        <input
          className="search-box"
          placeholder="Filter items…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {filtered.map((i) => (
          <div className="card item-row" key={i.id}>
            <div>
              <div className="item-name">
                {i.name}
                {i.size ? ` — ${i.size}` : ""}
              </div>
              <div className="item-meta">
                {[i.brand !== i.name ? i.brand : "", i.category, i.note].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="item-price" style={{ marginBottom: 6 }}>
                Rs. {i.price}
              </div>
              <div className="row-actions">
                <button className="btn secondary" onClick={() => handleEdit(i)}>
                  Edit
                </button>
                <button className="btn danger" onClick={() => handleDelete(i.id)}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Manage() {
  return (
    <RequireAuth>
      <ManagePage />
    </RequireAuth>
  );
}
