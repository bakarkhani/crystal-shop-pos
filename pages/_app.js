import { useEffect } from "react";
import "../styles/globals.css";
import { auth } from "../lib/auth";
import { syncEngine } from "../lib/sync";

export default function App({ Component, pageProps }) {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e) => {
        console.warn("Service worker registration failed", e);
      });
    }
    auth.start();
    const recheck = () => {
      if (auth.getState().status === "signed_in") auth.refresh();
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
      syncEngine.stop();
    };
  }, []);

  return <Component {...pageProps} />;
}
