import { useEffect, useState } from "react";
import Link from "next/link";
import { isDemoMode, selectDataMode, DEMO_CHECKOUT_KEY } from "../lib/dataMode";
import { loadDemoData, resetDemoData } from "../lib/store";

// These controls only access the explicit demo namespace. Business management
// and POS keep their existing authentication guards, including in Demo Mode.
export default function DemoControls() {
  const [demo, setDemo] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => setDemo(isDemoMode()), []);
  function switchTo(mode) {
    try {
      const result = selectDataMode(mode, window.sessionStorage);
      if (!result.ok) return setStatus(result.error);
      window.location.assign("/manage");
    } catch { setStatus("Cannot switch mode. Tab storage is unavailable."); }
  }
  function load() {
    if (!window.confirm("Load the existing sample catalog into separate demo storage and switch this tab to Demo Mode? Business products, sales and recovery records will stay untouched. Demo transactions never upload. Unsaved carts stay in their original mode.")) return;
    const result = loadDemoData();
    if (!result.ok) return setStatus(result.error);
    switchTo("demo");
  }
  function reset() {
    if (!window.confirm("Clear only demo products and demonstration sales? Business records, settings and recovery data will stay untouched.")) return;
    const result = resetDemoData({ confirmed: true });
    if (!result.ok) return setStatus(result.error);
    try { window.sessionStorage.removeItem(DEMO_CHECKOUT_KEY); }
    catch { return setStatus("Demo products and sales cleared, but the demo cart could not be cleared. Business records were not changed."); }
    window.location.assign("/manage");
  }
  return <div className="container" style={{ paddingBottom: 0 }}>
    <div className="card">
      <div className="section-title" style={{ marginTop: 0 }}>Demonstration data</div>
      <p className="hint"><strong>{demo ? "Demo Mode" : "Business Mode"}</strong> ? Selection applies to this tab only.</p>
      <p className="hint">Load sample products into separate demo storage. No business products or stock are replaced. Demo POS and management still require staff sign-in.</p>
      <div className="toolbar">
        <button type="button" className="btn secondary" onClick={load}>Load Demo Data</button>
        {demo && <button type="button" className="btn secondary" onClick={() => switchTo("business")}>Return to Business Mode</button>}
        <button type="button" className="btn secondary" onClick={reset}>Clear Demo Data</button>
        <Link className="btn secondary" href="/">View price list</Link>
      </div>
      {status && <p className="error-text" role="status">{status}</p>}
    </div>
  </div>;
}
