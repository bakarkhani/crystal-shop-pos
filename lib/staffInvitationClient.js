const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createStaffInvitationClient({ client, enabled = false, fetchFn = globalThis.fetch, isDemo = () => false }) {
  return async function inviteStaff(request) {
    if (!enabled) return { ok: false, status: 503, reason: "Staff invitations are disabled pending local acceptance." };
    if (isDemo()) return { ok: false, status: 403, reason: "Staff invitations are unavailable in Demo Mode." };
    if (!request || !UUID.test(request.operation_id || "")) return { ok: false, status: 422, reason: "Invalid employee invitation request." };
    try {
      const { data, error } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (error || !token) return { ok: false, status: 401, reason: "Sign in with a valid session." };
      const response = await fetchFn("/api/staff/invite", {
        method: "POST", cache: "no-store", credentials: "omit", redirect: "error",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-POS-Data-Mode": "business" },
        body: JSON.stringify({ request }),
      });
      const body = await response.json().catch(() => null);
      return response.ok && body?.ok === true ? body : { ok: false, status: response.status, reason: body?.reason || "Employee invitation was not completed.", code: body?.code, recoverable: body?.recoverable === true };
    } catch {
      return { ok: false, status: 503, reason: "Network error. Retry with the same invitation request ID.", recoverable: true };
    }
  };
}
