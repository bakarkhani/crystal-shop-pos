import { authorizeRequest } from "./access.js";
import { createAuthAdminClient, createRecoverySender } from "./authAdmin.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const enabledByEnvironment = () => process.env.POS_STAFF_ADMIN_ENABLED === "true";

const safeFailure = (status, reason, code = "UNAVAILABLE", extra = {}) => ({ status, body: { ok: false, reason, code, ...extra } });

async function findUserByEmail(admin, email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    const users = Array.isArray(data?.users) ? data.users : [];
    const found = users.find((user) => String(user.email || "").toLowerCase() === email);
    if (found) return found;
    if (users.length < 100) return null;
  }
  throw new Error("Auth user search exceeded its safe page limit");
}

async function getMembership(client, userId) {
  const { data, error } = await client.from("staff")
    .select("user_id, display_name, role, active, updated_at")
    .eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data || null;
}

function redirectUrl(req) {
  const configured = process.env.POS_AUTH_REDIRECT_URL;
  if (configured) return configured;
  const host = String(req.headers?.host || "");
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return null;
  return `http://${host}/login?recovery=1`;
}

export function createStaffInvitationHandler({
  authorize = authorizeRequest,
  createAdmin = createAuthAdminClient,
  createRecovery = createRecoverySender,
  enabled = enabledByEnvironment,
} = {}) {
  return async function staffInvitationHandler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Vary", "Authorization");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ ok: false, reason: "This endpoint accepts employee invitations only." });
    }
    const access = await authorize(req, { ownerOnly: true });
    if (access.status !== 200) return res.status(access.status).json(access.body);
    if (req.headers?.["x-pos-data-mode"] === "demo") return res.status(403).json({ ok: false, reason: "Staff invitations are unavailable in Demo Mode." });
    if (!(typeof enabled === "function" ? enabled() : enabled)) return res.status(503).json({ ok: false, reason: "Staff invitations are disabled pending local acceptance." });

    const input = req.body?.request;
    const email = String(input?.email || "").trim().toLowerCase();
    const displayName = String(input?.display_name || "").trim();
    const reason = String(input?.reason || "").trim();
    if (!input || !UUID.test(input.operation_id || "") || !EMAIL.test(email) || email.length > 254
        || !displayName || displayName.length > 80 || input.role !== "staff"
        || !reason || reason.length > 240 || (input.resend !== undefined && typeof input.resend !== "boolean")) {
      return res.status(422).json({ ok: false, reason: "Invalid employee invitation request." });
    }

    const admin = createAdmin();
    const sendRecovery = createRecovery();
    const redirectTo = redirectUrl(req);
    if (!admin || !sendRecovery || !redirectTo) return res.status(503).json({ ok: false, reason: "Secure staff invitation provisioning is not configured." });

    let user;
    let created = false;
    try {
      user = await findUserByEmail(admin, email);
      if (!user) {
        const result = await admin.auth.admin.inviteUserByEmail(email, {
          redirectTo,
          data: { display_name: displayName, pos_invitation_operation: input.operation_id },
        });
        if (result.error || !result.data?.user?.id) {
          const status = Number(result.error?.status) === 429 ? 429 : 503;
          return res.status(status).json(safeFailure(status, "The invitation email could not be created.", "AUTH_INVITE_FAILED").body);
        }
        user = result.data.user;
        created = true;
      }

      const membership = await getMembership(access.client, user.id);
      if (membership?.active === true && membership.role === "staff") {
        if (input.resend === true) {
          const delivery = await sendRecovery(email, redirectTo);
          if (delivery?.error) return res.status(503).json(safeFailure(503, "The staff account is active, but recovery instructions could not be sent.", "DELIVERY_FAILED", { recoverable: true }).body);
        }
        return res.status(200).json({ ok: true, invitation: { user_id: user.id, email, role: "staff", active: true, status: input.resend ? "recovery_sent" : "already_active", created: false } });
      }
      if (membership) {
        return res.status(409).json({
          ok: false,
          reason: "This identity already has a staff membership. Use the audited staff controls to change or reactivate it.",
          code: "EXISTING_MEMBERSHIP",
        });
      }

      const request = {
        operation_id: input.operation_id,
        user_id: user.id,
        display_name: displayName,
        role: "staff",
        active: true,
        reason,
      };
      const mutation = await access.client.rpc("trusted_manage_staff", { p_request: request });
      if (mutation.error) {
        const code = String(mutation.error.code || "");
        const status = code === "42501" ? 403 : code === "23505" || code === "23514" ? 409 : code === "22023" ? 422 : 503;
        return res.status(status).json(safeFailure(status, "The Auth identity exists, but staff membership is still pending. Retry with the same request ID.", code || "MEMBERSHIP_PENDING", { recoverable: true }).body);
      }

      // New Auth invitations already sent an invite. Existing identities need
      // a recovery message so they can establish a password without account deletion.
      if (!created) {
        const delivery = await sendRecovery(email, redirectTo);
        if (delivery?.error) return res.status(503).json(safeFailure(503, "Membership is active, but password setup instructions could not be sent. Resend safely.", "DELIVERY_FAILED", { recoverable: true }).body);
      }
      return res.status(201).json({ ok: true, invitation: { user_id: user.id, email, role: "staff", active: true, status: created ? "invited" : "recovery_sent", created } });
    } catch {
      return res.status(503).json({ ok: false, reason: "Staff invitation provisioning is temporarily unavailable.", code: "UNAVAILABLE" });
    }
  };
}
