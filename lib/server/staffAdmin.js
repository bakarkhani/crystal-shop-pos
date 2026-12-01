import { authorizeRequest } from "./access.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_FIELDS = ["user_id", "display_name", "role", "active", "updated"];

const enabledByEnvironment = () => process.env.POS_STAFF_ADMIN_ENABLED === "true";
const safeResult = (value) => Object.fromEntries(SAFE_FIELDS.filter((key) => Object.prototype.hasOwnProperty.call(value || {}, key)).map((key) => [key, value[key]]));

function mapError(error) {
  const code = typeof error?.code === "string" ? error.code : "";
  if (code === "42501") return { status: 403, reason: "Only an active owner can manage staff." };
  if (code === "23505") return { status: 409, reason: "This request conflicts with an earlier staff change." };
  if (code === "23514") return { status: 409, reason: "At least one active owner must remain." };
  if (code === "22023") return { status: 422, reason: "The staff account or requested values are invalid." };
  return { status: 503, reason: "Staff administration is unavailable." };
}

export function createStaffAdminHandler({ authorize = authorizeRequest, enabled = enabledByEnvironment } = {}) {
  return async function staffAdminHandler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Vary", "Authorization");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "PATCH") {
      res.setHeader("Allow", "PATCH");
      return res.status(405).json({ ok: false, reason: "This endpoint accepts staff membership changes only." });
    }
    const access = await authorize(req, { ownerOnly: true });
    if (access.status !== 200) return res.status(access.status).json(access.body);
    if (req.headers?.["x-pos-data-mode"] === "demo") return res.status(403).json({ ok: false, reason: "Staff changes are unavailable in Demo Mode." });
    if (!(typeof enabled === "function" ? enabled() : enabled)) return res.status(503).json({ ok: false, reason: "Staff administration is disabled pending database acceptance." });

    const request = req.body?.request;
    if (!request || typeof request !== "object" || Array.isArray(request)
        || !UUID.test(request.operation_id || "") || !UUID.test(request.user_id || "")
        || typeof request.display_name !== "string" || !request.display_name.trim()
        || !["owner", "staff"].includes(request.role) || typeof request.active !== "boolean"
        || typeof request.reason !== "string" || !request.reason.trim()) {
      return res.status(422).json({ ok: false, reason: "Invalid staff administration request." });
    }
    try {
      const { data, error } = await access.client.rpc("trusted_manage_staff", { p_request: request });
      if (error) {
        const mapped = mapError(error);
        return res.status(mapped.status).json({ ok: false, reason: mapped.reason, code: error.code || "UNAVAILABLE" });
      }
      return res.status(200).json({ ok: true, staff: safeResult(data) });
    } catch {
      return res.status(503).json({ ok: false, reason: "Staff administration is unavailable." });
    }
  };
}
