import { Alert, Box, Button, Chip, Stack, TextField } from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { type InvitationPreview, acceptInvitation, getInvitation } from "../api/invitations";
import { AuthHeading, AuthLayout, PasswordField, type AuthPanel } from "../components/AuthLayout";

const INVITE_PANEL: AuthPanel = {
  heading: "Join your team on TAP.",
  line: "You're joining your company's existing account, so you share the same Customer ID, balance and invoices.",
};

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
      <AuthLayout panel={INVITE_PANEL}>
        <AuthHeading title="Invitation unavailable" />
        <Alert severity="error" sx={{ mb: 2 }}>
          {loadError}
        </Alert>
        <Button component={RouterLink} to="/login" variant="contained" fullWidth size="large">
          Go to sign in
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panel={INVITE_PANEL}>
      <AuthHeading title="Accept your invitation">
        {preview ? (
          <>
            You've been invited to join <b>{preview.organization}</b> as{" "}
            <Chip size="small" color="success" label={preview.role} sx={{ verticalAlign: "baseline" }} />.
          </>
        ) : (
          "Checking your invitation…"
        )}
      </AuthHeading>
      {preview && (
        <Box component="form" onSubmit={submit} noValidate>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Stack sx={{ gap: 2.25 }}>
            <TextField
              label="Email"
              type="email"
              value={preview.email}
              slotProps={{ input: { readOnly: true } }}
            />
            <TextField
              required
              label="Full name"
              autoComplete="name"
              autoFocus
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <PasswordField
              required
              label="Password"
              autoComplete="new-password"
              helperText="At least 10 characters. Avoid common passwords and your username or company name."
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            />
            <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
              {busy ? "Joining…" : "Join the team"}
            </Button>
          </Stack>
        </Box>
      )}
    </AuthLayout>
  );
}
