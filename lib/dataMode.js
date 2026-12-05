// Mode is fixed for the lifetime of this document. Switching requires reload,
// so an old async callback cannot start writing to a different dataset.
export const DEMO_KEY = "crystal_demo_workspace_v1";
export const MODE_KEY = "crystal_demo_mode_v1";
export const DEMO_CHECKOUT_KEY = "crystal_demo_checkout_v1";
let demo = false;
try { demo = typeof window !== "undefined" && window.sessionStorage?.getItem(MODE_KEY) === "demo"; } catch { /* default business mode */ }
export const isDemoMode = () => demo;
// The final application is intentionally local-only. Tests and server-side
// rendering remain in business mode unless a browser explicitly opts in.
export const isLocalOnlyMode = () => typeof window !== "undefined" && window.indexedDB && process.env.NEXT_PUBLIC_POS_LOCAL_ONLY !== "false";
export const isLocalTransactionMode = () => isDemoMode() || isLocalOnlyMode();
export const checkoutStorageKey = () => demo ? DEMO_CHECKOUT_KEY : "crystal_checkout";

// The caller reloads immediately on success. Never mutate this document's mode.
export function selectDataMode(mode, storage) {
  if (!["demo", "business"].includes(mode)) return { ok: false, error: "Invalid data mode." };
  try {
    storage.setItem(MODE_KEY, mode);
    if (storage.getItem(MODE_KEY) !== mode) throw new Error();
    return { ok: true };
  } catch { return { ok: false, error: "Cannot switch data mode: tab storage is unavailable." }; }
}
