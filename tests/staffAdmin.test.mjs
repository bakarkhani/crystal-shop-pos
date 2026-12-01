import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createStaffAdminHandler } from "../lib/server/staffAdmin.js";
import { createStaffAdminClient } from "../lib/staffAdminClient.js";

const op = "40000000-0000-4000-8000-000000000801";
const user = "40000000-0000-4000-8000-000000000802";
const request = { operation_id: op, user_id: user, display_name: "Synthetic Cashier", role: "staff", active: true, reason: "Synthetic test" };
const invoke = async (handler, req) => { const res = { headers: {}, statusCode: 200, setHeader(k,v){this.headers[k]=v;}, status(n){this.statusCode=n;return this;}, json(v){this.body=v;return this;} }; await handler(req,res); return res; };

test("staff mutation route is owner-authorized, default-off and projects safe fields", async () => {
  let calls = 0;
  const authorize = async (_req, options) => { calls++; assert.deepEqual(options, { ownerOnly: true }); return { status: 200, client: { rpc: async (name, args) => { calls++; assert.equal(name, "trusted_manage_staff"); assert.deepEqual(args, { p_request: request }); return { data: { ...request, secret: "hidden" }, error: null }; } } }; };
  const disabled = createStaffAdminHandler({ authorize, enabled: false });
  assert.equal((await invoke(disabled, { method: "PATCH", headers: {}, body: { request } })).statusCode, 503);
  assert.equal(calls, 1);
  const enabled = createStaffAdminHandler({ authorize, enabled: true });
  const result = await invoke(enabled, { method: "PATCH", headers: {}, body: { request } });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.staff.user_id, user);
  assert.equal(result.body.staff.secret, undefined);
});

test("staff route rejects malformed requests, demo mode and unsafe methods before RPC", async () => {
  let rpcCalls = 0;
  const authorize = async () => ({ status: 200, client: { rpc: async () => { rpcCalls++; return {}; } } });
  const handler = createStaffAdminHandler({ authorize, enabled: true });
  assert.equal((await invoke(handler, { method: "POST", headers: {}, body: { request } })).statusCode, 405);
  assert.equal((await invoke(handler, { method: "PATCH", headers: {}, body: { request: { ...request, operation_id: "bad" } } })).statusCode, 422);
  assert.equal((await invoke(handler, { method: "PATCH", headers: { "x-pos-data-mode": "demo" }, body: { request } })).statusCode, 403);
  assert.equal(rpcCalls, 0);
});

test("staff client forwards only a signed bearer request and fails closed", async () => {
  let sent;
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic.token.signature" } } }) } };
  const change = createStaffAdminClient({ client, enabled: true, fetchFn: async (...args) => { sent=args; return { ok:true, status:200, json:async()=>({ok:true,staff:{user_id:user}}) }; } });
  assert.equal((await change(request)).ok, true);
  assert.equal(sent[0], "/api/staff/manage");
  assert.equal(sent[1].headers.Authorization, "Bearer synthetic.token.signature");
  assert.equal(sent[1].credentials, "omit");
  assert.equal((await createStaffAdminClient({ client, enabled: false })(request)).status, 503);
});

test("migration 016 preserves RLS boundary, idempotency, audit and last-owner protection", async () => {
  const sql = await fs.readFile(new URL("../supabase/phase-8d/016_trusted_staff_administration.sql", import.meta.url), "utf8");
  assert.match(sql, /trusted_reserve_operation\(v_operation, 'staff\.manage'/);
  assert.match(sql, /trusted_record_audit[\s\S]*staff_membership_changed/);
  assert.match(sql, /trusted_complete_operation/);
  assert.match(sql, /last active owner must remain/);
  assert.match(sql, /revoke insert, update, delete, truncate on public\.staff/);
  assert.match(sql, /grant select on public\.staff to authenticated/);
  assert.match(sql, /create policy staff_select_self_or_owner/);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /grant execute on function public\.trusted_manage_staff\(jsonb\) to authenticated/);
  assert.match(sql, /Auth identity creation is intentionally out of scope/);
});

test("runtime assertion asset checks ACLs, nonrecursive owner policy and negative escalation", async () => {
  const sql = await fs.readFile(new URL("../supabase/testing/phase8d3_staff_admin_security_assertions.sql", import.meta.url), "utf8");
  assert.match(sql, /relrowsecurity and not c\.relforcerowsecurity/);
  assert.match(sql, /p\.prosecdef[\s\S]*pg_get_userbyid\(p\.proowner\)='postgres'/);
  assert.match(sql, /cashier staff visibility is not self-only/);
  assert.match(sql, /cashier direct escalation unexpectedly succeeded/);
  assert.match(sql, /when sqlstate '42501'/);
  assert.match(sql, /anonymous staff SELECT unexpectedly succeeded/);
  assert.match(sql, /rollback;/);
});
