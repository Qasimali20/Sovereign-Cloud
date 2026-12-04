import { Alert, Box, Button, Link, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";
import { Link as RouterLink } from "react-router-dom";

import { api, ApiError, tokenStore } from "../api/client";
import type { LoginResponse } from "../api/types";
import { TmcLogo } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { brand } from "../theme";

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
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1fr)" }, minHeight: "100vh" }}>
      <Box
        sx={{
          bgcolor: brand.hero,
          color: brand.heroText,
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          justifyContent: "center",
          px: 8,
        }}
      >
        <Box sx={{ mb: 3 }}>
          <TmcLogo inverse height={28} />
        </Box>
        <Typography sx={{ fontSize: 40, fontWeight: 700, lineHeight: 1.15, maxWidth: 460 }}>
          TMC Agent Platform, engineered for what's next.
        </Typography>
        <Typography sx={{ mt: 2, color: brand.heroMuted, maxWidth: 420 }}>
          Provision compute and managed services on infrastructure you control — through one console.
        </Typography>
      </Box>
      <Stack sx={{ position: "relative", justifyContent: "center", alignItems: "center", px: 3 }}>
        <ThemeToggle sx={{ position: "absolute", top: 16, right: 16 }} />
        <Box component="form" onSubmit={submit} sx={{ width: "100%", maxWidth: 360 }}>
          <Box sx={{ display: { md: "none" }, mb: 3 }}>
            <TmcLogo height={28} />
          </Box>
          <Typography variant="h5" sx={{ mb: 0.5 }}>
            Sign in to the Console
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Use your TMC Agent Platform account.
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
            sx={{ mb: 2 }}
            size="medium"
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            sx={{ mb: 1 }}
            size="medium"
          />
          <Box sx={{ mb: 3, textAlign: "right" }}>
            <Link component={RouterLink} to="/forgot-password" underline="hover" variant="body2">
              Forgot password?
            </Link>
          </Box>
          <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <Typography color="text.secondary" sx={{ mt: 3, textAlign: "center" }}>
            New to TMC Agent Platform?{" "}
            <Link component={RouterLink} to="/signup" underline="hover">
              Create an account
            </Link>
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}
