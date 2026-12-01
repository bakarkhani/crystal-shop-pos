import { test } from "node:test";
import assert from "node:assert/strict";
import { createProtectedReadHandler } from "../lib/server/access.js";
import profileRoute from "../pages/api/auth/profile.js";
import catalogRoute from "../pages/api/catalog.js";
import staffRoute from "../pages/api/staff.js";

const token = "synthetic.token.signature";
const request = (extra = {}) => ({ method: "GET", headers: { authorization: `Bearer ${token}` }, ...extra });
async function invoke(handler, req = request()) {
  const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; } };
  await handler(req, res);
  return res;
}
function fixture({ role = "owner", active = true, authError = null, user = { id: "verified-user", user_metadata: { role: "owner" } }, profileError = null, dataError = null, noProfile = false } = {}) {
  const calls = [];
  const client = {
    rpc: async (name) => { calls.push(["rpc", name]); return { data: [{ product_variant_id: "variant", item_id: "item", name: "Safe", regular_pack: 10, minimum_pack: 8, acquisition_cost: 4 }], error: dataError }; },
    auth: { getUser: async (jwt) => { calls.push(["verify", jwt]); return { data: { user }, error: authError }; } },
    from(table) {
      calls.push(["from", table]);
      return { select(fields) {
        calls.push(["select", table, fields]);
        if (table === "staff" && fields === "role, active, display_name") return { eq(field, id) {
          calls.push(["identity", field, id]);
          return { maybeSingle: async () => ({ data: noProfile ? null : { role, active, display_name: "Synthetic staff" }, error: profileError }) };
        } };
        const result = { data: table === "items" ? [{ id: "p", name: "Synthetic", price: "10", active: false, cost: 9, token: "must-not-leak" }, null] : [{ user_id: "u", role: "staff", active: true, password: "must-not-leak" }], error: dataError };
        return table === "staff" ? { order: async () => result } : Promise.resolve(result);
      } };
    },
  };
  const dependencies = { createClientForToken: (jwt) => { calls.push(["client", jwt]); return client; } };
  return { calls, handler: (op) => createProtectedReadHandler(op, dependencies) };
}

test("actual default API routes reject missing bearer credentials without configuration or network", async () => {
  for (const route of [profileRoute, catalogRoute, staffRoute]) {
    const res = await invoke(route, { method: "GET", headers: {} });
    assert.equal(res.statusCode, 401);
    assert.match(res.headers["Cache-Control"], /no-store/);
  }
});

test("malformed/missing tokens and client cookies/query/body roles cannot authorize server reads", async () => {
  for (const header of [undefined, "", "Bearer", "Basic token", "Bearer invalid", [token], "Bearer a.b.c extra", `Bearer ${"a".repeat(9000)}.b.c`]) {
    const f = fixture();
    const res = await invoke(f.handler("catalog"), request({ headers: { authorization: header, cookie: "crystal_session=owner; crystal_demo_mode_v1=demo", "x-pos-data-mode": "demo", "x-role": "owner" }, query: { userId: "verified-user", role: "owner", access_token: token }, body: { role: "owner" } }));
    assert.equal(res.statusCode, 401);
    assert.deepEqual(f.calls, [], "no data queries or client construction on invalid transport");
  }
});

test("invalid signatures, missing users and expired/revoked tokens fail before membership or catalog reads", async () => {
  for (const authError of [{ status: 401, message: "expired" }, { status: 403, message: "bad signature" }, { status: 400, message: "revoked" }]) {
    const f = fixture({ authError });
    assert.equal((await invoke(f.handler("catalog"))).statusCode, 401);
    assert.ok(!f.calls.some(([type]) => type === "from"));
  }
  const f = fixture({ user: null });
  assert.equal((await invoke(f.handler("profile"))).statusCode, 401);
});

test("verified token identity selects fresh membership; user metadata and client IDs are ignored", async () => {
  const f = fixture({ role: "staff" });
  const res = await invoke(f.handler("profile"), request({ query: { userId: "victim", role: "owner" }, body: { user_id: "victim" } }));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.user.id, "verified-user");
  assert.equal(res.body.profile.role, "staff");
  assert.deepEqual(f.calls.find(([type]) => type === "identity"), ["identity", "user_id", "verified-user"]);
  assert.equal(res.body.user.user_metadata, undefined);
});

