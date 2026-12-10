// Self-service password reset (public, no token yet). Mirrors the forgot/reset endpoints in
// backend/app/api/signup.py. Two steps on two routes: request a link (/forgot-password), then set a new
// password from the emailed link (/reset-password?token=…). With the dev "stub" email provider the request
// step returns the link, so the whole flow works here without a mail server.

import MarkEmailReadOutlined from "@mui/icons-material/MarkEmailReadOutlined";
import { Alert, Box, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { forgotPassword, resetPassword, tokenFromLink } from "../api/signup";
import { AuthHeading, AuthLayout, PasswordField, SIGNIN_PANEL } from "../components/AuthLayout";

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
      <AuthLayout panel={SIGNIN_PANEL}>
        <Box sx={{ textAlign: "center" }}>
          <MarkEmailReadOutlined sx={{ fontSize: 44, color: "primary.main" }} />
          <AuthHeading title="Check your email" />
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {resent
              ? "We've sent a new link. It can take a few minutes to arrive, so check your spam folder too."
              : (
                <>
                  If an account exists for <b>{email}</b>, we've sent a link to reset your password. It expires in an hour.
                </>
              )}
          </Typography>
          {token && (
            <Alert severity="info" sx={{ mb: 2, textAlign: "left" }}>
              Development mode: email delivery is stubbed, so you can continue directly here.
            </Alert>
          )}
          <Stack sx={{ gap: 1.5 }}>
            {token && (
              <Button variant="contained" fullWidth size="large" onClick={() => navigate(`/reset-password?token=${token}`)}>
                Set a new password
              </Button>
            )}
            <Button variant="outlined" fullWidth onClick={resend} disabled={cooldown > 0}>
              {cooldown > 0 ? `Resend link in ${cooldown}s` : "Resend link"}
            </Button>
            <Link component={RouterLink} to="/login" underline="hover" variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Back to sign in
            </Link>
          </Stack>
        </Box>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panel={SIGNIN_PANEL}>
      <AuthHeading title="Reset your password">
        Enter your account email and we'll send you a link to set a new password.
      </AuthHeading>
      <Box component="form" onSubmit={submit} noValidate>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Stack sx={{ gap: 2.25 }}>
          <TextField
            label="Email or username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </Button>
        </Stack>
      </Box>
      <Typography sx={{ mt: 3, textAlign: "center" }}>
        <Link component={RouterLink} to="/login" underline="hover" variant="body2" color="text.secondary">
          Back to sign in
        </Link>
      </Typography>
    </AuthLayout>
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
      <AuthLayout panel={SIGNIN_PANEL}>
        <AuthHeading title="Link incomplete" />
        <Alert severity="error" sx={{ mb: 2 }}>
          This reset link is missing its token. Request a new one.
        </Alert>
        <Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth size="large">
          Request a new link
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panel={SIGNIN_PANEL}>
      <AuthHeading title="Set a new password">Setting a new password signs out your other sessions.</AuthHeading>
      <Box component="form" onSubmit={submit} noValidate>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Stack sx={{ gap: 2.25 }}>
          <PasswordField
            label="New password"
            autoComplete="new-password"
            helperText={PASSWORD_RULE}
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PasswordField
            label="Confirm new password"
            autoComplete="new-password"
            required
            error={mismatch}
            helperText={mismatch ? "The passwords do not match." : undefined}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button type="submit" variant="contained" fullWidth size="large" disabled={busy || mismatch}>
            {busy ? "Saving…" : "Save new password"}
          </Button>
        </Stack>
      </Box>
    </AuthLayout>
  );
}
