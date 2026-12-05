import { auth } from "./auth";
import { supabase } from "./supabase";

export const sharedShopAccessEnabled = process.env.NEXT_PUBLIC_POS_ACCESS_MODE === "shared";

export async function unlockShop(passcode, fetchFn = globalThis.fetch) {
  if (!sharedShopAccessEnabled || !supabase) return { ok: false, reason: "Shared shop access is not configured." };
  try {
    const response = await fetchFn("/api/shop-session", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.ok !== true || !body.session?.access_token || !body.session?.refresh_token) return { ok: false, reason: body.reason || "The shop could not be unlocked." };
    const set = await supabase.auth.setSession(body.session);
    if (set.error) return { ok: false, reason: "The shop session could not be started." };
    const state = await auth.refresh();
    return state.status === "signed_in" ? { ok: true } : { ok: false, reason: state.message || "The shop could not be unlocked." };
  } catch { return { ok: false, reason: "Connect to the internet to unlock this device." }; }
}
