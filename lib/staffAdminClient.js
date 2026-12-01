const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createStaffAdminClient({ client, enabled = false, fetchFn = globalThis.fetch, isDemo = () => false }) {
  return async function changeStaff(request) {
    if (!enabled) return { ok: false, status: 503, reason: "Staff administration is disabled pending database acceptance." };
    if (isDemo()) return { ok: false, status: 403, reason: "Staff changes are unavailable in Demo Mode." };
    if (!request || !UUID.test(request.operation_id || "") || !UUID.test(request.user_id || "")) return { ok: false, status: 422, reason: "Invalid staff administration request." };
    try {
      const { data, error } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (error || !token) return { ok: false, status: 401, reason: "Sign in with a valid session." };
      const response = await fetchFn("/api/staff/manage", {
        method: "PATCH", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-POS-Data-Mode": "business" },
        body: JSON.stringify({ request }),
      });
      const body = await response.json().catch(() => null);
      return response.ok && body?.ok === true ? body : { ok: false, status: response.status, reason: body?.reason || "Staff change was not completed.", code: body?.code };
    } catch {
      return { ok: false, status: 503, reason: "Network error. Retry with the same operation ID after checking staff status." };
    }
  };
}
