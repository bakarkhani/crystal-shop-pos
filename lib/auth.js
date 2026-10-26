// Simple, honest auth: one hardcoded username + a SHA-256 hashed password,
// both read from env vars so the plaintext password is never committed to
// the repo. Good enough to keep a casual customer out of /manage and /pos.
// It is NOT meant to resist a determined attacker with device access.

const SESSION_KEY = "crystal_session";
const SESSION_HOURS = 12;

const DEFAULT_USER = "admin";
// SHA-256 of "crystal123" — CHANGE THIS. Run `npm run hash-password` to
// generate a new hash for your own password, then set it as
// NEXT_PUBLIC_ADMIN_PASS_HASH in your .env / Vercel env vars.
const DEFAULT_HASH =
  "1da7b97cf8c3abb5ba0fc309b2c5e2f23c6bd39a96835da4ed3a22b0352f61a6"; // sha256("crystal123") — CHANGE before real use

export function getConfiguredUser() {
  return process.env.NEXT_PUBLIC_ADMIN_USER || DEFAULT_USER;
}

export function getConfiguredHash() {
  return process.env.NEXT_PUBLIC_ADMIN_PASS_HASH || DEFAULT_HASH;
}

export async function sha256(text) {
  const enc = new TextEncoder().encode(text);
  const buf = await window.crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function login(username, password) {
  const okUser = username === getConfiguredUser();
  const hash = await sha256(password);
  const okPass = hash === getConfiguredHash();
  if (okUser && okPass) {
    const session = {
      user: username,
      expiresAt: Date.now() + SESSION_HOURS * 60 * 60 * 1000,
    };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  }
  return false;
}

export function logout() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

export function isLoggedIn() {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw);
    if (!session.expiresAt || Date.now() > session.expiresAt) {
      window.localStorage.removeItem(SESSION_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
