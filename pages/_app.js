import { useEffect } from "react";
import "../styles/globals.css";
import { initAutoSync } from "../lib/sync";

export default function App({ Component, pageProps }) {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e) => {
        console.warn("Service worker registration failed", e);
      });
    }
    initAutoSync();
  }, []);

  return <Component {...pageProps} />;
}
