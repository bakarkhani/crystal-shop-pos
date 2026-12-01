import { isDemoMode } from "../lib/dataMode";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { auth, isOwner, isStaff } from "../lib/auth";
import { useAuth } from "../lib/useAuth";
import { supabaseEnabled } from "../lib/supabase";
import { syncEngine } from "../lib/sync";

export default function Nav({ title }) {
  const router = useRouter();
  const state = useAuth();
  const staff = isStaff(state);
  const owner = isOwner(state);
  const [demo, setDemo] = useState(false);
  const [online, setOnline] = useState(true);
  const [sync, setSync] = useState({ state: "idle", reason: "", pending: 0 });

  useEffect(() => {
    setDemo(isDemoMode());
    setOnline(navigator.onLine);
    setSync(syncEngine.getStatus());
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const unsubscribe = syncEngine.subscribe(setSync);
    const interval = setInterval(() => setSync(syncEngine.getStatus()), 15000);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  async function handleLogout() {
    syncEngine.stop();
    await auth.signOut();
    router.push("/login");
  }

  const pending = sync.pending || 0;

  return (
    <>
      <header className="app-header">
        <h1>{title || "Crystal Shop"}</h1>
        <nav>
          <Link href="/">Search</Link>
          {staff ? (
            <>
              <Link href="/pos">POS</Link>
              {owner && <Link href="/sales">Sales</Link>}
              {owner && <Link href="/manage">Manage</Link>}
              {owner && <Link href="/inventory">Inventory</Link>}
              {owner && <Link href="/financials">Financials</Link>}
              {owner && <Link href="/register">Register</Link>}
              {owner && <Link href="/expenses">Expenses</Link>}
              {owner && <Link href="/purchases">Purchases</Link>}
              {owner && <Link href="/staff">Staff</Link>}
              <button type="button" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : state.status === "loading" ? null : (
            <><Link href="/login">Staff Login</Link><Link href="/manage">Demo settings</Link></>
          )}
        </nav>
      </header>
      {demo && <div className="sync-bar sync-bar-offline" role="status"><strong>Demo Mode</strong> ? Sample data only. No real sales or stock changes. <Link href="/manage">Demo settings</Link></div>}
      {supabaseEnabled && staff && !demo && (
        <div className={`sync-bar ${online && sync.state !== "failed" ? "" : "sync-bar-offline"}`}>
          <span className={`dot ${online && sync.state !== "failed" ? "dot-online" : "dot-offline"}`} />
          <span>Cloud uploads disabled. {pending} local sale(s) not uploaded.</span>

        </div>
      )}
    </>
  );
}
