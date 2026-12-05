import { useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useAuth } from "../lib/useAuth";
import { auth, isOwner, isStaff } from "../lib/auth";
import { isLocalOnlyMode } from "../lib/dataMode";

// Guards staff pages. role = "staff" (owner or staff) or "owner".
// This protects local UI only. Protected remote reads reauthorize on the server;
// direct database access still requires separately verified RLS.
export default function RequireAuth({ children, role = "staff" }) {
  const router = useRouter();
  const state = useAuth();
  if (isLocalOnlyMode()) return <>{children}</>;

  useEffect(() => {
    if (state.status === "signed_out") router.replace("/login");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "signed_out") {
    return (
      <div className="container">
        <p className="hint">Checking session…</p>
      </div>
    );
  }

  if (state.status !== "signed_in") {
    return (
      <div className="container">
        <div className="card">
          <p className="error-text" style={{ marginTop: 0 }}>
            {state.status === "unavailable" ? "Staff pages are not available" : "No access"}
          </p>
          <p className="hint">{state.message}</p>
          <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}>
            <Link className="btn secondary" href="/">
              Price list
            </Link>
            {state.status === "error" && (
              <button className="btn secondary" type="button" onClick={() => auth.refresh()}>
                Try again
              </button>
            )}
            {(state.status === "unauthorized" || state.status === "error") && (
              <button className="btn secondary" type="button" onClick={() => auth.signOut()}>
                Sign out
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if ((role === "owner" && !isOwner(state)) || !isStaff(state)) {
    return (
      <div className="container">
        <div className="card">
          <p className="error-text" style={{ marginTop: 0 }}>Owner only</p>
          <p className="hint">This page is available to the owner account only.</p>
          <Link className="btn secondary" href="/pos">
            Back to POS
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {state.offline && (
        <div className="container" style={{ paddingBottom: 0 }}>
          <p className="hint" style={{ margin: 0 }}>{state.message} Nothing is uploaded until you're back online.</p>
        </div>
      )}
      {children}
    </>
  );
}
