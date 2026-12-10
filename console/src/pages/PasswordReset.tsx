// Self-service password reset (public, no token yet). Mirrors the forgot/reset endpoints in
// backend/app/api/signup.py. Two steps on two routes: request a link (/forgot-password), then set a new
// password from the emailed link (/reset-password?token=…). With the dev "stub" email provider the request
// step returns the link, so the whole flow works here without a mail server.

import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { forgotPassword, resetPassword, tokenFromLink } from "../api/signup";
import { AuthError, AuthHead, AuthShell, CheckCircle, PasswordField, SIGNIN_PANEL } from "../auth/AuthRef";

const RESEND_SECONDS = 60;
const PASSWORD_RULE = "At least 10 characters. Avoid common passwords and your username or company name.";

export function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [devLink, setDevLink] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const request = async () => {
    const result = await forgotPassword(email);
    setDevLink(result.reset_link); // present only with the dev "stub" provider
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request();
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cannot reach the console. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setCooldown(RESEND_SECONDS);
    try {
      await request();
      setResent(true);
    } catch {
      // The same-message rule means we never reveal whether the account exists; a failed resend stays quiet.
    }
  };

  if (sent) {
    const token = devLink ? tokenFromLink(devLink) : "";
    return (
      <AuthShell panel={SIGNIN_PANEL}>
        <AuthHead title="Reset your password">Enter your account email and we'll send you a link to set a new password.</AuthHead>
        <div className="sent" role="status">
          <CheckCircle />
          <p>
            <strong>Check your email</strong>
            {resent
              ? "We've sent a new link. It can take a few minutes to arrive, so check your spam folder too."
              : "If an account exists for that email or username, we've sent a link to reset your password. The link expires in an hour."}
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {token && (
            <button type="button" className="btn btn-green btn-full" onClick={() => navigate(`/reset-password?token=${token}`)}>
              Set a new password
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-full" onClick={resend} disabled={cooldown > 0}>
            {cooldown > 0 ? `Resend link in ${cooldown}s` : "Resend link"}
          </button>
        </div>
        <div className="afoot">
          <span>
            <a className="alink" href="/login">Back to sign in</a>
          </span>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel={SIGNIN_PANEL}>
      <AuthHead title="Reset your password">Enter your account email and we'll send you a link to set a new password.</AuthHead>
      <form onSubmit={submit} noValidate style={{ display: "contents" }}>
        {error && <AuthError>{error}</AuthError>}
        <div className="fields">
          <div className="fld">
            <label htmlFor="rp-user">Email or username</label>
            <input
              className="inp"
              id="rp-user"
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
        </div>
        <button type="submit" className="btn btn-green btn-full" disabled={busy}>
          {busy ? "Sending…" : "Send reset link"}
        </button>
      </form>
      <div className="afoot">
        <span>
          <a className="alink" href="/login">Back to sign in</a>
        </span>
      </div>
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      const login = await resetPassword(token, password);
      tokenStore.set(login.access_token);
      // Full navigation: start the console with a clean in-memory state for this tenant.
      window.location.assign("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not reset your password. Request a new link.");
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <AuthShell panel={SIGNIN_PANEL}>
        <AuthHead title="Link incomplete">This reset link is missing its token. Request a new one.</AuthHead>
        <a href="/forgot-password" className="btn btn-green btn-full">
          Request a new link
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel={SIGNIN_PANEL}>
      <AuthHead title="Set a new password">Choose a new password for your TAP account.</AuthHead>
      <form onSubmit={submit} noValidate style={{ display: "contents" }}>
        {error && <AuthError>{error}</AuthError>}
        <div className="fields">
          <div className="fld">
            <label htmlFor="sp-pw">New password</label>
            <PasswordField id="sp-pw" autoComplete="new-password" aria-describedby="sp-pw-hint" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
            <p className="hint" id="sp-pw-hint">
              {PASSWORD_RULE}
            </p>
          </div>
          <div className="fld">
            <label htmlFor="sp-pw2">Confirm new password</label>
            <PasswordField id="sp-pw2" autoComplete="new-password" bad={mismatch} value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            {mismatch && <p className="hint bad">The passwords do not match.</p>}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button type="submit" className="btn btn-green btn-full" disabled={busy || mismatch}>
            {busy ? "Saving…" : "Save new password"}
          </button>
          <p className="terms">Saving a new password signs you out of TAP on your other devices.</p>
        </div>
      </form>
      <div className="afoot">
        <span>
          <a className="alink" href="/login">Back to sign in</a>
        </span>
      </div>
    </AuthShell>
  );
}
