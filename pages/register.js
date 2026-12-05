import { useEffect, useRef, useState } from "react";
import Head from "next/head";
import Nav from "../components/Nav";
import SectionLinks from "../components/SectionLinks";
import RequireAuth from "../components/RequireAuth";
import { isDemoMode as isDemoModeBase, isLocalOnlyMode } from "../lib/dataMode";
const isDemoMode = () => isDemoModeBase() || isLocalOnlyMode();
import { closeRegister, expectedCash, getDemoRegisterState, openRegister } from "../lib/cashRegister";
import { formatRs } from "../lib/salesHistory";
import { callTrustedOperation, fetchCurrentRegister } from "../lib/supabase";
import { useAuth } from "../lib/useAuth";
import { REGISTER_SESSION_DETAIL_KEY, clearRegisterCloseAttempt, createRegisterCloseAttempt, loadRegisterCloseAttempt, parseRegisterCloseResult, saveRegisterCloseAttempt } from "../lib/registerClose";
import { getLocalPersistence } from "../lib/localDatabase";

const OPERATIONAL_CLOSE_ENABLED = process.env.NEXT_PUBLIC_POS_REGISTER_CLOSE_ENABLED === "true"
  && process.env.NEXT_PUBLIC_POS_TRUSTED_WRITES_ENABLED === "true";
const OPERATIONAL_SESSION_KEY = "crystal_operational_register_session";
const emptyState = () => ({ sessions: [], movements: [], expenses: [], expectedCash: null, reconciliation: null });
function clearOperationalCache() {
  try {
    sessionStorage.removeItem(OPERATIONAL_SESSION_KEY);
    sessionStorage.removeItem(REGISTER_SESSION_DETAIL_KEY);
    clearRegisterCloseAttempt(sessionStorage);
  } catch { /* cached recovery state is never authoritative */ }
}

