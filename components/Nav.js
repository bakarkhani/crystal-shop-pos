import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { isLoggedIn, logout } from "../lib/auth";
import { supabaseEnabled } from "../lib/supabase";
import { onSyncStatus, pendingSalesCount, syncNow } from "../lib/sync";

export default function Nav({ title }) {
  const router = useRouter();
  const loggedIn = typeof window !== "undefined" && isLoggedIn();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [syncState, setSyncState] = useState("idle");

  useEffect(() => {
    setOnline(navigator.onLine);
    setPending(pendingSalesCount());

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const unsubscribe = onSyncStatus((status) => {
      setSyncState(status.state);
      setPending(pendingSalesCount());
    });

    const interval = setInterval(() => setPending(pendingSalesCount()), 15000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  function handleLogout() {
    logout();
    router.push("/login");
  }

  return (
    <>
      <header className="app-header">
        <h1>{title || "Crystal Shop"}</h1>
        <nav>
          <Link href="/">Search</Link>
          {loggedIn ? (
            <>
              <Link href="/pos">POS</Link>
              <Link href="/manage">Manage</Link>
              <button onClick={handleLogout}>Logout</button>
            </>
          ) : (
            <Link href="/login">Staff Login</Link>
          )}
        </nav>
      </header>
      {supabaseEnabled && (
        <div className={`sync-bar ${online ? "" : "sync-bar-offline"}`}>
          <span className={`dot ${online ? "dot-online" : "dot-offline"}`} />
          {online ? (
            pending > 0 ? (
              <span>
                {syncState === "syncing"
                  ? `Syncing ${pending} sale${pending > 1 ? "s" : ""}…`
                  : `${pending} sale${pending > 1 ? "s" : ""} waiting to sync`}
              </span>
            ) : (
              <span>Online · all synced</span>
            )
          ) : (
            <span>Offline — sales are saving on this device{pending > 0 ? ` (${pending} waiting)` : ""}</span>
          )}
          {online && pending > 0 && syncState !== "syncing" && (
            <button className="sync-now-btn" onClick={() => syncNow()}>
              Sync now
            </button>
          )}
        </div>
      )}
    </>
  );
}
