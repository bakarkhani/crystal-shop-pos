import { createClient } from "@supabase/supabase-js";

function isAllowedUrl(value) {
  try {
    const host = new URL(value).hostname;
    return ["localhost", "127.0.0.1", "::1"].includes(host) || process.env.ALLOW_REMOTE_SUPABASE === "true";
  } catch {
    return false;
  }
}

// This client is for narrowly scoped Auth administration only. It must never
// be imported by browser code or used to execute POS business transactions.
export function createAuthAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !isAllowedUrl(url)) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function createRecoverySender() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !isAllowedUrl(url)) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return (email, redirectTo) => client.auth.resetPasswordForEmail(email, { redirectTo });
}
