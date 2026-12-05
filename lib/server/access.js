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
const REGISTER_SESSION_FIELDS = ["id", "register_reference", "opening_cash", "opened_at", "opened_by_name", "status", "actual_closing_cash", "expected_closing_cash", "discrepancy", "closed_at"];
const REGISTER_MOVEMENT_FIELDS = ["id", "movement_type", "signed_amount", "created_at"];
const REGISTER_RECONCILIATION_FIELDS = ["expected_cash", "counted_cash", "discrepancy", "reason", "created_at"];
const EXPENSE_CATEGORY_FIELDS = ["id", "name", "active"];
const EXPENSE_FIELDS = ["id", "category_snapshot", "description", "amount", "expense_date", "payment_method", "register_session_id", "created_at"];
const PRODUCT_ITEM_FIELDS = ["id", "name", "brand", "category", "size", "active", "updated_at"];
const PRODUCT_VARIANT_FIELDS = ["id", "item_id", "pieces_per_pack", "sku", "barcode", "primary_selling_unit", "approval_status", "active", "updated_at"];
const PRODUCT_PRICE_FIELDS = ["product_variant_id", "regular_pack", "regular_loose", "regular_unit", "approved"];
const INVENTORY_BALANCE_FIELDS = ["product_variant_id", "sealed_packs", "loose_pieces", "individual_units", "confirmation_status", "last_movement_id", "updated_at"];
const INVENTORY_MOVEMENT_FIELDS = ["id", "operation_id", "product_variant_id", "movement_type", "sealed_pack_delta", "loose_piece_delta", "individual_unit_delta", "previous_state", "resulting_state", "reason", "source_type", "source_id", "created_at"];
const COST_POOL_FIELDS = ["product_variant_id", "selling_unit", "known_quantity", "unknown_quantity", "known_value", "average_unit_cost", "updated_at"];
const SUPPLIER_FIELDS = ["id", "name", "contact_person", "phone", "whatsapp", "email", "address", "reference", "notes", "active", "created_at", "updated_at"];
const PURCHASE_INVOICE_FIELDS = ["id", "operation_id", "supplier_id", "supplier_snapshot", "supplier_invoice_reference", "purchase_date", "subtotal", "supplier_discount", "additional_charges", "total", "amount_paid", "outstanding", "due_date", "payment_status", "status", "receiving_status", "created_at", "finalized_at"];
const PURCHASE_LINE_FIELDS = ["id", "purchase_id", "product_variant_id", "product_snapshot", "selling_unit", "quantity", "unit_cost", "allocated_cost", "pieces_per_pack", "received_quantity"];
const SUPPLIER_PAYMENT_FIELDS = ["id", "operation_id", "purchase_id", "supplier_id", "amount", "payment_method", "payment_date", "transaction_reference", "created_at"];
const SALE_FIELDS = ["id", "date_iso", "lines", "total", "amount_received", "change", "created_by"];
const SALE_LINE_FIELDS = ["id", "sale_id", "product_variant_id", "product_snapshot", "selling_unit", "quantity", "regular_unit_price", "actual_unit_price", "discount_amount", "line_total", "purchase_cost_snapshot", "cogs", "cost_complete"];
const CUSTOMER_RETURN_FIELDS = ["id", "operation_id", "sale_id", "reason", "refund_method", "refund_total", "created_at"];
const RETURN_LINE_FIELDS = ["id", "return_id", "sale_line_id", "quantity", "condition", "refund_amount", "cost_reversal", "snapshot"];
const REFUND_FIELDS = ["id", "operation_id", "return_id", "amount", "refund_method", "created_at"];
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
  if (!["profile", "catalog", "cashierCatalog", "staff", "register", "finance", "products", "inventory", "financials", "backup"].includes(operation)) throw new Error("Invalid server operation");
  const { authorize = authorizeRequest, ...authorizationDependencies } = dependencies;
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Vary", "Authorization");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({ ok: false, reason: "This server operation is read-only." });
    }
    const access = await authorize(req, { ...authorizationDependencies, ownerOnly: !["profile", "cashierCatalog", "register"].includes(operation) });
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
      if (operation === "register") {
        const result = await access.client.rpc("get_current_register_projection");
        if (result.error) {
          const status = result.error.code === "42501" ? 403 : 503;
          return res.status(status).json(denied(status).body);
        }
        const data = result.data;
        if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.movements)
            || !Object.prototype.hasOwnProperty.call(data, "session")
            || !Object.prototype.hasOwnProperty.call(data, "expected_cash")
            || !Object.prototype.hasOwnProperty.call(data, "reconciliation")
            || (data.session !== null && (!data.session || typeof data.session !== "object" || Array.isArray(data.session)))
            || (data.reconciliation !== null && (!data.reconciliation || typeof data.reconciliation !== "object" || Array.isArray(data.reconciliation)))
            || data.movements.some((row) => !row || typeof row !== "object" || Array.isArray(row))
            || (data.expected_cash !== null && (typeof data.expected_cash !== "number" || !Number.isFinite(data.expected_cash)))) {
          return res.status(503).json(denied(503).body);
        }
        const owner = access.profile?.role === "owner";
        const session = pick(data.session, REGISTER_SESSION_FIELDS);
        if (!owner && session) {
          session.actual_closing_cash = null;
          session.expected_closing_cash = null;
          session.discrepancy = null;
          session.closed_at = null;
        }
        return res.status(200).json({
          ok: true,
          session,
          expected_cash: owner || session?.status === "open" ? data.expected_cash : null,
          movements: owner ? data.movements.map((row) => pick(row, REGISTER_MOVEMENT_FIELDS)) : [],
          reconciliation: owner ? pick(data.reconciliation, REGISTER_RECONCILIATION_FIELDS) : null,
        });
      }
      if (operation === "finance") {
        const [categories, expenses] = await Promise.all([
          access.client.from("expense_categories").select(EXPENSE_CATEGORY_FIELDS.join(", ")).order("name"),
          access.client.from("expenses").select(EXPENSE_FIELDS.join(", ")).order("expense_date", { ascending: false }).limit(200),
        ]);
        if (categories.error || expenses.error || !Array.isArray(categories.data) || !Array.isArray(expenses.data)) return res.status(503).json(denied(503).body);
        return res.status(200).json({ ok: true, categories: categories.data.map((row) => pick(row, EXPENSE_CATEGORY_FIELDS)), expenses: expenses.data.map((row) => pick(row, EXPENSE_FIELDS)) });
      }
      if (operation === "products") {
        const [items, variants, prices] = await Promise.all([
          access.client.from("items").select(PRODUCT_ITEM_FIELDS.join(", ")).order("name"),
          access.client.from("product_variants").select(PRODUCT_VARIANT_FIELDS.join(", ")),
          access.client.from("product_prices").select(PRODUCT_PRICE_FIELDS.join(", ")),
        ]);
        if (items.error || variants.error || prices.error || !Array.isArray(items.data) || !Array.isArray(variants.data) || !Array.isArray(prices.data)) return res.status(503).json(denied(503).body);
        const variantByItem = new Map(variants.data.map((row) => [row.item_id, pick(row, PRODUCT_VARIANT_FIELDS)]));
        const priceByVariant = new Map(prices.data.map((row) => [row.product_variant_id, pick(row, PRODUCT_PRICE_FIELDS)]));
        const products = items.data.map((row) => {
          const item = pick(row, PRODUCT_ITEM_FIELDS); const variant = variantByItem.get(item.id) || null;
          return { ...item, variant, prices: variant ? priceByVariant.get(variant.id) || null : null };
        });
        return res.status(200).json({ ok: true, products });
      }
      if (operation === "inventory") {
        const [balances, movements, costs, suppliers, invoices, lines, payments] = await Promise.all([
          access.client.from("inventory_balances").select(INVENTORY_BALANCE_FIELDS.join(", ")),
          access.client.from("inventory_movements").select(INVENTORY_MOVEMENT_FIELDS.join(", ")).order("created_at", { ascending: false }).limit(500),
          access.client.from("inventory_cost_pools").select(COST_POOL_FIELDS.join(", ")),
          access.client.from("suppliers").select(SUPPLIER_FIELDS.join(", ")).order("name"),
          access.client.from("purchase_invoices").select(PURCHASE_INVOICE_FIELDS.join(", ")).order("purchase_date", { ascending: false }).limit(500),
          access.client.from("purchase_invoice_lines").select(PURCHASE_LINE_FIELDS.join(", ")),
          access.client.from("supplier_payments").select(SUPPLIER_PAYMENT_FIELDS.join(", ")).order("payment_date", { ascending: false }).limit(500),
        ]);
        const results = [balances, movements, costs, suppliers, invoices, lines, payments];
        if (results.some((result) => result.error) || results.some((result) => !Array.isArray(result.data))) {
          return res.status(503).json(denied(503).body);
        }
        return res.status(200).json({
          ok: true,
          balances: balances.data.map((row) => pick(row, INVENTORY_BALANCE_FIELDS)),
          movements: movements.data.map((row) => pick(row, INVENTORY_MOVEMENT_FIELDS)),
          costPools: costs.data.map((row) => pick(row, COST_POOL_FIELDS)),
          suppliers: suppliers.data.map((row) => pick(row, SUPPLIER_FIELDS)),
          invoices: invoices.data.map((row) => pick(row, PURCHASE_INVOICE_FIELDS)),
          invoiceLines: lines.data.map((row) => pick(row, PURCHASE_LINE_FIELDS)),
          payments: payments.data.map((row) => pick(row, SUPPLIER_PAYMENT_FIELDS)),
        });
      }
      if (operation === "financials") {
        const [sales, saleLines, returns, returnLines, refunds, expenses, costPools, items, variants] = await Promise.all([
          access.client.from("sales").select(SALE_FIELDS.join(", ")).order("date_iso", { ascending: false }).limit(1000),
          access.client.from("sale_lines").select(SALE_LINE_FIELDS.join(", ")),
          access.client.from("customer_returns").select(CUSTOMER_RETURN_FIELDS.join(", ")).order("created_at", { ascending: false }).limit(1000),
          access.client.from("return_lines").select(RETURN_LINE_FIELDS.join(", ")),
          access.client.from("refunds").select(REFUND_FIELDS.join(", ")).order("created_at", { ascending: false }).limit(1000),
          access.client.from("expenses").select(EXPENSE_FIELDS.join(", ")).order("expense_date", { ascending: false }).limit(1000),
          access.client.from("inventory_cost_pools").select(COST_POOL_FIELDS.join(", ")),
          access.client.from("items").select(PRODUCT_ITEM_FIELDS.join(", ")),
          access.client.from("product_variants").select(PRODUCT_VARIANT_FIELDS.join(", ")),
        ]);
        const results = [sales, saleLines, returns, returnLines, refunds, expenses, costPools, items, variants];
        if (results.some((result) => result.error) || results.some((result) => !Array.isArray(result.data))) {
          return res.status(503).json(denied(503).body);
        }
        return res.status(200).json({
          ok: true,
          sales: sales.data.map((row) => pick(row, SALE_FIELDS)),
          saleLines: saleLines.data.map((row) => {
            const line = pick(row, SALE_LINE_FIELDS);
            const variant = variants.data.find((candidate) => candidate.id === line.product_variant_id);
            const item = variant ? items.data.find((candidate) => candidate.id === variant.item_id) : null;
            line.product_snapshot = { ...(line.product_snapshot || {}), name: item?.name || null, brand: item?.brand || line.product_snapshot?.brand || null, size: variant?.diaper_size || item?.size || null };
            return line;
          }),
          returns: returns.data.map((row) => pick(row, CUSTOMER_RETURN_FIELDS)),
          returnLines: returnLines.data.map((row) => pick(row, RETURN_LINE_FIELDS)),
          refunds: refunds.data.map((row) => pick(row, REFUND_FIELDS)),
          expenses: expenses.data.map((row) => pick(row, EXPENSE_FIELDS)),
          costPools: costPools.data.map((row) => pick(row, COST_POOL_FIELDS)),
        });
      }
      if (operation === "backup") {
        const tables = [
          "staff", "items", "product_variants", "product_prices", "inventory_balances", "inventory_movements",
          "inventory_cost_pools", "suppliers", "purchase_invoices", "purchase_invoice_lines",
          "supplier_payments", "sales", "sale_lines", "sale_payments", "customer_returns",
          "return_lines", "refunds", "expenses", "expense_categories", "register_sessions",
          "cash_movements", "register_reconciliations", "operation_idempotency", "audit_events",
        ];
        const entries = await Promise.all(tables.map(async (table) => {
          const result = await access.client.from(table).select("*").limit(100000);
          return [table, result];
        }));
        const failed = entries.find(([, result]) => result.error);
        if (failed) return res.status(503).json(denied(503).body);
        const data = Object.fromEntries(entries.map(([table, result]) => [table, result.data]));
        return res.status(200).json({
          ok: true,
          app: "crystal-shop-pos",
          format: 2,
          exportedAt: new Date().toISOString(),
          scope: "shared-database-owner-export",
          tables: data,
        });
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