function RegisterPage() {
  const authState = useAuth();
  const owner = isLocalOnlyMode() || authState.profile?.role === "owner";
  const [state, setState] = useState(emptyState);
  const [opening, setOpening] = useState("");
  const [reference, setReference] = useState("main-register");
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState("");
  const [readError, setReadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [closeAttempt, setCloseAttempt] = useState(null);
  const closeBusyRef = useRef(false);
  const closeAttemptRef = useRef(null);

  async function load() {
    if (isDemoMode()) {
      const demoState = getDemoRegisterState();
      setState({ ...demoState, expectedCash: null, reconciliation: null });
      setReadError("");
      setLoading(false);
      return true;
    }

    setLoading(true);
    setReadError("");
    try {
      const result = await fetchCurrentRegister();
      if (!result.ok) {
        setState(emptyState());
        setReadError(result.reason || "The current register could not be loaded.");
        closeAttemptRef.current = null;
        setCloseAttempt(null);
        clearOperationalCache();
        return false;
      }

      const sessions = result.session ? [result.session] : [];
      setState({
        sessions,
        movements: result.movements,
        expenses: [],
        expectedCash: result.expectedCash,
        reconciliation: result.reconciliation,
      });

      const activeSession = result.session?.status === "open" ? result.session : null;
      if (activeSession) {
        try {
          sessionStorage.setItem(OPERATIONAL_SESSION_KEY, activeSession.id);
          sessionStorage.setItem(REGISTER_SESSION_DETAIL_KEY, JSON.stringify(activeSession));
        } catch { /* POS server validation remains authoritative if storage is unavailable. */ }
        let attempt = null;
        try { attempt = loadRegisterCloseAttempt(sessionStorage, activeSession.id); } catch { /* recovery storage is optional */ }
        closeAttemptRef.current = attempt;
        setCloseAttempt(attempt);
        if (attempt) {
          setCounted(String(attempt.counted_cash));
          setReason(attempt.reason || "");
        }
      } else {
        closeAttemptRef.current = null;
        setCloseAttempt(null);
        clearOperationalCache();
      }
      return true;
    } catch {
      setState(emptyState());
      setReadError("The current register could not be loaded. Check the connection and retry.");
      closeAttemptRef.current = null;
      setCloseAttempt(null);
      clearOperationalCache();
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const session = state.sessions.find((entry) => entry.status === "open") || state.sessions[0] || null;
  const isOpen = session?.status === "open";

  async function open() {
    if (busy || loading || readError) return;
    if (isDemoMode()) {
      if (!owner) { setStatus("Only the owner can change Demo Mode register data."); return; }
      const result = openRegister({ operationId: `open-${Date.now()}`, openingCash: opening, reference: reference.trim() });
      setStatus(result.ok ? "Register opened." : result.error);
      if (result.ok) { await getLocalPersistence(); setOpening(""); await load(); }
      return;
    }
    setBusy(true);
    const result = await callTrustedOperation("open-register", {
      operation_id: crypto.randomUUID(),
      register_reference: reference.trim(),
      opening_cash: opening,
    });
    setBusy(false);
    if (!result.ok) { setStatus(`Register not opened: ${result.reason}`); return; }
    setOpening("");
    await load();
    setStatus("Register opened by the trusted transaction service.");
  }

  async function closeOperational() {
    if (!session || !isOpen || !owner || closeBusyRef.current) return;
    if (!OPERATIONAL_CLOSE_ENABLED) { setStatus("Register closing is unavailable until isolated operational acceptance is enabled."); return; }
    closeBusyRef.current = true;
    let request = closeAttemptRef.current;
    if (!request) {
      try {
        request = createRegisterCloseAttempt({ operationId: crypto.randomUUID(), sessionId: session.id, countedCash: counted, reason });
        saveRegisterCloseAttempt(sessionStorage, request);
        closeAttemptRef.current = request;
        setCloseAttempt(request);
      } catch (error) {
        closeBusyRef.current = false;
        setStatus(error.message);
        return;
      }
    }
    setBusy(true);
    setStatus("Closing register through the trusted transaction service...");
    const result = await callTrustedOperation("close-register", request);
    closeBusyRef.current = false;
    setBusy(false);
    if (!result.ok) { setStatus(`Register not closed: ${result.reason} Retry uses the same operation ID and values.`); return; }
    try {
      const authoritative = parseRegisterCloseResult(result.result, request);
      const closedSession = {
        ...session,
        status: "closed",
        actualClosingCash: authoritative.countedCash,
        expectedClosingCash: authoritative.expectedCash,
        discrepancy: authoritative.discrepancy,
        closedAt: authoritative.createdAt,
      };
      const confirmedState = {
        ...state,
        sessions: [closedSession],
        expectedCash: authoritative.expectedCash,
        reconciliation: authoritative,
      };
      clearOperationalCache();
      closeAttemptRef.current = null;
      setCloseAttempt(null);
      setState(confirmedState);
      if (!await load()) setState(confirmedState);
      setStatus("Register closed and reconciled by the trusted transaction service.");
    } catch (error) {
      setStatus(`Register result requires verification: ${error.message} Retry with the same operation ID.`);
    }
  }

  async function closeDemo() {
    if (!owner || !session || !isOpen) return;
    const result = closeRegister({ operationId: `close-${Date.now()}`, sessionId: session.id, countedCash: counted, discrepancyReason: reason });
    setStatus(result.ok ? "Register closed." : result.error);
    if (result.ok) { await getLocalPersistence(); setCounted(""); setReason(""); await load(); }
  }

  const closeFields = <><label>Counted cash<input type="number" min="0" step="0.01" value={counted} disabled={busy || Boolean(closeAttempt)} onChange={(e) => setCounted(e.target.value)} /></label><label>Discrepancy reason (required if different)<input value={reason} disabled={busy || Boolean(closeAttempt)} onChange={(e) => setReason(e.target.value)} /></label></>;
  const showOpeningForm = !isOpen;

  if (isDemoMode() && !owner) {
    return <><Head><title>Cash Register | Crystal Shop</title></Head><Nav title="Cash Register" /><main className="container"><div className="card"><p className="error-text">Owner only</p><p className="hint">Demo register operations are available to the owner account only.</p></div></main></>;
  }

  return <><Head><title>Cash Register | Crystal Shop</title></Head><Nav title="Finance" /><main className="container"><SectionLinks section="finance" />
    <div className="card">
      <h2>{isOpen ? "Open register session" : session ? "Most recent register session" : "Open cash register"}</h2>
      {!isDemoMode() && <p className="hint">Operational register data is loaded from the authorized database read model. Closing requires the separate accepted non-production gate.</p>}
      {session && <p className="hint">{session.status === "open" ? "Opened" : "Last opened"} with {formatRs(session.openingCash)} at {new Date(session.openingAt).toLocaleString()} ({session.registerReference}){session.openedByName ? ` by ${session.openedByName}` : ""}. Status: {session.status}.</p>}
      {isOpen && <>
        <div className="totals-row grand"><span>Expected cash</span><span>{isDemoMode() ? formatRs(expectedCash(session, state.movements)) : state.expectedCash === null ? "Unavailable" : formatRs(state.expectedCash)}</span></div>
        {isDemoMode() ? <>{closeFields}<button className="btn" type="button" onClick={closeDemo}>Close register</button></> : owner ? <>
          {closeFields}
          <button className="btn" type="button" disabled={busy || loading || !OPERATIONAL_CLOSE_ENABLED} onClick={closeOperational}>{busy ? "Closing..." : closeAttempt ? "Retry same close request" : OPERATIONAL_CLOSE_ENABLED ? "Close register" : "Register closing unavailable"}</button>
          {!OPERATIONAL_CLOSE_ENABLED && <p className="hint">The register-close write gate is disabled on this installation.</p>}
          {closeAttempt && <p className="hint">Counted cash and reason are locked so a retry cannot change the reserved operation payload.</p>}
        </> : <p className="hint">Only an owner can close and reconcile this register.</p>}
      </>}
      {showOpeningForm && <>
        <label>Register reference<input value={reference} onChange={(e) => setReference(e.target.value)} required /></label>
        <label>Opening cash<input type="number" min="0" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} /></label>
        <button className="btn" type="button" disabled={busy || loading || Boolean(readError) || !reference.trim()} onClick={open}>{busy ? "Opening..." : "Open register"}</button>
      </>}
    </div>
    {state.reconciliation && owner && <div className="card" aria-label="Register reconciliation">
      <h2>Register reconciliation</h2>
      <div className="totals-row"><span>Expected cash</span><span>{formatRs(state.reconciliation.expectedCash)}</span></div>
      <div className="totals-row"><span>Counted cash</span><span>{formatRs(state.reconciliation.countedCash)}</span></div>
      <div className="totals-row grand"><span>Discrepancy</span><span>{formatRs(state.reconciliation.discrepancy)}</span></div>
      {state.reconciliation.reason && <p className="hint">Reason: {state.reconciliation.reason}</p>}
    </div>}
    {owner && <div className="card"><h2>Cash movement history</h2>{state.movements.length === 0 ? <p className="hint">No authoritative cash movements loaded.</p> : state.movements.slice().reverse().map((movement) => <div className="totals-row" key={movement.id}><span>{movement.type}<small>{new Date(movement.recordedAt).toLocaleString()}</small></span><span>{formatRs(movement.signedAmount)}</span></div>)}</div>}
    {loading && <p className="hint" role="status">Loading current register...</p>}
    {readError && <p className="hint" role="alert">{readError} <button className="btn secondary" type="button" onClick={() => void load()}>Retry</button></p>}
    {!loading && !readError && !session && !isDemoMode() && <p className="hint">No register session has been recorded.</p>}
    {status && <p className="hint" role="status">{status}</p>}
  </main></>;
}

export default function Register() { return <RequireAuth role="staff"><RegisterPage /></RequireAuth>; }
