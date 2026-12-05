// Browser transport only. Possession of a stored session/user/role is not
// proof: the API independently verifies its bearer token and current membership.
export function createProtectedReader({ client, enabled, fetchFn, isDemo = () => false }) {
  let blocked = false;
  let epoch = 0;
  const signedOut = () => ({ ok: false, status: 401, reason: "Sign in with a valid session." });
  async function read(path) {
    if (blocked) return signedOut();
    const requestEpoch = epoch;
    if (!enabled) return { ok: false, reason: "Supabase not configured" };
    if (!["/api/auth/profile", "/api/catalog", "/api/catalog/checkout", "/api/staff", "/api/register", "/api/finance", "/api/products", "/api/inventory", "/api/financials", "/api/backup"].includes(path)) return { ok: false, reason: "Invalid protected read" };
    if (isDemo() && path !== "/api/auth/profile") return { ok: false, reason: "Business cloud reads are unavailable in Demo Mode." };
    try {
      const { data, error } = await client.auth.getSession();
      if (blocked || requestEpoch !== epoch) return signedOut();
      const token = data?.session?.access_token;
      if (error || typeof token !== "string" || !token) return { ok: false, status: 401, reason: "Sign in with a valid session." };
      const response = await fetchFn(path, {
        method: "GET", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}`, "X-POS-Data-Mode": isDemo() ? "demo" : "business" },
      });
      if (blocked || requestEpoch !== epoch) return signedOut();
      if (!response.ok) return { ok: false, status: response.status, reason: response.status === 401 ? "Sign in with a valid session." : response.status === 403 ? "Permission denied" : "Access verification is unavailable." };
      const body = await response.json();
      if (blocked || requestEpoch !== epoch) return signedOut();
      return body && body.ok === true ? body : { ok: false, reason: "Invalid server response" };
    } catch { return { ok: false, reason: "Network error" }; }
  }
  read.setSessionBlocked = (value) => { blocked = Boolean(value); epoch++; };
  return read;
}
