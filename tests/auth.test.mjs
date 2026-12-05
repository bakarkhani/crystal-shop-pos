import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createAuthController, PROFILE_KEY, OFFLINE_PROFILE_MAX_AGE_MS, isOwner, isStaff } from "../lib/auth.js";

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

function fakeClient({ session = null, signInError = null } = {}) {
  const c = {
    session: session ? { access_token: "synthetic.token.signature", ...session } : null,
    signedOut: false,
    auth: {
      getSession: async () => ({ data: { session: c.session } }),
      signInWithPassword: async () => {
        if (signInError) return { error: { message: signInError } };
        c.session = { access_token: "synthetic.token.signature", user: { id: "u1", email: "owner@example.test" } };
        return { error: null };
      },
      signOut: async () => {
        c.signedOut = true;
        c.session = null;
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  };
  return c;
}

const profileOf = (p) => async () => ({ ok: true, user: { id: "u1", email: "owner@example.test" }, profile: p });

test("not configured: unavailable, sign-in refused (no local or default password)", async () => {
  const a = createAuthController({ enabled: false, client: null, getProfile: async () => ({}), storage: memStorage() });
  assert.equal(a.getState().status, "unavailable");
  assert.equal((await a.signIn("admin", "crystal123")).ok, false);
  const src = fs.readFileSync(new URL("../lib/auth.js", import.meta.url), "utf8");
  assert.ok(!/1da7b97c|crystal123|ADMIN_PASS_HASH|sha256/i.test(src), "no hardcoded or hashed password in auth");
});

test("no session → signed_out", async () => {
  const a = createAuthController({ enabled: true, client: fakeClient(), getProfile: profileOf(null), storage: memStorage() });
  assert.equal((await a.refresh()).status, "signed_out");
});

test("active owner and staff are signed in with their role", async () => {
  for (const role of ["owner", "staff"]) {
    const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "u1" } } }), getProfile: profileOf({ role, active: true, display_name: "N" }), storage: memStorage() });
    const s = await a.refresh();
    assert.equal(s.status, "signed_in");
    assert.equal(s.profile.role, role);
  }
});

test("fail closed: no staff row, deactivated, unknown role, or missing staff table", async () => {
  const cases = [
    profileOf(null),
    profileOf({ role: "staff", active: false }),
    profileOf({ role: "admin", active: true }),
    async () => ({ ok: false, reason: "Not set up on the server yet (security migration not applied)" }),
    async () => ({ ok: false, reason: "Permission denied (this account is not allowed to do that)" }),
  ];
  for (const getProfile of cases) {
    const storage = memStorage();
    const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "u1" } } }), getProfile, storage });
    const s = await a.refresh();
    assert.equal(s.status, "unauthorized");
    assert.equal(storage.getItem(PROFILE_KEY), null, "no cached role kept");
  }
});

test("offline: cached roles never grant access", async () => {
  const storage = memStorage();
  let t = 1_000_000;
  let online = true;
  let getProfile = profileOf({ role: "staff", active: true, display_name: "S" });
  const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "u1" } } }), getProfile: (...x) => getProfile(...x), storage, isOnline: () => online, now: () => t });
  await a.refresh();
  online = false;
  getProfile = async () => ({ ok: false, reason: "Network error" });
  t += 1000;
  let s = await a.refresh();
  assert.equal(s.status, "error");
  assert.equal(s.offline, false);
  t += OFFLINE_PROFILE_MAX_AGE_MS + 1;
  s = await a.refresh();
  assert.equal(s.status, "error");
});

test("sign-in errors are generic; sign-out clears the cached role", async () => {
  const bad = createAuthController({ enabled: true, client: fakeClient({ signInError: "Invalid login credentials" }), getProfile: profileOf(null), storage: memStorage() });
  assert.deepEqual(await bad.signIn("x@example.test", "wrong"), { ok: false, reason: "Incorrect email or password." });
  const storage = memStorage();
  const client = fakeClient();
  const a = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage });
  assert.equal((await a.signIn("owner@example.test", "pw")).ok, true);
  assert.ok(storage.getItem(PROFILE_KEY));
  await a.signOut();
  assert.equal(client.signedOut, true);
  assert.equal(storage.getItem(PROFILE_KEY), null);
  assert.equal(a.getState().status, "signed_out");
});

test("a new sign-in clears stale verified role state before authentication completes", async () => {
  let release;
  const client = fakeClient({ session: { user: { id: "u1" } } });
  const a = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage: memStorage() });
  await a.refresh();
  assert.equal(a.getState().status, "signed_in");
  client.auth.signInWithPassword = async () => {
    await new Promise((resolve) => { release = resolve; });
    return { error: null };
  };
  const signingIn = a.signIn("staff@example.test", "synthetic-password");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(a.getState().status, "loading");
  assert.equal(a.getState().profile, null);
  release();
  assert.equal((await signingIn).ok, true);
});


test("logout wins over an in-flight profile response", async () => {
  let release;
  const profile = new Promise((resolve) => { release = resolve; });
  const client = fakeClient({ session: { user: { id: "u1" } } });
  const a = createAuthController({ enabled: true, client, getProfile: () => profile, storage: memStorage() });
  const checking = a.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  await a.signOut();
  release({ ok: true, user: { id: "u1" }, profile: { role: "owner", active: true } });
  await checking;
  assert.equal(a.getState().status, "signed_out");
});

test("thrown profile network errors fail closed", async () => {
  const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "u1" } } }), getProfile: async () => { throw new Error("network"); }, storage: memStorage() });
  assert.equal((await a.refresh()).status, "error");
});

