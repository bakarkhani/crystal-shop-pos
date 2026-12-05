import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import Link from "next/link";
import { auth, isStaff } from "../lib/auth";
import { useAuth } from "../lib/useAuth";
import { sharedShopAccessEnabled, unlockShop } from "../lib/shopAccessClient";

export default function Login() {
  const router = useRouter();
  const state = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => { if (isStaff(state) && !recovery) router.replace("/pos"); }, [state, router, recovery]);
  useEffect(() => {
    if (sharedShopAccessEnabled) return;
    if (!router.isReady || router.query.recovery !== "1") return;
    const fragment = typeof window === "undefined" ? null : new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (fragment?.get("error") || fragment?.get("error_code")) {
      setRecovery(false);
      setError("This invitation or recovery link is invalid or expired. Request new password instructions below.");
      window.history.replaceState(null, "", "/login");
      return;
    }
    setRecovery(true);
  }, [router.isReady, router.query.recovery]);

  async function handleSubmit(event) {
    event.preventDefault(); if (busy) return;
    setError(""); setBusy(true);
    const result = sharedShopAccessEnabled ? await unlockShop(passcode) : recovery ? await auth.updatePassword(password) : await auth.signIn(email, password);
    setBusy(false); setPassword(""); setPasscode("");
    if (result.ok && recovery) {
      // An invitation/recovery session exists only to establish the password.
      // End it before exposing staff navigation; the employee signs in fresh.
      if (typeof window !== "undefined") window.history.replaceState(null, "", "/login");
      await auth.signOut();
      setRecovery(false);
      setError("Password updated. Sign in with the new password.");
    }
    else if (result.ok) router.push("/pos");
    else setError(result.reason);
  }

  async function requestRecovery() {
    if (busy) return;
    setError(""); setBusy(true);
    const result = await auth.requestPasswordReset(email);
    setBusy(false);
    setError(result.ok ? "Recovery instructions were sent if that account exists." : result.reason);
  }

  const unavailable = state.status === "unavailable";
  return (
    <>
      <Head><title>{sharedShopAccessEnabled ? "Unlock Shop" : "Staff Login"} — Crystal Shop</title></Head>
      <div className="login-wrap">
        <form className="login-card" onSubmit={handleSubmit}>
          <h1>{sharedShopAccessEnabled ? "Unlock Shop" : recovery ? "Set a new password" : "Staff Login"}</h1>
          <p className="hint" style={{ marginBottom: 16 }}>
            {sharedShopAccessEnabled ? "Enter the shared shop passcode. This device must connect once before offline use." : recovery ? "Use a valid recovery session from your email." : <>For the shop owner and staff. Customers can use the <Link href="/" style={{ textDecoration: "underline" }}>price list</Link> without signing in.</>}
          </p>
          {unavailable ? <p className="error-text">{state.message}</p> : <>
            {sharedShopAccessEnabled ? <div className="field">
              <label htmlFor="passcode">Shop passcode</label>
              <input id="passcode" type="password" autoComplete="current-password" value={passcode} onChange={(event) => setPasscode(event.target.value)} minLength={10} required autoFocus />
            </div> : !recovery && <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>}
            {!sharedShopAccessEnabled && <div className="field">
              <label htmlFor="password">{recovery ? "New password" : "Password"}</label>
              <input id="password" type="password" autoComplete={recovery ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} minLength={recovery ? 8 : undefined} required />
            </div>}
            {(error || state.status === "unauthorized") && <p className="error-text" role="status">{error || state.message}</p>}
            <button className="btn" type="submit" disabled={busy || state.status === "loading"} style={{ width: "100%" }}>{busy ? "Please wait…" : sharedShopAccessEnabled ? "Unlock" : recovery ? "Set new password" : "Sign in"}</button>
            {!sharedShopAccessEnabled && !recovery && <button className="btn secondary" type="button" disabled={busy} style={{ width: "100%", marginTop: 8 }} onClick={requestRecovery}>Forgot password</button>}
            {!sharedShopAccessEnabled && recovery && <button className="btn secondary" type="button" disabled={busy} style={{ width: "100%", marginTop: 8 }} onClick={() => { setRecovery(false); setError(""); }}>Back to sign in</button>}
            {state.status === "unauthorized" && <button className="btn secondary" type="button" style={{ width: "100%", marginTop: 8 }} onClick={() => auth.signOut()}>Sign out of this account</button>}
          </>}
        </form>
      </div>
    </>
  );
}
