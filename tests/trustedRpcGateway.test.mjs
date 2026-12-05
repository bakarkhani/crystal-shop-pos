import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrustedRpcHandler } from "../lib/server/trustedRpc.js";
import route from "../pages/api/transactions/[operation].js";

const operationId = "40000000-0000-0000-0000-000000000901";
const request = (operation = "checkout", body = { request: { operation_id: operationId, lines: [] } }) => ({
  method: "POST", query: { operation }, body,
  headers: { authorization: "Bearer synthetic.token.signature", "x-pos-data-mode": "business" },
});
async function invoke(handler, req) {
  const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; } };
  await handler(req, res); return res;
}
function fixture({ role = "owner", rpcData = { sale_id: "sale-1", total: 10, change: 0, payment_method: "digital", acquisition_cost: 9 }, rpcError = null, operationEnabled = () => true } = {}) {
  const calls = [];
  const access = { status: 200, profile: { role }, client: { rpc: async (...args) => { calls.push(args); return { data: rpcData, error: rpcError }; } } };
  const authorize = async (_req, options) => { calls.push(["authorize", options]); if (options.ownerOnly && role !== "owner") return { status: 403, body: { ok: false, reason: "Verified staff access is required." } }; return access; };
  return { calls, handler: createTrustedRpcHandler({ authorize, writesEnabled: true, operationEnabled }) };
}

test("default route is write-disabled and non-POST methods cannot reach authorization", async () => {
  assert.equal((await invoke(route, { ...request(), headers: {} })).statusCode, 401);
  const f = fixture();
  const res = await invoke(f.handler, { ...request(), method: "GET" });
  assert.equal(res.statusCode, 405); assert.deepEqual(f.calls, []);
});

test("a verified caller still cannot mutate while the server gate is off", async () => {
  const calls = [];
  const handler = createTrustedRpcHandler({ writesEnabled: false, authorize: async () => { calls.push("authorize"); return { status: 200, client: { rpc: async () => { throw new Error("must not execute"); } } }; } });
  const res = await invoke(handler, request());
  assert.equal(res.statusCode, 503); assert.deepEqual(calls, ["authorize"]);
});

test("checkout uses caller-bound RPC and projects confidential fields", async () => {
  const f = fixture({ role: "staff" });
  const res = await invoke(f.handler, request());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(f.calls[0], ["authorize", { ownerOnly: false }]);
  assert.deepEqual(f.calls[1], ["trusted_checkout", { p_request: request().body.request }]);
  assert.deepEqual(res.body.result, { sale_id: "sale-1", total: 10, change: 0, payment_method: "digital" });
  assert.ok(!JSON.stringify(res.body).includes("acquisition"));
});

test("owner boundaries and forged authoritative fields fail before RPC", async () => {
  const staff = fixture({ role: "staff" });
  assert.equal((await invoke(staff.handler, request("adjust-inventory"))).statusCode, 403);
  assert.ok(!staff.calls.some(([name]) => name === "trusted_adjust_inventory"));
  const owner = fixture();
  const forged = request("checkout", { request: { operation_id: operationId, role: "owner", actor_id: "victim" } });
  assert.equal((await invoke(owner.handler, forged)).statusCode, 422);
  assert.equal(owner.calls.length, 1);
});

test("demo, malformed envelopes and unknown operations fail closed", async () => {
  const f = fixture();
  assert.equal((await invoke(f.handler, { ...request(), headers: { ...request().headers, "x-pos-data-mode": "demo" } })).statusCode, 403);
  assert.equal((await invoke(f.handler, request("checkout", { request: { operation_id: "bad" }, role: "owner" }))).statusCode, 422);
  assert.equal((await invoke(f.handler, request("unknown"))).statusCode, 404);
});

test("SQLSTATE mapping is safe and does not expose database details", async () => {
  for (const [code, status] of [["42501", 403], ["23505", 409], ["23514", 409], ["55000", 409], ["22023", 422], ["22P02", 422], ["XX000", 503]]) {
    const f = fixture({ rpcError: { code, message: "private SQL and token" } });
    const res = await invoke(f.handler, request());
    assert.equal(res.statusCode, status); assert.equal(res.body.code, code);
    assert.ok(!JSON.stringify(res.body).includes("private SQL"));
  }
});

test("product administration has an independent default-off owner gate", async () => {
  const calls = [];
  const authorize = async (_req, options) => ({ status: 200, profile: { role: "owner" }, client: { rpc: async (...args) => { calls.push(args); return { data: { item_id: "product-1", product_variant_id: operationId }, error: null }; } } });
  const body = { request: { operation_id: operationId, action: "create", name: "Baby item", category: "Baby Care", selling_unit: "unit", selling_price: 10 } };
  const disabled = createTrustedRpcHandler({ authorize, writesEnabled: false, operationEnabled: () => false });
  assert.equal((await invoke(disabled, request("manage-product", body))).statusCode, 503);
  assert.equal(calls.length, 0);
  const enabled = createTrustedRpcHandler({ authorize, writesEnabled: false, operationEnabled: (flag) => flag === "POS_PRODUCT_ADMIN_ENABLED" });
  const response = await invoke(enabled, request("manage-product", body));
  assert.equal(response.statusCode, 200);
  assert.deepEqual(calls[0], ["trusted_manage_product", { p_request: body.request }]);
});

test("register close has a separate default-off activation gate", async () => {
  const f = fixture({ operationEnabled: () => false });
  const res = await invoke(f.handler, request("close-register", { request: { operation_id: operationId, session_id: operationId, counted_cash: 20 } }));
  assert.equal(res.statusCode, 503); assert.match(res.body.reason, /operational acceptance/i);
  assert.equal(f.calls.length, 1);
});

test("accepted register close is owner-only and projects reconciliation fields", async () => {
  const rpcData = { operation_id: operationId, session_id: operationId, expected_cash: 20, counted_cash: 19, discrepancy: -1, reason: "Till short", created_at: "2026-11-30T00:00:00Z", actor: "secret" };
  const owner = fixture({ rpcData });
  const response = await invoke(owner.handler, request("close-register", { request: { operation_id: operationId, session_id: operationId, counted_cash: 19, reason: "Till short" } }));
  assert.equal(response.statusCode, 200);
  assert.deepEqual(owner.calls[1], ["trusted_close_register", { p_request: request("close-register", { request: { operation_id: operationId, session_id: operationId, counted_cash: 19, reason: "Till short" } }).body.request }]);
  assert.equal(response.body.result.discrepancy, -1); assert.equal("actor" in response.body.result, false);
  const cashier = fixture({ role: "staff", rpcData });
  assert.equal((await invoke(cashier.handler, request("close-register"))).statusCode, 403);
  assert.equal(cashier.calls.length, 1);
});