test("shared-shop mode permits only a recently server-verified session to reopen offline", async () => {
  let time = 1000;
  const storage = memStorage();
  const client = fakeClient({ session: { user: { id: "u1", email: "shop@example.test" } } });
  const online = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage, now: () => time, allowOfflineAccess: true });
  assert.equal((await online.refresh()).status, "signed_in");
  const offline = createAuthController({ enabled: true, client, getProfile: async () => ({ ok: false, reason: "Network error" }), storage, isOnline: () => false, now: () => time + 100, allowOfflineAccess: true });
  const state = await offline.refresh();
  assert.equal(state.status, "signed_in"); assert.equal(state.offline, true);
  const strict = createAuthController({ enabled: true, client, getProfile: async () => ({ ok: false, reason: "Network error" }), storage, isOnline: () => false, now: () => time + 100 });
  assert.equal((await strict.refresh()).status, "error");
  time += OFFLINE_PROFILE_MAX_AGE_MS + 1;
  assert.equal((await offline.refresh()).status, "error", "expired local authorization cannot unlock offline");
});


test("browser user/role cache is never proof of the verified identity", async () => {
  const storage = memStorage();
  storage.setItem(PROFILE_KEY, JSON.stringify({ userId: "forged", role: "owner", active: true }));
  const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "forged", role: "owner" } } }), getProfile: profileOf({ role: "staff", active: true }), storage });
  const state = await a.refresh();
  assert.equal(state.user.id, "u1");
  assert.equal(isStaff(state), true);
  assert.equal(isOwner(state), false);
  for (const bad of [null, {}, { status: "signed_in", profile: { role: "owner", active: true } }, { ...state, profile: { ...state.profile, active: false } }, { ...state, profile: { ...state.profile, userId: "different" } }]) {
    assert.equal(isStaff(bad), false);
    assert.equal(isOwner(bad), false);
  }
});

test("missing token or verified server identity fails closed despite local user/role data", async () => {
  for (const session of [{ user: { id: "u1" }, access_token: "" }, { user: { id: "u1" }, access_token: null }]) {
    let calls = 0;
    const a = createAuthController({ enabled: true, client: fakeClient({ session }), getProfile: async () => { calls++; return {}; }, storage: memStorage() });
    assert.equal((await a.refresh()).status, "signed_out");
    assert.equal(calls, 0);
  }
  const a = createAuthController({ enabled: true, client: fakeClient({ session: { user: { id: "u1" } } }), getProfile: async () => ({ ok: true, profile: { role: "owner", active: true } }), storage: memStorage() });
  assert.equal((await a.refresh()).status, "unauthorized");
});

test("logout locks out subsequent refreshes even when SDK logout cannot clear its session", async () => {
  const storage = memStorage();
  const records = { crystal_items: "original products", crystal_sales: "unsynced sale snapshots", crystal_pending_ops: "recovery", crystal_demo_workspace_v1: "demo", crystal_settings: "settings" };
  for (const [key, value] of Object.entries(records)) storage.setItem(key, value);
  const client = fakeClient({ session: { user: { id: "u1" } } });
  client.auth.signOut = async () => { throw new Error("offline"); };
  const a = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage });
  await a.refresh();
  await a.signOut();
  assert.equal((await a.refresh()).status, "signed_out");
  for (const [key, value] of Object.entries(records)) assert.equal(storage.getItem(key), value);
});


test("logout wins over an in-flight sign-in and keeps transport blocked", async () => {
  let release;
  const login = new Promise((resolve) => { release = resolve; });
  const client = fakeClient();
  client.auth.signInWithPassword = async () => { await login; client.session = { access_token: "synthetic.token.signature", user: { id: "u1" } }; return { error: null }; };
  let blocked = false;
  const a = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage: memStorage(), setSessionBlocked: (value) => { blocked = value; } });
  const signingIn = a.signIn("owner@example.test", "synthetic-password");
  await a.signOut();
  release();
  assert.equal((await signingIn).ok, false);
  assert.equal(a.getState().status, "signed_out");
  assert.equal(blocked, true);
  assert.equal(client.session, null);
});


test("an ordinary auth-event refresh during sign-in does not cancel a valid login", async () => {
  const client = fakeClient();
  const a = createAuthController({ enabled: true, client, getProfile: profileOf({ role: "owner", active: true }), storage: memStorage() });
  client.auth.signInWithPassword = async () => {
    client.session = { access_token: "synthetic.token.signature", user: { id: "u1" } };
    await a.refresh();
    return { error: null };
  };
  assert.equal((await a.signIn("owner@example.test", "synthetic-password")).ok, true);
  assert.equal(a.getState().status, "signed_in");
});

test("password recovery validates input and uses Supabase Auth", async () => {
  const calls = [];
  const client = fakeClient();
  client.auth.resetPasswordForEmail = async (...args) => { calls.push(["reset", ...args]); return { error: null }; };
  client.auth.updateUser = async (...args) => { calls.push(["update", ...args]); return { error: null }; };
  const a = createAuthController({ enabled: true, client, getProfile: profileOf(null), storage: memStorage() });
  assert.equal((await a.requestPasswordReset("")).ok, false);
  assert.equal((await a.requestPasswordReset("owner@example.test")).ok, true);
  assert.equal((await a.updatePassword("short")).ok, false);
  assert.equal((await a.updatePassword("new-safe-password")).ok, true);
  assert.deepEqual(calls.map((call) => call[0]), ["reset", "update"]);
});
