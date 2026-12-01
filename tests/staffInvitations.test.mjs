import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createStaffInvitationHandler } from "../lib/server/staffInvitations.js";
import { createStaffInvitationClient } from "../lib/staffInvitationClient.js";

const operation = "40000000-0000-4000-8000-000000000901";
const userId = "40000000-0000-4000-8000-000000000902";
const request = { operation_id: operation, email: "new.staff@local.invalid", display_name: "New Staff", role: "staff", reason: "Owner invitation" };
const invoke = async (handler, req) => {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  await handler(req, res);
  return res;
};

function accessFor({ membership = null, rpcError = null } = {}) {
  const query = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: membership, error: null }; } };
  return {
    status: 200,
    user: { id: "owner" },
    client: {
      from(name) { assert.equal(name, "staff"); return query; },
      async rpc(name, args) {
        assert.equal(name, "trusted_manage_staff");
        assert.equal(args.p_request.user_id, userId);
        assert.equal(args.p_request.operation_id, operation);
        return { data: rpcError ? null : args.p_request, error: rpcError };
      },
    },
  };
}

function adminWith(users = [], inviteError = null) {
  return { auth: { admin: {
    async listUsers() { return { data: { users }, error: null }; },
    async inviteUserByEmail(email, options) {
      assert.equal(email, request.email);
      assert.equal(options.data.pos_invitation_operation, operation);
      return { data: { user: inviteError ? null : { id: userId, email } }, error: inviteError };
    },
  } } };
}

test("owner invitation creates Auth identity then audited staff membership", async () => {
  let authorized;
  const handler = createStaffInvitationHandler({
    authorize: async (_req, options) => { authorized = options; return accessFor(); },
    createAdmin: () => adminWith(),
    createRecovery: () => async () => ({ error: null }),
    enabled: true,
  });
  const res = await invoke(handler, { method: "POST", headers: { host: "127.0.0.1:3000" }, body: { request } });
  assert.deepEqual(authorized, { ownerOnly: true });
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.invitation, { user_id: userId, email: request.email, role: "staff", active: true, status: "invited", created: true });
});

test("existing identity safely resumes membership and sends recovery", async () => {
  let recovery;
  const handler = createStaffInvitationHandler({
    authorize: async () => accessFor(), createAdmin: () => adminWith([{ id: userId, email: request.email }]),
    createRecovery: () => async (email, redirect) => { recovery = { email, redirect }; return { error: null }; }, enabled: true,
  });
  const res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request } });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.invitation.status, "recovery_sent");
  assert.deepEqual(recovery, { email: request.email, redirect: "http://localhost:3000/login?recovery=1" });
});

test("matching active membership is no-op unless explicit resend", async () => {
  let sent = 0;
  const membership = { user_id: userId, role: "staff", active: true };
  const handler = createStaffInvitationHandler({ authorize: async () => accessFor({ membership }), createAdmin: () => adminWith([{ id: userId, email: request.email }]), createRecovery: () => async () => { sent++; return { error: null }; }, enabled: true });
  let res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request } });
  assert.equal(res.body.invitation.status, "already_active");
  assert.equal(sent, 0);
  res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request: { ...request, resend: true } } });
  assert.equal(res.body.invitation.status, "recovery_sent");
  assert.equal(sent, 1);
});

test("invitation cannot reactivate or change an existing membership", async () => {
  let rpcCalls = 0;
  const access = accessFor({ membership: { user_id: userId, role: "staff", active: false } });
  access.client.rpc = async () => { rpcCalls++; return {}; };
  const handler = createStaffInvitationHandler({ authorize: async () => access, createAdmin: () => adminWith([{ id: userId, email: request.email }]), createRecovery: () => async () => ({ error: null }), enabled: true });
  const res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request } });
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "EXISTING_MEMBERSHIP");
  assert.equal(rpcCalls, 0);
});

test("partial Auth success is recoverable and role escalation is rejected", async () => {
  const handler = createStaffInvitationHandler({ authorize: async () => accessFor({ rpcError: { code: "50300" } }), createAdmin: () => adminWith([{ id: userId, email: request.email }]), createRecovery: () => async () => ({ error: null }), enabled: true });
  let res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request } });
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.recoverable, true);
  res = await invoke(handler, { method: "POST", headers: { host: "localhost:3000" }, body: { request: { ...request, role: "owner" } } });
  assert.equal(res.statusCode, 422);
});

test("authorization, default-off, malformed input and demo mode fail closed", async () => {
  let adminCalls = 0;
  const denied = createStaffInvitationHandler({ authorize: async () => ({ status: 403, body: { ok: false } }), createAdmin: () => { adminCalls++; }, enabled: true });
  assert.equal((await invoke(denied, { method: "POST", headers: {}, body: { request } })).statusCode, 403);
  const disabled = createStaffInvitationHandler({ authorize: async () => accessFor(), createAdmin: () => { adminCalls++; }, enabled: false });
  assert.equal((await invoke(disabled, { method: "POST", headers: {}, body: { request } })).statusCode, 503);
  const enabled = createStaffInvitationHandler({ authorize: async () => accessFor(), createAdmin: () => { adminCalls++; }, enabled: true });
  assert.equal((await invoke(enabled, { method: "POST", headers: {}, body: { request: { ...request, operation_id: "bad" } } })).statusCode, 422);
  assert.equal((await invoke(enabled, { method: "POST", headers: { "x-pos-data-mode": "demo" }, body: { request } })).statusCode, 403);
  assert.equal(adminCalls, 0);
});

test("browser invitation client sends bearer token and never administrative credentials", async () => {
  let sent;
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: "signed.user.token" } } }) } };
  const invite = createStaffInvitationClient({ client, enabled: true, fetchFn: async (...args) => { sent = args; return { ok: true, status: 201, json: async () => ({ ok: true, invitation: { status: "invited" } }) }; } });
  assert.equal((await invite(request)).ok, true);
  assert.equal(sent[0], "/api/staff/invite");
  assert.equal(sent[1].headers.Authorization, "Bearer signed.user.token");
  assert.equal(sent[1].body.includes("service_role"), false);
});

test("administrative key remains server-only and invitation route is not a business mutation bypass", async () => {
  const server = await fs.readFile(new URL("../lib/server/authAdmin.js", import.meta.url), "utf8");
  const browser = await fs.readFile(new URL("../lib/staffInvitationClient.js", import.meta.url), "utf8");
  assert.match(server, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(server, /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE/);
  assert.doesNotMatch(browser, /SERVICE_ROLE|service_role|SUPABASE_SERVICE/);
});
