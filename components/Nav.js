import { isDemoMode, isLocalOnlyMode } from "../lib/dataMode";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { auth, isOwner, isStaff } from "../lib/auth";
import { useAuth } from "../lib/useAuth";
import { supabaseEnabled } from "../lib/supabase";
import { getOperationSync, OFFLINE_SYNC_ENABLED } from "../lib/offlineSync";
import { sharedShopAccessEnabled } from "../lib/shopAccessClient";

export default function Nav({ title }) {
  const router = useRouter();
  const state = useAuth();
  const localOnly = isLocalOnlyMode();
  const staff = localOnly || isStaff(state);
  const owner = localOnly || isOwner(state);
  const [demo, setDemo] = useState(false);
  const [online, setOnline] = useState(true);
  const [sync, setSync] = useState({ state: "idle", reason: "", pending: 0 });

  useEffect(() => {
    const operationSync = localOnly ? null : getOperationSync();
    setDemo(isDemoMode());
    setOnline(navigator.onLine);
    if (operationSync) {
      setSync(operationSync.getStatus());
      operationSync.refresh();
    }
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const unsubscribe = operationSync?.subscribe(setSync) || (() => {});
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
    };
  }, [localOnly]);

  async function handleLogout() {
    if (localOnly) return;
    getOperationSync()?.stop();
    await auth.signOut();
    router.push("/login");
  }

  const pending = sync.pending || 0;

  return (
    <>
      <header className="app-header">
        <h1>{title || "Crystal Shop"}</h1>
        <nav>
          {staff ? (
            <>
              {owner && <Link href="/inventory">Inventory</Link>}
              <Link href="/pos">Sales</Link>
              {owner && <Link href="/finance">Finance</Link>}
              {owner && <Link href="/financials">Reports</Link>}
              {!localOnly && <button type="button" onClick={handleLogout}>
                {sharedShopAccessEnabled ? "Lock" : "Logout"}
              </button>}
            </>
          ) : state.status === "loading" ? null : (
            <><Link href="/login">{sharedShopAccessEnabled ? "Unlock Shop" : "Staff Login"}</Link>{!sharedShopAccessEnabled && <Link href="/manage">Demo settings</Link>}</>
          )}
        </nav>
      </header>
      {localOnly && <div className="sync-bar sync-bar-offline" role="status"><strong>Local device</strong> · Data is stored on this device and included in backups.</div>}
      {demo && !localOnly && <div className="sync-bar sync-bar-offline" role="status"><strong>Demo Mode</strong> · Sample data only. <Link href="/manage">Demo settings</Link></div>}
      {!localOnly && supabaseEnabled && staff && !demo && sharedShopAccessEnabled && (
        <div className={`sync-bar ${online && sync.state !== "failed" ? "" : "sync-bar-offline"}`}>
          <span className={`dot ${online && sync.state !== "failed" ? "dot-online" : "dot-offline"}`} />
          <span>{!online ? "Offline" : sync.state === "syncing" ? "Syncing" : sync.state === "failed" || sync.failed ? "Sync failed" : "Online"}. {pending} pending operation(s){sync.failed ? `; ${sync.failed} need attention` : ""}.</span>
          {OFFLINE_SYNC_ENABLED && pending > 0 && <button className="sync-now-btn" type="button" onClick={() => getOperationSync()?.syncNow()}>Retry Sync</button>}
        </div>
      )}
    </>
  );
}
