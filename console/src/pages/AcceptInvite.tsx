import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { type InvitationPreview, acceptInvitation, getInvitation } from "../api/invitations";
import { AuthError, AuthHead, AuthShell, INVITE_PANEL, PasswordField } from "../auth/AuthRef";

export function AcceptInvite() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoadError("This invitation link is missing its token. Ask for a new invite.");
      return;
    }
    getInvitation(token)
      .then(setPreview)
      .catch((e) => setLoadError(e instanceof ApiError ? e.message : "This invitation link is invalid or has expired."));
  }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const login = await acceptInvitation(token, { name: form.name, password: form.password });
      tokenStore.set(login.access_token);
      window.location.assign("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not accept the invitation. Try again.");
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <AuthShell panel={INVITE_PANEL}>
        <AuthHead title="Invitation unavailable" />
        <AuthError>{loadError}</AuthError>
        <a href="/login" className="btn btn-green btn-full">
          Go to sign in
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel={INVITE_PANEL}>
      <AuthHead title="Accept your invitation">
        {preview ? (
          <>
            You've been invited to join <strong style={{ fontWeight: 600, color: "#242424" }}>{preview.organization}</strong> as {preview.role} on TAP. Set a
            password to get started.
          </>
        ) : (
          "Checking your invitation…"
        )}
      </AuthHead>
      {preview && (
        <form onSubmit={submit} noValidate style={{ display: "contents" }}>
          {error && <AuthError>{error}</AuthError>}
          <div className="fields">
            <div className="fld">
              <label htmlFor="ai-email">Email</label>
              <input className="inp" id="ai-email" type="email" value={preview.email} readOnly autoComplete="username" style={{ background: "#F6F6F7", color: "#333333" }} />
            </div>
            <div className="fld">
              <label htmlFor="ai-name">Full name</label>
              <input className="inp" id="ai-name" type="text" autoComplete="name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required autoFocus />
            </div>
            <div className="fld">
              <label htmlFor="ai-pw">Password</label>
              <PasswordField id="ai-pw" autoComplete="new-password" aria-describedby="ai-pw-hint" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
              <p className="hint" id="ai-pw-hint">
                At least 10 characters. Avoid common passwords and your username or company name.
              </p>
            </div>
          </div>
          <button type="submit" className="btn btn-green btn-full" disabled={busy}>
            {busy ? "Joining…" : "Join the team"}
          </button>
        </form>
      )}
      <div className="afoot">
        <span>
          Already have a TAP account? <a className="alink" href="/login">Sign in</a>
        </span>
      </div>
    </AuthShell>
  );
}
