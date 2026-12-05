import { useEffect, useState } from "react";
import "../styles/globals.css";
import { auth } from "../lib/auth";
import { getOperationSync } from "../lib/offlineSync";
import { hydrateLocalDatabase } from "../lib/localDatabase";
import { isLocalOnlyMode } from "../lib/dataMode";

export default function App({ Component, pageProps }) {
  const localOnly = isLocalOnlyMode();
  // Keep server and browser's first render identical. The browser decides
  // local-only mode only after mount, then releases the application shell.
  const [localReady, setLocalReady] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e) => {
        console.warn("Service worker registration failed", e);
      });
    }
    const operationSync = localOnly ? null : getOperationSync();
    const start = localOnly ? hydrateLocalDatabase() : auth.start();
    Promise.resolve(start).finally(() => {
      setLocalReady(true);
      operationSync?.start(window);
      if (navigator.onLine) operationSync?.syncNow();
    });
    const recheck = () => {
      if (!localOnly && auth.getState().status === "signed_in") auth.refresh();
    };
    const visible = () => { if (document.visibilityState === "visible") recheck(); };
    window.addEventListener("focus", recheck);
    window.addEventListener("online", recheck);
    document.addEventListener("visibilitychange", visible);
    const timer = window.setInterval(recheck, 60 * 1000);
    return () => {
      window.removeEventListener("focus", recheck);
      window.removeEventListener("online", recheck);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(timer);
      operationSync?.stop();
    };
  }, []);

  if (!localReady) return <div className="container"><p className="hint">Preparing local database…</p></div>;
  return <Component {...pageProps} />;
}
