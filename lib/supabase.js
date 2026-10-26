import { createClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseEnabled = Boolean(URL && KEY);

export const supabase = supabaseEnabled ? createClient(URL, KEY) : null;

export async function pushItemsToSupabase(items) {
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured" };
  const { error } = await supabase.from("items").upsert(
    items.map((i) => ({
      id: i.id,
      name: i.name,
      brand: i.brand,
      category: i.category,
      size: i.size,
      price: i.price,
      note: i.note,
      updated_at: i.updatedAt,
    })),
    { onConflict: "id" }
  );
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}

export async function pullItemsFromSupabase() {
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured", items: [] };
  const { data, error } = await supabase.from("items").select("*");
  if (error) return { ok: false, reason: error.message, items: [] };
  const items = (data || []).map((r) => ({
    id: r.id,
    name: r.name,
    brand: r.brand,
    category: r.category,
    size: r.size,
    price: r.price,
    note: r.note,
    updatedAt: r.updated_at,
  }));
  return { ok: true, items };
}

export async function pushSalesToSupabase(sales) {
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured" };
  const { error } = await supabase.from("sales").upsert(
    sales.map((s) => ({
      id: s.id,
      date_iso: s.dateISO,
      lines: s.lines,
      total: s.total,
      amount_received: s.amountReceived,
      change: s.change,
    })),
    { onConflict: "id" }
  );
  if (error) return { ok: false, reason: error.message };
  return { ok: true };
}
