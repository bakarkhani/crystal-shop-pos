import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createShopPasscodeHash, createShopSessionHandler, verifyShopPasscode } from "../lib/server/shopSession.js";

function response() {
  return { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; } };
}
function request(passcode, address = "127.0.0.91") { return { method: "POST", body: { passcode }, headers: { "x-forwarded-for": address }, socket: {} }; }
function fixture({ role = "owner", active = true } = {}) {
  const calls = [];
  const client = {
    auth: {
      signInWithPassword: async (credentials) => { calls.push(["signIn", credentials]); return { data: { session: { access_token: "signed.access.token", refresh_token: "refresh-token", expires_at: 123, user: { id: "shop-user" } } }, error: null }; },
      signOut: async () => {},
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role, active }, error: null }) }) }) }),
  };
  return { calls, createClient: () => client };
}

test("shared passcodes use salted scrypt and constant-format verification", () => {
  const hash = createShopPasscodeHash("a-long-shop-passcode", Buffer.alloc(16, 7));
  assert.match(hash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.equal(verifyShopPasscode("a-long-shop-passcode", hash), true);
  assert.equal(verifyShopPasscode("wrong-passcode", hash), false);
});

test("valid passcode exchanges server-only credentials for ordinary signed tokens", async () => {
  const hash = createShopPasscodeHash("a-long-shop-passcode", Buffer.alloc(16, 8));
  const f = fixture();
  const handler = createShopSessionHandler({ createClientFn: f.createClient, env: { POS_SHARED_ACCESS_ENABLED: "true", POS_SHOP_PASSCODE_HASH: hash, POS_SHARED_AUTH_EMAIL: "shop@example.test", POS_SHARED_AUTH_PASSWORD: "server-secret", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" } });
  const res = response(); await handler(request("a-long-shop-passcode"), res);
  assert.equal(res.statusCode, 200); assert.equal(res.body.ok, true);
  assert.equal(res.body.session.access_token, "signed.access.token");
  assert.deepEqual(f.calls[0], ["signIn", { email: "shop@example.test", password: "server-secret" }]);
  assert.ok(!JSON.stringify(res.body).includes("server-secret"));
});

test("incorrect passcodes and non-owner shared identities fail closed", async () => {
  const hash = createShopPasscodeHash("a-long-shop-passcode", Buffer.alloc(16, 9));
  const env = { POS_SHARED_ACCESS_ENABLED: "true", POS_SHOP_PASSCODE_HASH: hash, POS_SHARED_AUTH_EMAIL: "shop@example.test", POS_SHARED_AUTH_PASSWORD: "server-secret", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" };
  let res = response(); await createShopSessionHandler({ createClientFn: fixture().createClient, env })(request("wrong-passcode", "127.0.0.92"), res); assert.equal(res.statusCode, 401);
  res = response(); await createShopSessionHandler({ createClientFn: fixture({ role: "staff" }).createClient, env })(request("a-long-shop-passcode", "127.0.0.93"), res); assert.equal(res.statusCode, 503);
});

test("shared access has no service-role or browser credential path", () => {
  const server = fs.readFileSync(new URL("../lib/server/shopSession.js", import.meta.url), "utf8");
  const browser = fs.readFileSync(new URL("../lib/shopAccessClient.js", import.meta.url), "utf8");
  assert.doesNotMatch(server, /SERVICE_ROLE|service_role/);
  assert.doesNotMatch(browser, /POS_SHARED_AUTH_(EMAIL|PASSWORD)|POS_SHOP_PASSCODE_HASH/);
});

test("shared-session rate limiting prefers Vercel forwarded address", () => {
  const server = fs.readFileSync(new URL("../lib/server/shopSession.js", import.meta.url), "utf8");
  const next = fs.readFileSync(new URL("../next.config.js", import.meta.url), "utf8");
  assert.match(server, /x-vercel-forwarded-for/);
  assert.match(next, /X-Frame-Options|Referrer-Policy/);
});
