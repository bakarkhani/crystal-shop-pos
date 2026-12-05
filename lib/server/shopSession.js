import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function allowedUrl(value, allowRemote) {
  try {
    const host = new URL(value).hostname;
    return allowRemote || ["localhost", "127.0.0.1", "::1"].includes(host);
  } catch { return false; }
}

export function verifyShopPasscode(passcode, encoded) {
  if (typeof passcode !== "string" || passcode.length < 10 || passcode.length > 256 || typeof encoded !== "string") return false;
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{64})$/i.exec(encoded);
  if (!match) return false;
  try {
    const actual = crypto.scryptSync(passcode, Buffer.from(match[1], "hex"), 32);
    return crypto.timingSafeEqual(actual, Buffer.from(match[2], "hex"));
  } catch { return false; }
}

export function createShopPasscodeHash(passcode, salt = crypto.randomBytes(16)) {
  if (typeof passcode !== "string" || passcode.length < 10 || passcode.length > 256) throw new Error("Use a shop passcode with at least 10 characters.");
  const digest = crypto.scryptSync(passcode, salt, 32);
  return `scrypt$${salt.toString("hex")}$${digest.toString("hex")}`;
}

function clientAddress(req) {
  const vercelAddress = String(req.headers?.["x-vercel-forwarded-for"] || "").split(",")[0].trim();
  if (vercelAddress) return vercelAddress;
  const forwarded = String(req.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  if (forwarded && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwarded)) return forwarded;
  return req.socket?.remoteAddress || "unknown";
}

export function createShopSessionHandler({ env = process.env, createClientFn = createClient, now = () => Date.now() } = {}) {
  return async function shopSessionHandler(req, res) {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false, reason: "This endpoint unlocks the shop only." }); }
    if (env.POS_SHARED_ACCESS_ENABLED !== "true") return res.status(503).json({ ok: false, reason: "Shared shop access is not configured." });
    const url = env.NEXT_PUBLIC_SUPABASE_URL;
    const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key || !allowedUrl(url, env.ALLOW_REMOTE_SUPABASE === "true")) return res.status(503).json({ ok: false, reason: "Shared shop access is unavailable." });
    const address = clientAddress(req);
    const current = attempts.get(address);
    const time = now();
    const bucket = !current || time - current.startedAt >= WINDOW_MS ? { startedAt: time, count: 0 } : current;
    if (bucket.count >= MAX_ATTEMPTS) return res.status(429).json({ ok: false, reason: "Too many unlock attempts. Try again later." });
    const passcode = req.body?.passcode;
    if (!verifyShopPasscode(passcode, env.POS_SHOP_PASSCODE_HASH)) {
      bucket.count += 1; attempts.set(address, bucket);
      return res.status(401).json({ ok: false, reason: "The shop passcode is incorrect." });
    }
    try {
      const client = createClientFn(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const signed = await client.auth.signInWithPassword({ email: env.POS_SHARED_AUTH_EMAIL, password: env.POS_SHARED_AUTH_PASSWORD });
      const session = signed.data?.session;
      if (signed.error || !session?.access_token || !session?.refresh_token) return res.status(503).json({ ok: false, reason: "Shared shop access is unavailable." });
      const profile = await client.from("staff").select("role, active").eq("user_id", session.user?.id).maybeSingle();
      if (profile.error || profile.data?.active !== true || profile.data?.role !== "owner") {
        try { await client.auth.signOut({ scope: "local" }); } catch { /* fail closed */ }
        return res.status(503).json({ ok: false, reason: "Shared shop access is unavailable." });
      }
      attempts.delete(address);
      return res.status(200).json({ ok: true, session: { access_token: session.access_token, refresh_token: session.refresh_token, expires_at: session.expires_at } });
    } catch { return res.status(503).json({ ok: false, reason: "Shared shop access is unavailable." }); }
  };
}
