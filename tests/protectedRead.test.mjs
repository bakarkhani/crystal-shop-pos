import { test } from "node:test";
import assert from "node:assert/strict";
import { createProtectedReader } from "../lib/protectedRead.js";

test("browser wrapper sends only bearer transport to fixed same-origin paths", async () => {
  let sent;
  const read = createProtectedReader({ enabled: true, client: { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic.token.signature", user: { id: "forged", role: "owner" } } } }) } }, fetchFn: async (...args) => { sent = args; return { ok: true, json: async () => ({ ok: true, profile: { role: "staff" } }) }; } });
  assert.equal((await read("/api/auth/profile")).profile.role, "staff");
  assert.equal(sent[0], "/api/auth/profile");
  assert.equal(sent[1].headers.Authorization, "Bearer synthetic.token.signature");
  assert.equal(sent[1].credentials, "omit");
  assert.equal(sent[1].cache, "no-store");
  assert.equal(sent[1].redirect, "error");
  assert.ok(!JSON.stringify(sent).includes("forged"));
  assert.equal((await read("https://invalid.test")).ok, false);
  assert.equal((await read("/api/catalog/checkout")).ok, true);
});

test("missing sessions and demo reads never issue a protected business fetch", async () => {
  for (const session of [null, { user: { id: "u", role: "owner" } }, { access_token: "" }]) {
    const read = createProtectedReader({ enabled: true, client: { auth: { getSession: async () => ({ data: { session } }) } }, fetchFn: () => { throw new Error("must not fetch"); } });
    assert.equal((await read("/api/catalog")).status, 401);
  }
  const demoRead = createProtectedReader({ enabled: true, isDemo: () => true, fetchFn: () => { throw new Error("must not fetch"); } });
  assert.equal((await demoRead("/api/catalog")).ok, false);
  assert.equal((await demoRead("/api/staff")).ok, false);
});

test("server rejection/network failures are sanitized rather than exposing provider errors", async () => {
  for (const status of [401, 403, 503]) {
    const read = createProtectedReader({ enabled: true, client: { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic.token.signature" } } }) } }, fetchFn: async () => ({ ok: false, status, json: () => { throw new Error("must not read provider detail"); } }) });
    assert.equal((await read("/api/catalog")).status, status);
  }
});


test("logout blocks future client reads and discards already-pending responses", async () => {
  let release;
  let calls = 0;
  const response = new Promise((resolve) => { release = resolve; });
  const read = createProtectedReader({ enabled: true, client: { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic.token.signature" } } }) } }, fetchFn: async () => { calls++; return response; } });
  const pending = read("/api/catalog");
  await new Promise((resolve) => setImmediate(resolve));
  read.setSessionBlocked(true);
  release({ ok: true, json: async () => ({ ok: true, items: [{ id: "private" }] }) });
  assert.equal((await pending).status, 401);
  assert.equal((await read("/api/catalog")).status, 401);
  assert.equal(calls, 1);
});
