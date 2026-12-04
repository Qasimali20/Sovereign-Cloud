// Self-service password reset (public, no token yet). Mirrors the forgot/reset endpoints in
// backend/app/api/signup.py. Two steps on two routes: request a link (/forgot-password), then set a new
// password from the emailed link (/reset-password?token=…). With the dev "stub" email provider the request
// step returns the link, so the whole flow works here without a mail server.

import LockResetOutlined from "@mui/icons-material/LockResetOutlined";
import MarkEmailReadOutlined from "@mui/icons-material/MarkEmailReadOutlined";
import { Alert, Box, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { forgotPassword, resetPassword, tokenFromLink } from "../api/signup";
import { TmcLogo } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { brand } from "../theme";

/** The centred single-column shell the two reset screens share. */
function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <Stack sx={{ position: "relative", minHeight: "100vh", justifyContent: "center", alignItems: "center", px: 3 }}>
      <ThemeToggle sx={{ position: "absolute", top: 16, right: 16 }} />
      <Box sx={{ width: "100%", maxWidth: 400 }}>
        <Box sx={{ mb: 3 }}>
          <TmcLogo height={28} />
        </Box>
        {children}
      </Box>
    </Stack>
  );
}

export function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await forgotPassword(email);
      setDevLink(result.reset_link); // present only with the dev "stub" provider
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cannot reach the console. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    const token = devLink ? tokenFromLink(devLink) : "";
    return (
      <AuthShell>
        <Box sx={{ textAlign: "center" }}>
          <MarkEmailReadOutlined sx={{ fontSize: 44, color: brand.green }} />
          <Typography variant="h5" sx={{ mt: 1, mb: 0.5 }}>
            Check your email
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            If an account exists for <b>{email}</b>, we've sent a link to reset your password. It expires in
            an hour.
          </Typography>
          {token ? (
            <>
              <Alert severity="info" sx={{ mb: 2, textAlign: "left" }}>
                Development mode: email delivery is stubbed, so you can continue directly here.
              </Alert>
              <Button
                variant="contained"
                fullWidth
                size="large"
                onClick={() => navigate(`/reset-password?token=${token}`)}
              >
                Set a new password
              </Button>
            </>
          ) : (
            <Button component={RouterLink} to="/login" variant="outlined" fullWidth>
              Back to sign in
            </Button>
          )}
        </Box>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Box component="form" onSubmit={submit}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
          <LockResetOutlined sx={{ color: brand.green }} />
          <Typography variant="h5">Reset your password</Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Enter your account email and we'll send you a link to set a new password.
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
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
          sx={{ mb: 3 }}
          size="medium"
        />
        <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
          {busy ? "Sending…" : "Send reset link"}
        </Button>
        <Typography color="text.secondary" sx={{ mt: 3, textAlign: "center" }}>
          <Link component={RouterLink} to="/login" underline="hover">
            Back to sign in
          </Link>
        </Typography>
      </Box>
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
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
      <AuthShell>
        <Box sx={{ textAlign: "center" }}>
          <Typography variant="h5" sx={{ mb: 1 }}>
            Link incomplete
          </Typography>
          <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>
            This reset link is missing its token. Request a new one.
          </Alert>
          <Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth>
            Request a new link
          </Button>
        </Box>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <Box component="form" onSubmit={submit}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
          <LockResetOutlined sx={{ color: brand.green }} />
          <Typography variant="h5">Choose a new password</Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Setting a new password signs out your other sessions.
        </Typography>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          helperText="At least 10 characters. A short phrase of several words works well."
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          sx={{ mb: 3 }}
          size="medium"
        />
        <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
          {busy ? "Saving…" : "Set password & sign in"}
        </Button>
      </Box>
    </AuthShell>
  );
}
