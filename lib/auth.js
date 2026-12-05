// Supabase Auth is the only login system. Local sessions supply a token for
// transport; the same-origin API verifies it with getUser and fresh membership.
// UI guards do not secure browser storage or replace unverified database RLS.
import { supabase, supabaseEnabled, fetchStaffProfile, setClientSessionBlocked } from "./supabase";

export const PROFILE_KEY = "crystal_staff_profile";
// Legacy cache lifetime constant retained for compatibility; cached roles never grant access.
export const OFFLINE_PROFILE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const INITIAL = { status: "loading", user: null, profile: null, offline: false, message: "" };

export function createAuthController({
  enabled,
  client,
  getProfile,
  storage,
  isOnline = () => true,
  now = () => Date.now(),
  setSessionBlocked = () => {},
  allowOfflineAccess = false,
}) {
  let state = enabled ? INITIAL : { ...INITIAL, status: "unavailable", message: "Staff sign-in is not configured on this installation (Supabase is not set up)." };
  const listeners = new Set();
  let started = false;
  let generation = 0;
  let locallySignedOut = false;
  let signInVersion = 0;

  function set(next) {
    state = { ...INITIAL, ...next };
    listeners.forEach((cb) => {
      try {
        cb(state);
      } catch (e) {
        console.error("auth listener error", e);
      }
    });
  }

  function writeCache(v) {
    try {
      if (!storage) return;
      if (v) storage.setItem(PROFILE_KEY, JSON.stringify(v));
      else storage.removeItem(PROFILE_KEY);
    } catch {
      /* storage blocked: the role is simply re-checked next time */
    }
  }

  function readCache(userId) {
    try {
      const value = storage && JSON.parse(storage.getItem(PROFILE_KEY) || "null");
      if (!value || value.userId !== userId || value.active !== true || !["owner", "staff"].includes(value.role)
          || !Number.isFinite(value.verifiedAt) || now() - value.verifiedAt > OFFLINE_PROFILE_MAX_AGE_MS) return null;
      return value;
    } catch { return null; }
  }

  async function refresh() {
    if (!enabled || locallySignedOut) return state;
    const request = ++generation;
    let session = null;
    try {
      const { data } = await client.auth.getSession();
      session = data && data.session;
    } catch {
      session = null;
    }
    if (request !== generation) return state;
    if (!session || typeof session.access_token !== "string" || !session.access_token) {
      writeCache(null);
      set({ status: "signed_out" });
      return state;
    }
    // Local user IDs and cached roles never select the server identity.
    let res;
    try { res = await getProfile() || { ok: false, reason: "Invalid server response" }; }
    catch { res = { ok: false, reason: "Network error" }; }
    if (request !== generation) return state;
    const user = res.user && typeof res.user.id === "string" && res.user.id ? { id: res.user.id, email: typeof res.user.email === "string" ? res.user.email : "" } : null;
    if (!res.ok) {
      const offline = !isOnline() || res.reason === "Network error";
      if (offline) {
        const cached = allowOfflineAccess && session.user?.id ? readCache(session.user.id) : null;
        // Local offline access never authorizes a server request. Signed tokens
        // and current database membership are still checked after reconnect.
        if (cached) {
          set({ status: "signed_in", user: { id: session.user.id, email: session.user.email || "" }, profile: cached, offline: true, message: "Offline workspace. Changes remain pending until synchronized." });
          return state;
        }
        set({ status: "error", user, message: "Can't verify your account while offline. Connect to the internet and try again." });
      } else {
        writeCache(null);
        set({ status: "unauthorized", user, message: `Your staff access could not be verified: ${res.reason}.` });
      }
      return state;
    }
    if (!user || !res.profile || res.profile.active !== true || !["owner", "staff"].includes(res.profile.role)) {
      writeCache(null);
      set({
        status: "unauthorized",
        user,
        message: res.profile ? "This account has been deactivated. Ask the owner." : "This account is not a shop staff account.",
      });
      return state;
    }
    const profile = { userId: user.id, role: res.profile.role, displayName: res.profile.display_name || user.email, active: true, verifiedAt: now() };
    writeCache(profile);
    set({ status: "signed_in", user, profile, offline: false });
    return state;
  }

  return {
    getState: () => state,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async start() {
      if (started || !enabled) return state;
      started = true;
      client.auth.onAuthStateChange(() => {
        // Don't call Supabase inside the callback itself (supabase-js recommendation).
        setTimeout(() => refresh(), 0);
      });
      return refresh();
    },
    refresh,
    async signIn(email, password) {
      if (!enabled) return { ok: false, reason: state.message };
      if (!email || !password) return { ok: false, reason: "Enter your email and password." };
      const attempt = ++signInVersion;
      // Never let a previous verified role remain renderable while a new
      // identity is being authenticated and freshly authorized.
      writeCache(null);
      set({ status: "loading", user: null, profile: null, offline: false, message: "" });
      try {
        const { error } = await client.auth.signInWithPassword({ email: String(email).trim(), password });
        if (error) {
          const msg = /invalid login|invalid credentials/i.test(error.message || "") ? "Incorrect email or password." : "Sign-in failed. Check your connection and try again.";
          set({ status: "signed_out", user: null, profile: null, offline: false, message: "" });
          return { ok: false, reason: msg };
        }
      } catch {
        set({ status: "signed_out", user: null, profile: null, offline: false, message: "" });
        return { ok: false, reason: "Sign-in failed. Check your connection and try again." };
      }
      if (attempt !== signInVersion) {
        if (locallySignedOut) { try { await client.auth.signOut({ scope: "local" }); } catch { /* keep transport blocked */ } }
        return { ok: false, reason: "Sign-in was cancelled. Try again." };
      }
      locallySignedOut = false;
      setSessionBlocked(false);
      await refresh();
      return state.status === "signed_in" ? { ok: true } : { ok: false, reason: state.message || "Sign-in failed." };
    },
    async signOut() {
      locallySignedOut = true;
      ++signInVersion;
      setSessionBlocked(true);
      ++generation;
      set({ status: "signed_out" });
      writeCache(null);
      if (enabled) {
        try {
          const result = await client.auth.signOut();
          if (result && result.error) await client.auth.signOut({ scope: "local" });
        } catch {
          try { await client.auth.signOut({ scope: "local" }); } catch { /* keep UI signed out */ }
        }
      }
      set(enabled ? { status: "signed_out" } : state);
    },
    async requestPasswordReset(email) {
      if (!enabled) return { ok: false, reason: state.message };
      const normalized = String(email || "").trim();
      if (!normalized) return { ok: false, reason: "Enter your email address." };
      try {
        const redirectTo = typeof window !== "undefined" ? `${window.location.origin}/login?recovery=1` : undefined;
        const { error } = await client.auth.resetPasswordForEmail(normalized, redirectTo ? { redirectTo } : undefined);
        return error ? { ok: false, reason: "Password recovery could not be started. Check the address and try again." } : { ok: true };
      } catch { return { ok: false, reason: "Password recovery service is unavailable." }; }
    },
    async updatePassword(password) {
      if (!enabled) return { ok: false, reason: state.message };
      if (typeof password !== "string" || password.length < 8) return { ok: false, reason: "Use at least 8 characters." };
      try {
        const { error } = await client.auth.updateUser({ password });
        return error ? { ok: false, reason: "The password could not be updated. Request a new recovery link." } : { ok: true };
      } catch { return { ok: false, reason: "Password recovery service is unavailable." }; }
    },
  };
}

let browserStorage = null;
try { if (typeof window !== "undefined") browserStorage = window.localStorage; } catch { /* fail closed */ }

export const auth = createAuthController({
  enabled: supabaseEnabled,
  client: supabase,
  getProfile: fetchStaffProfile,
  setSessionBlocked: setClientSessionBlocked,
  storage: browserStorage,
  isOnline: () => typeof navigator === "undefined" || navigator.onLine !== false,
  allowOfflineAccess: process.env.NEXT_PUBLIC_POS_ACCESS_MODE === "shared",
});

export function isOwner(state) {
  return isStaff(state) && state.profile.role === "owner";
}

export function isStaff(state) {
  return Boolean(state?.status === "signed_in" && state.user && typeof state.user.id === "string" && state.user.id && state.profile?.userId === state.user.id && state.profile.active === true && ["owner", "staff"].includes(state.profile.role));
}
