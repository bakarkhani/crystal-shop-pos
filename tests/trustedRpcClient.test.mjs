import { test } from "node:test";
import assert from "node:assert/strict";
import { createTrustedRpcClient } from "../lib/trustedRpcClient.js";

const operationId = "40000000-0000-0000-0000-000000000902";
const authClient = (session = { access_token: "synthetic.token.signature" }) => ({ auth: { getSession: async () => ({ data: { session } }) } });

test("client adapter refuses disabled, demo, offline and unauthenticated writes without fetch", async () => {
  let calls = 0; const fetchFn = async () => { calls++; };
  assert.equal((await createTrustedRpcClient({ client: authClient(), fetchFn })("checkout", { operation_id: operationId })).status, 503);
  assert.equal((await createTrustedRpcClient({ client: authClient(), enabled: true, isDemo: () => true, fetchFn })("checkout", { operation_id: operationId })).status, 403);
  assert.equal((await createTrustedRpcClient({ client: authClient(), enabled: true, isOnline: () => false, fetchFn })("checkout", { operation_id: operationId })).status, 503);
  assert.equal((await createTrustedRpcClient({ client: authClient(null), enabled: true, fetchFn })("checkout", { operation_id: operationId })).status, 401);
  assert.equal(calls, 0);
});

test("client adapter sends one same-origin bearer request and preserves operation identity", async () => {
  let sent;
  const call = createTrustedRpcClient({ client: authClient(), enabled: true, fetchFn: async (...args) => { sent = args; return { ok: true, status: 200, json: async () => ({ ok: true, result: { sale_id: "sale-1" } }) }; } });
  assert.equal((await call("checkout", { operation_id: operationId, lines: [] })).result.sale_id, "sale-1");
  assert.equal(sent[0], "/api/transactions/checkout");
  assert.equal(sent[1].headers.Authorization, "Bearer synthetic.token.signature");
  assert.deepEqual(JSON.parse(sent[1].body), { request: { operation_id: operationId, lines: [] } });
  assert.equal(sent[1].credentials, "omit");
});

test("simultaneous duplicate submits share one request; later retries keep the same operation ID", async () => {
  let release; let count = 0;
  const response = new Promise((resolve) => { release = resolve; });
  const call = createTrustedRpcClient({ client: authClient(), enabled: true, fetchFn: async () => { count++; return response; } });
  const first = call("checkout", { operation_id: operationId });
  const second = call("checkout", { operation_id: operationId });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(count, 1);
  release({ ok: true, status: 200, json: async () => ({ ok: true, result: { sale_id: "sale-1" } }) });
  assert.deepEqual(await first, await second);
});

test("network and server failures are fail-closed and never fall back to local writes", async () => {
  const network = createTrustedRpcClient({ client: authClient(), enabled: true, fetchFn: async () => { throw new Error("private provider detail"); } });
  assert.match((await network("checkout", { operation_id: operationId })).reason, /Confirm the transaction state/);
  const rejected = createTrustedRpcClient({ client: authClient(), enabled: true, fetchFn: async () => ({ ok: false, status: 409, json: async () => ({ ok: false, reason: "The operation conflicts with current business state." }) }) });
  assert.equal((await rejected("checkout", { operation_id: operationId })).status, 409);
});
