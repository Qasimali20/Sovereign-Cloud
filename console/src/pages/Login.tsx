import { Alert, Box, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";
import { Link as RouterLink } from "react-router-dom";

import { api, ApiError, tokenStore } from "../api/client";
import type { LoginResponse } from "../api/types";
import { AuthHeading, AuthLayout, PasswordField, SIGNIN_PANEL } from "../components/AuthLayout";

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
    <AuthLayout panel={SIGNIN_PANEL}>
      <AuthHeading title="Sign in to TAP" />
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
          <Box>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", mb: 0.75 }}>
              <Typography component="label" htmlFor="password" sx={{ fontSize: 14, fontWeight: 600, color: "text.primary" }}>
                Password
              </Typography>
              <Link component={RouterLink} to="/forgot-password" underline="always" sx={{ fontSize: 14, fontWeight: 600, color: "text.primary" }}>
                Forgot password?
              </Link>
            </Box>
            <PasswordField
              id="password"
              autoComplete="current-password"
              required
              fullWidth
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Box>
          <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </Stack>
      </Box>
      <Stack sx={{ gap: 1, mt: 3, alignItems: "center" }}>
        <Typography color="text.secondary">
          New to TAP?{" "}
          <Link component={RouterLink} to="/signup" underline="hover" sx={{ fontWeight: 600, color: "text.primary" }}>
            Create an account
          </Link>
        </Typography>
        <Link component={RouterLink} to="/" underline="hover" variant="body2" color="text.secondary">
          Not sure yet? See what TAP does
        </Link>
      </Stack>
    </AuthLayout>
  );
}
