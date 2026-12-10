import { Alert, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { verifyEmail } from "../api/signup";
import { AuthHeading, AuthLayout, SIGNUP_PANEL } from "../components/AuthLayout";

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(token ? null : "This verification link is missing its token.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // verify once, even under React's double-invoke in development
    verifyEmail(token)
      .then((login) => {
        tokenStore.set(login.access_token);
        window.location.assign("/");
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "This verification link is invalid or has expired."));
  }, [token]);

  if (!error) {
    return (
      <AuthLayout panel={SIGNUP_PANEL}>
        <Stack sx={{ alignItems: "center", gap: 2, py: 4 }}>
          <CircularProgress />
          <Typography color="text.secondary">Verifying your email…</Typography>
        </Stack>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panel={SIGNUP_PANEL}>
      <AuthHeading title="Verification failed" />
      <Alert severity="error" sx={{ mb: 2 }}>
        {error}
      </Alert>
      <Button component={RouterLink} to="/signup" variant="contained" fullWidth size="large">
        Back to sign up
      </Button>
    </AuthLayout>
  );
}
