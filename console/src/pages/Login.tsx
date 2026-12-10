import { useState, type FormEvent } from "react";

import { api, ApiError, tokenStore } from "../api/client";
import type { LoginResponse } from "../api/types";
import { AuthError, AuthHead, AuthShell, PasswordField, SIGNIN_PANEL } from "../auth/AuthRef";

export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<LoginResponse>("POST", "/auth/login", { email, password });
      tokenStore.set(result.access_token);
      // Full navigation: start the console with a clean in-memory state for this tenant.
      window.location.assign("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cannot reach the console. Try again.");
      setBusy(false);
    }
  };

  return (
    <AuthShell panel={SIGNIN_PANEL}>
      <AuthHead title="Sign in to TAP">Use your TAP account.</AuthHead>
      <form onSubmit={submit} noValidate style={{ display: "contents" }}>
        {error && <AuthError>{error}</AuthError>}
        <div className="fields">
          <div className="fld">
            <label htmlFor="si-user">Email or username</label>
            <input
              className="inp"
              id="si-user"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="fld">
            <div className="lblrow">
              <label htmlFor="si-pw">Password</label>
              <a href="/forgot-password">Forgot password?</a>
            </div>
            <PasswordField id="si-pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
        </div>
        <button type="submit" className="btn btn-green btn-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div className="afoot">
        <span>
          New to TAP? <a className="alink" href="/signup">Create an account</a>
        </span>
        <span>
          Not sure yet? <a className="alink" href="/">See what TAP does</a>
        </span>
      </div>
    </AuthShell>
  );
}
