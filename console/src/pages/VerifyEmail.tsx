import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { verifyEmail } from "../api/signup";
import { TmcLogo } from "../components/Brand";
import { Loading } from "../components/ui";

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(token ? null : "This link is missing its verification token.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // verify once, even under React's double-invoke in development
    verifyEmail(token)
      .then((login) => {
        tokenStore.set(login.access_token);
        window.location.assign("/");
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not verify. Request a new link."));
  }, [token]);

  if (!error) {
    return (
      <Stack sx={{ minHeight: "100vh", justifyContent: "center", alignItems: "center", gap: 1 }}>
        <TmcLogo height={28} />
        <Typography color="text.secondary">Verifying your email…</Typography>
        <Loading />
      </Stack>
    );
  }

  return (
    <Stack sx={{ minHeight: "100vh", justifyContent: "center", alignItems: "center", px: 3 }}>
      <Box sx={{ width: "100%", maxWidth: 380, textAlign: "center" }}>
        <TmcLogo height={28} />
        <Typography variant="h5" sx={{ mt: 2, mb: 1 }}>
          Verification failed
        </Typography>
        <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>
          {error}
        </Alert>
        <Button component={RouterLink} to="/signup" variant="contained">
          Back to signup
        </Button>
      </Box>
    </Stack>
  );
}
