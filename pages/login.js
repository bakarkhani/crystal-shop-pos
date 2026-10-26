import { useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { login } from "../lib/auth";

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const ok = await login(username, password);
    setBusy(false);
    if (ok) {
      router.push("/pos");
    } else {
      setError("Incorrect username or password.");
    }
  }

  return (
    <>
      <Head>
        <title>Staff Login — Crystal Shop</title>
      </Head>
      <div className="login-wrap">
        <form className="login-card" onSubmit={handleSubmit}>
          <h1>Staff Login</h1>
          <p className="hint" style={{ marginBottom: 16 }}>
            For managing prices and using the till.
          </p>
          <div className="field">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && <p className="error-text">{error}</p>}
          <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>
            {busy ? "Checking…" : "Log In"}
          </button>
        </form>
      </div>
    </>
  );
}
