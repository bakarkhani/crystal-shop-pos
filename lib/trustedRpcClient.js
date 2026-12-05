const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createTrustedRpcClient({ client, enabled = false, fetchFn = globalThis.fetch, isDemo = () => false, isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false }) {
  const pending = new Map();
  return async function callTrustedOperation(operation, request) {
    if (!enabled) return { ok: false, status: 503, reason: "Trusted database writes are disabled." };
    if (isDemo()) return { ok: false, status: 403, reason: "Business writes are unavailable in Demo Mode." };
    if (!isOnline()) return { ok: false, status: 503, code: "OFFLINE", reason: "Connect to the network before submitting this transaction." };
    if (typeof operation !== "string" || !operation || !request || typeof request !== "object" || !UUID.test(request.operation_id || "")) {
      return { ok: false, status: 422, reason: "Invalid trusted transaction request." };
    }
    if (pending.has(request.operation_id)) return pending.get(request.operation_id);
    const work = (async () => {
      try {
        const { data, error } = await client.auth.getSession();
        const token = data?.session?.access_token;
        if (error || typeof token !== "string" || !token) return { ok: false, status: 401, reason: "Sign in with a valid session." };
        const response = await fetchFn(`/api/transactions/${encodeURIComponent(operation)}`, {
          method: "POST", cache: "no-store", credentials: "omit", redirect: "error",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-POS-Data-Mode": "business" },
          body: JSON.stringify({ request }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.ok !== true) return { ok: false, status: response.status, reason: body?.reason || "The trusted transaction was not completed.", code: body?.code };
        return body;
      } catch {
        return { ok: false, status: 503, code: "NETWORK", reason: "Network error. Confirm the transaction state before retrying with the same operation ID." };
      }
    })();
    pending.set(request.operation_id, work);
    try { return await work; } finally { pending.delete(request.operation_id); }
  };
}
