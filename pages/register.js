import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import RequireAuth from "../components/RequireAuth";
import { isDemoMode } from "../lib/dataMode";
import { closeRegister, expectedCash, getDemoRegisterState, openRegister } from "../lib/cashRegister";
import { formatRs } from "../lib/salesHistory";
import { callTrustedOperation } from "../lib/supabase";
import { REGISTER_SESSION_DETAIL_KEY, clearRegisterCloseAttempt, createRegisterCloseAttempt, loadRegisterCloseAttempt, parseRegisterCloseResult, saveRegisterCloseAttempt } from "../lib/registerClose";

const OPERATIONAL_CLOSE_ENABLED = process.env.NEXT_PUBLIC_POS_REGISTER_CLOSE_ENABLED === "true"
  && process.env.NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED === "true";

function RegisterPage() {
  const [state, setState] = useState({ sessions: [], movements: [], expenses: [] });
  const [opening, setOpening] = useState(""); const [reference, setReference] = useState("main-register"); const [counted, setCounted] = useState(""); const [reason, setReason] = useState(""); const [status, setStatus] = useState(""); const [busy, setBusy] = useState(false);
  const [closeAttempt, setCloseAttempt] = useState(null); const [reconciliation, setReconciliation] = useState(null);
  const closeBusyRef = useRef(false); const closeAttemptRef = useRef(null);
  function load() {
    if (isDemoMode()) { setState(getDemoRegisterState()); return; }
    try {
      const detail = JSON.parse(sessionStorage.getItem(REGISTER_SESSION_DETAIL_KEY) || "null");
      if (detail?.id && detail.status === "open") {
        setState({ sessions: [detail], movements: [], expenses: [] });
        const attempt = loadRegisterCloseAttempt(sessionStorage, detail.id);
        if (attempt) { closeAttemptRef.current = attempt; setCloseAttempt(attempt); setCounted(String(attempt.counted_cash)); setReason(attempt.reason || ""); }
      }
    } catch { /* missing recovery state never creates a financial record */ }
  }
  useEffect(load, []);
  const session = state.sessions.find((entry) => entry.status === "open") || null;
  async function open() {
    if (busy) return;
    if (isDemoMode()) { const result = openRegister({ operationId: `open-${Date.now()}`, openingCash: opening }); setStatus(result.ok ? "Register opened." : result.error); if (result.ok) { setOpening(""); load(); } return; }
    setBusy(true);
    const result = await callTrustedOperation("open-register", { operation_id: crypto.randomUUID(), register_reference: reference.trim(), opening_cash: opening });
    setBusy(false);
    if (!result.ok) { setStatus(`Register not opened: ${result.reason}`); return; }
    setState({ sessions: [{ id: result.result.session_id, registerReference: result.result.register_reference, openingCash: Number(result.result.opening_cash), openingAt: new Date().toISOString(), status: "open" }], movements: [], expenses: [] });
    try {
      sessionStorage.setItem("crystal_operational_register_session", result.result.session_id);
      sessionStorage.setItem(REGISTER_SESSION_DETAIL_KEY, JSON.stringify({ id: result.result.session_id, registerReference: result.result.register_reference, openingCash: Number(result.result.opening_cash), openingAt: new Date().toISOString(), status: "open" }));
    } catch { /* server still validates every supplied session */ }
    setOpening(""); setStatus("Register opened by the trusted transaction service. Refresh support awaits the authoritative register read model.");
  }
  async function closeOperational() {
    if (!session || closeBusyRef.current) return;
    if (!OPERATIONAL_CLOSE_ENABLED) { setStatus("Register closing is unavailable until isolated operational acceptance is enabled."); return; }
    closeBusyRef.current = true;
    let request = closeAttemptRef.current;
    if (!request) {
      try {
        request = createRegisterCloseAttempt({ operationId: crypto.randomUUID(), sessionId: session.id, countedCash: counted, reason });
        saveRegisterCloseAttempt(sessionStorage, request); closeAttemptRef.current = request; setCloseAttempt(request);
      } catch (error) { closeBusyRef.current = false; setStatus(error.message); return; }
    }
    setBusy(true); setStatus("Closing register through the trusted transaction service...");
    const result = await callTrustedOperation("close-register", request);
    closeBusyRef.current = false; setBusy(false);
    if (!result.ok) { setStatus(`Register not closed: ${result.reason} Retry uses the same operation ID and values.`); return; }
    try {
      const authoritative = parseRegisterCloseResult(result.result, request);
      setReconciliation(authoritative); clearRegisterCloseAttempt(sessionStorage); closeAttemptRef.current = null; setCloseAttempt(null);
      sessionStorage.removeItem("crystal_operational_register_session"); sessionStorage.removeItem(REGISTER_SESSION_DETAIL_KEY);
      setState((current) => ({ ...current, sessions: current.sessions.map((entry) => entry.id === authoritative.sessionId ? { ...entry, status: "closed" } : entry) }));
      setStatus("Register closed and reconciled by the trusted transaction service.");
    } catch (error) { setStatus(`Register result requires verification: ${error.message} Retry with the same operation ID.`); }
  }
  function closeDemo() { if (!session) return; const result = closeRegister({ operationId: `close-${Date.now()}`, sessionId: session.id, countedCash: counted, discrepancyReason: reason }); setStatus(result.ok ? "Register closed." : result.error); if (result.ok) { setCounted(""); setReason(""); load(); } }
  const closeFields = <><label>Counted cash<input type="number" min="0" step="0.01" value={counted} disabled={busy || Boolean(closeAttempt)} onChange={(e) => setCounted(e.target.value)} /></label><label>Discrepancy reason (required if different)<input value={reason} disabled={busy || Boolean(closeAttempt)} onChange={(e) => setReason(e.target.value)} /></label></>;
  return <><Head><title>Cash Register | Crystal Shop</title></Head><Nav title="Cash Register" /><main className="container"><div className="card"><h2>{session ? "Open register session" : "Open cash register"}</h2>{!isDemoMode() && <p className="hint">Operational opening and closing use signed trusted RPCs. Register closing requires the separate accepted non-production gate.</p>}{session ? <><p className="hint">Opened with {formatRs(session.openingCash)} at {new Date(session.openingAt).toLocaleString()}.</p>{isDemoMode() ? <><div className="totals-row grand"><span>Expected cash</span><span>{formatRs(expectedCash(session, state.movements))}</span></div>{closeFields}<button className="btn" type="button" onClick={closeDemo}>Close register</button></> : <><p className="hint">Expected cash is calculated authoritatively by PostgreSQL when the close commits.</p>{closeFields}<button className="btn" type="button" disabled={busy || !OPERATIONAL_CLOSE_ENABLED} onClick={closeOperational}>{busy ? "Closing..." : closeAttempt ? "Retry same close request" : OPERATIONAL_CLOSE_ENABLED ? "Close register" : "Register closing unavailable"}</button>{!OPERATIONAL_CLOSE_ENABLED && <p className="hint">The register-close write gate is disabled on this installation.</p>}{closeAttempt && <p className="hint">Counted cash and reason are locked so a retry cannot change the reserved operation payload.</p>}</>}</> : !reconciliation && <><label>Register reference<input value={reference} onChange={(e) => setReference(e.target.value)} required /></label><label>Opening cash<input type="number" min="0" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} /></label><button className="btn" type="button" disabled={busy || !reference.trim()} onClick={open}>{busy ? "Opening..." : "Open register"}</button></>}</div>{reconciliation && <div className="card" aria-label="Register reconciliation"><h2>Register reconciliation</h2><div className="totals-row"><span>Expected cash</span><span>{formatRs(reconciliation.expectedCash)}</span></div><div className="totals-row"><span>Counted cash</span><span>{formatRs(reconciliation.countedCash)}</span></div><div className="totals-row grand"><span>Discrepancy</span><span>{formatRs(reconciliation.discrepancy)}</span></div>{reconciliation.reason && <p className="hint">Reason: {reconciliation.reason}</p>}</div>}<div className="card"><h2>Cash movement history</h2>{state.movements.length === 0 ? <p className="hint">No authoritative cash movements loaded.</p> : state.movements.slice().reverse().map((movement) => <div className="totals-row" key={movement.id}><span>{movement.type}<small>{new Date(movement.recordedAt).toLocaleString()}</small></span><span>{formatRs(movement.signedAmount)}</span></div>)}</div>{status && <p className="hint" role="status">{status}</p>}</main></>;
}
export default function Register() { return <RequireAuth role="owner"><RegisterPage /></RequireAuth>; }