test("staff cannot access owner catalog/staff reads, even with forged owner headers or demo state", async () => {
  for (const op of ["catalog", "staff"]) {
    const f = fixture({ role: "staff" });
    const res = await invoke(f.handler(op), request({ headers: { authorization: `Bearer ${token}`, "x-role": "owner", "x-pos-data-mode": "demo" }, query: { role: "owner" } }));
    assert.equal(res.statusCode, 403);
    assert.equal(f.calls.filter(([type]) => type === "select").length, 1, "membership only, no business payload query");
  }
});

test("inactive, unknown-role and non-staff accounts are forbidden", async () => {
  for (const options of [{ active: false }, { role: "administrator" }, { role: null }, { noProfile: true }]) {
    const f = fixture(options);
    assert.equal((await invoke(f.handler("profile"))).statusCode, 403);
  }
});

test("owner catalog response preserves price/archive data and projects out costs/tokens", async () => {
  const f = fixture();
  const res = await invoke(f.handler("catalog"));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.items, [{ id: "p", name: "Synthetic", price: "10", active: false }, null]);
  assert.equal(res.headers.Vary, "Authorization");
  assert.ok(!JSON.stringify(res.body).includes("must-not-leak"));
});

test("owner staff list uses an explicit safe projection", async () => {
  const f = fixture();
  const res = await invoke(f.handler("staff"));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.staff, [{ user_id: "u", role: "staff", active: true }]);
});

test("active cashier receives only the safe approved catalog RPC projection", async () => {
  const f = fixture({ role: "staff" });
  const res = await invoke(f.handler("cashierCatalog"));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(f.calls.find(([type]) => type === "rpc"), ["rpc", "get_cashier_catalog"]);
  assert.deepEqual(res.body.items, [{ product_variant_id: "variant", item_id: "item", name: "Safe", regular_pack: 10 }]);
  assert.ok(!JSON.stringify(res.body).includes("minimum_pack"));
  assert.ok(!JSON.stringify(res.body).includes("acquisition_cost"));
});

test("explicit demo requests cannot retrieve business rows, including for an authenticated owner", async () => {
  for (const op of ["catalog", "staff"]) {
    const f = fixture();
    const res = await invoke(f.handler(op), request({ headers: { authorization: `Bearer ${token}`, "x-pos-data-mode": "demo" } }));
    assert.equal(res.statusCode, 403);
    assert.equal(f.calls.filter(([type]) => type === "select").length, 1);
  }
});

test("provider errors and missing configuration fail closed with no raw tokens/SQL in responses", async () => {
  for (const options of [{ authError: { message: `network ${token}` } }, { profileError: { message: `SQL ${token}` } }, { dataError: { message: `SQL ${token}` } }]) {
    const f = fixture(options);
    const res = await invoke(f.handler("catalog"));
    assert.equal(res.statusCode, 503);
    assert.ok(!JSON.stringify(res.body).includes(token));
    assert.ok(!JSON.stringify(res.body).includes("SQL"));
  }
  const res = await invoke(createProtectedReadHandler("catalog", { createClientForToken: () => null }));
  assert.equal(res.statusCode, 503);
});

test("routes are read-only; no methods or denied requests perform mutations", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const f = fixture();
    const res = await invoke(f.handler("catalog"), request({ method }));
    assert.equal(res.statusCode, 405);
    assert.equal(res.headers.Allow, "GET");
    assert.deepEqual(f.calls, []);
  }
});

test("membership is rechecked on every request; a deactivated account loses access", async () => {
  const f = fixture();
  const handler = f.handler("catalog");
  assert.equal((await invoke(handler)).statusCode, 200);
  // New provider fixture simulates current server membership after deactivation.
  const revoked = fixture({ active: false });
  assert.equal((await invoke(revoked.handler("catalog"))).statusCode, 403);
  assert.equal((await invoke(handler, { method: "GET", headers: {} })).statusCode, 401, "request after browser logout supplies no bearer");
});
