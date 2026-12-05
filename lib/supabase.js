import { createProtectedReader } from "./protectedRead.js";
import { createStaffAdminClient } from "./staffAdminClient.js";
import { createStaffInvitationClient } from "./staffInvitationClient.js";
import { createTrustedRpcClient } from "./trustedRpcClient.js";
import { parseCurrentRegister } from "./registerRead.js";
import { isDemoMode } from "./dataMode.js";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
// The publishable (anon) key only. A service-role / secret key must never be used here.
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const REMOTE_SUPABASE_ALLOWED = process.env.NEXT_PUBLIC_ALLOW_REMOTE_SUPABASE === "true";

function isAllowedSupabaseUrl(value) {
  try {
    const url = new URL(value);
    return REMOTE_SUPABASE_ALLOWED || ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch { return false; }
}

export const CLOUD_WRITES_ENABLED = false;
export const CLOUD_WRITE_REASON = "Cloud writes are disabled pending verified database security, catalog reconciliation and a transactional sales API.";

// Phase 8D.3 defaults to an isolated local stack. A stale remote URL must not
// silently turn local development into remote database access.
export const supabaseEnabled = Boolean(SUPABASE_URL && SUPABASE_KEY && isAllowedSupabaseUrl(SUPABASE_URL));

export const supabase = supabaseEnabled
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

const protectedRead = createProtectedReader({
  client: supabase, enabled: supabaseEnabled,
  fetchFn: (...args) => fetch(...args), isDemo: isDemoMode,
});
const staffAdmin = createStaffAdminClient({
  client: supabase,
  enabled: supabaseEnabled && process.env.NEXT_PUBLIC_STAFF_ADMIN_ENABLED === "true",
  fetchFn: (...args) => fetch(...args),
  isDemo: isDemoMode,
});
const staffInvitation = createStaffInvitationClient({
  client: supabase,
  enabled: supabaseEnabled && process.env.NEXT_PUBLIC_STAFF_ADMIN_ENABLED === "true",
  fetchFn: (...args) => fetch(...args),
  isDemo: isDemoMode,
});
const trustedRpc = createTrustedRpcClient({
  client: supabase,
  enabled: supabaseEnabled && process.env.NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED === "true",
  fetchFn: (...args) => fetch(...args),
  isDemo: isDemoMode,
});
const productAdminRpc = createTrustedRpcClient({
  client: supabase,
  enabled: supabaseEnabled && process.env.NEXT_PUBLIC_POS_PRODUCT_ADMIN_ENABLED === "true",
  fetchFn: (...args) => fetch(...args),
  isDemo: isDemoMode,
});

export const setClientSessionBlocked = (blocked) => protectedRead.setSessionBlocked(blocked);
export const callTrustedOperation = (operation, request) => trustedRpc(operation, request);
export const callProductAdminOperation = (request) => productAdminRpc("manage-product", request);

const LEGACY_ITEM_FIELDS = ["id", "name", "brand", "category", "size", "price", "note"];

// Short, user-safe description of a Supabase/PostgREST error. Raw server
// text (SQL, constraint names, URLs) is never shown to the operator.
export function describeError(error) {
  if (!error) return "Unknown error";
  const code = String(error.code || "");
  const status = Number(error.status || 0);
  if (code === "42501" || status === 401 || status === 403) return "Permission denied (this account is not allowed to do that)";
  if (code === "42P01" || code === "PGRST205" || code === "PGRST202" || status === 404) return "Not set up on the server yet (security migration not applied)";
  if (code === "23505") return "Already exists";
  if (code === "23514" || code === "22023") return "Rejected by the server (invalid value)";
  if (/fetch|network|failed to fetch|load failed/i.test(String(error.message || ""))) return "Network error";
  return code ? `Server error (code ${code})` : "Server error";
}

function fail(error) {
  return { ok: false, reason: describeError(error), code: error && error.code };
}

// ---------- Catalog (owner-managed; never pushed automatically) ----------

export async function fetchCloudItems() {
  if (isDemoMode()) return { ok: false, reason: "Cloud catalog/sales operations are unavailable in Demo Mode.", items: [] };
  const result = await protectedRead("/api/catalog");
  return { ...result, items: Array.isArray(result.items) ? result.items : [] };
}

// Cashier-safe active variants and approved selling prices. The database RPC
// intentionally excludes minimum prices, costs, stock and supplier data.
export async function fetchCheckoutCatalog() {
  if (isDemoMode()) return { ok: false, reason: "Trusted checkout catalog is unavailable in Demo Mode.", items: [] };
  const result = await protectedRead("/api/catalog/checkout");
  return { ...result, items: Array.isArray(result.items) ? result.items : [] };
}

// Uploads only the given (already reviewed) products, legacy fields only.
export async function upsertCloudItems(items) {
  if (isDemoMode()) return { ok: false, reason: "Cloud catalog/sales operations are unavailable in Demo Mode.", items: [], ids: [] };
  if (!CLOUD_WRITES_ENABLED) return { ok: false, reason: CLOUD_WRITE_REASON };
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured" };
  if (!items.length) return { ok: true, count: 0 };
  try {
    const rows = items.map((i) => {
      const row = {};
      LEGACY_ITEM_FIELDS.forEach((f) => (row[f] = i[f]));
      row.updated_at = i.updatedAt;
      return row;
    });
    const { error } = await supabase.from("items").upsert(rows, { onConflict: "id" });
    if (error) return fail(error);
    return { ok: true, count: rows.length };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Sales (insert-only; an existing cloud sale is never overwritten) ----------

export async function insertSalesIgnoringDuplicates(sales) {
  if (isDemoMode()) return { ok: false, reason: "Cloud catalog/sales operations are unavailable in Demo Mode.", items: [], ids: [] };
  if (!CLOUD_WRITES_ENABLED) return { ok: false, reason: CLOUD_WRITE_REASON };
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured" };
  if (!sales.length) return { ok: true };
  try {
    const rows = sales.map((s) => ({
      id: s.id,
      date_iso: s.dateISO,
      lines: s.lines,
      total: s.total,
      amount_received: s.amountReceived,
      change: s.change,
    }));
    // INSERT … ON CONFLICT (id) DO NOTHING: a retry or a sale uploaded before is left unchanged.
    const { error } = await supabase.from("sales").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) return fail(error);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// Which of these sale ids now exist in the cloud (used to confirm uploads).
export async function fetchExistingSaleIds(ids) {
  if (!CLOUD_WRITES_ENABLED) return { ok: false, reason: CLOUD_WRITE_REASON, ids: [] };
  if (isDemoMode()) return { ok: false, reason: "Cloud catalog/sales operations are unavailable in Demo Mode.", items: [], ids: [] };
  if (!supabaseEnabled) return { ok: false, reason: "Supabase not configured", ids: [] };
  try {
    const found = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { data, error } = await supabase.from("sales").select("id").in("id", chunk);
      if (error) return { ...fail(error), ids: found };
      (data || []).forEach((r) => found.push(r.id));
    }
    return { ok: true, ids: found };
  } catch (e) {
    return { ...fail(e), ids: [] };
  }
}

// ---------- Staff (requires the Chunk 4 Phase A database objects) ----------

export async function fetchStaffProfile() {
  return protectedRead("/api/auth/profile");
}

export async function listStaff() {
  const result = await protectedRead("/api/staff");
  return { ...result, staff: Array.isArray(result.staff) ? result.staff : [] };
}

export async function fetchCurrentRegister() {
  const result = await protectedRead("/api/register");
  if (!result.ok) return result;
  try {
    return { ok: true, ...parseCurrentRegister(result) };
  } catch {
    return { ok: false, reason: "The current register response could not be verified." };
  }
}

export async function fetchFinanceData() {
  const result = await protectedRead("/api/finance");
  return { ...result, categories: Array.isArray(result.categories) ? result.categories : [], expenses: Array.isArray(result.expenses) ? result.expenses : [] };
}

export async function fetchSharedProducts() {
  const result = await protectedRead("/api/products");
  return { ...result, products: Array.isArray(result.products) ? result.products : [] };
}

export async function fetchInventoryData() {
  const result = await protectedRead("/api/inventory");
  return {
    ...result,
    balances: Array.isArray(result.balances) ? result.balances : [],
    movements: Array.isArray(result.movements) ? result.movements : [],
    costPools: Array.isArray(result.costPools) ? result.costPools : [],
    suppliers: Array.isArray(result.suppliers) ? result.suppliers : [],
    invoices: Array.isArray(result.invoices) ? result.invoices : [],
    invoiceLines: Array.isArray(result.invoiceLines) ? result.invoiceLines : [],
    payments: Array.isArray(result.payments) ? result.payments : [],
  };
}

export async function fetchFinancialData() {
  const result = await protectedRead("/api/financials");
  return {
    ...result,
    sales: Array.isArray(result.sales) ? result.sales : [],
    saleLines: Array.isArray(result.saleLines) ? result.saleLines : [],
    returns: Array.isArray(result.returns) ? result.returns : [],
    returnLines: Array.isArray(result.returnLines) ? result.returnLines : [],
    refunds: Array.isArray(result.refunds) ? result.refunds : [],
    expenses: Array.isArray(result.expenses) ? result.expenses : [],
    costPools: Array.isArray(result.costPools) ? result.costPools : [],
  };
}

export async function fetchSharedDatabaseBackup() {
  return protectedRead("/api/backup");
}

// Owner-only on the server (set_staff_member checks the caller's role and
// refuses to leave the shop without an active owner).
export async function setStaffMember({ operationId, userId, displayName, role, active, reason }) {
  return staffAdmin({
    operation_id: operationId,
    user_id: userId,
    display_name: displayName,
    role,
    active,
    reason,
  });
}

export async function inviteStaffMember({ operationId, email, displayName, reason, resend = false }) {
  return staffInvitation({
    operation_id: operationId,
    email,
    display_name: displayName,
    role: "staff",
    reason,
    resend,
  });
}
