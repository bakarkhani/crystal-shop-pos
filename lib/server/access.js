// Imported only by Pages Router API routes. No browser storage or service key.
import { createClient } from "@supabase/supabase-js";

export function createRequestClient(token) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let local = false;
  try { local = ["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname); } catch { local = false; }
  if (!url || !key || (!local && process.env.ALLOW_REMOTE_SUPABASE !== "true")) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const CATALOG_FIELDS = ["id", "name", "brand", "category", "size", "price", "note", "updated_at", "active"];
const STAFF_FIELDS = ["user_id", "display_name", "role", "active", "updated_at"];
const CASHIER_CATALOG_FIELDS = ["product_variant_id", "item_id", "name", "brand", "category", "size", "pack_type", "diaper_size", "pieces_per_pack", "regular_pack", "regular_loose", "regular_unit"];
const pick = (row, fields) => {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  return Object.fromEntries(fields.filter((f) => Object.prototype.hasOwnProperty.call(row, f)).map((f) => [f, row[f]]));
};
const denied = (status) => ({ status, body: { ok: false, reason: status === 401 ? "Sign in with a valid session." : status === 403 ? "Verified staff access is required." : "This server operation is unavailable." } });

export async function authorizeRequest(req, { ownerOnly = false, createClientForToken = createRequestClient } = {}) {
  const header = req.headers?.authorization;
  // Shape/length filtering is not token verification. getUser(token) below
  // delegates signature/expiry validation to Supabase Auth on every request.
  const match = typeof header === "string" && header.length <= 8192 && /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
  if (!match) return denied(401);
  try {
    const client = createClientForToken(match[1]);
    if (!client) return denied(503);
    const result = await client.auth.getUser(match[1]);
    if (result.error) return denied([400, 401, 403].includes(result.error.status) ? 401 : 503);
    const user = result.data?.user;
    if (!user || typeof user.id !== "string" || !user.id) return denied(401);
    const { data: profile, error } = await client.from("staff").select("role, active, display_name").eq("user_id", user.id).maybeSingle();
    if (error) return denied(503);
    if (!profile || profile.active !== true || !["owner", "staff"].includes(profile.role) || (ownerOnly && profile.role !== "owner")) return denied(403);
    return {
      status: 200, client,
      user: { id: user.id, email: typeof user.email === "string" ? user.email : "" },
      profile: { role: profile.role, active: true, display_name: typeof profile.display_name === "string" ? profile.display_name : "" },
    };
  } catch { return denied(503); }
}

// These handlers replace existing browser-to-Supabase reads. They do not
// introduce server checkout, business mutations, cookie sessions or demo auth.
export function createProtectedReadHandler(operation, dependencies = {}) {
  if (!["profile", "catalog", "cashierCatalog", "staff"].includes(operation)) throw new Error("Invalid server operation");
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Vary", "Authorization");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({ ok: false, reason: "This server operation is read-only." });
    }
    const access = await authorizeRequest(req, { ...dependencies, ownerOnly: !["profile", "cashierCatalog"].includes(operation) });
    if (access.status !== 200) return res.status(access.status).json(access.body);
    if (operation === "profile") return res.status(200).json({ ok: true, user: access.user, profile: access.profile });
    // Demo is never a grant. Explicit demo requests cannot fetch business rows.
    if (req.headers?.["x-pos-data-mode"] === "demo") return res.status(403).json(denied(403).body);
    try {
      if (operation === "cashierCatalog") {
        const result = await access.client.rpc("get_cashier_catalog");
        if (result.error || !Array.isArray(result.data)) return res.status(503).json(denied(503).body);
        return res.status(200).json({ ok: true, items: result.data.map((row) => pick(row, CASHIER_CATALOG_FIELDS)) });
      }
      const fields = operation === "catalog" ? CATALOG_FIELDS : STAFF_FIELDS;
      const query = access.client.from(operation === "catalog" ? "items" : "staff").select(fields.join(", "));
      const result = await (operation === "staff" ? query.order("display_name") : query);
      if (result.error || !Array.isArray(result.data)) return res.status(503).json(denied(503).body);
      const rows = result.data.map((r) => pick(r, fields));
      return res.status(200).json({ ok: true, [operation === "catalog" ? "items" : "staff"]: rows });
    } catch { return res.status(503).json(denied(503).body); }
  };
}
