import GroupAddOutlined from "@mui/icons-material/GroupAddOutlined";
import { Alert, Box, Button, Chip, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, tokenStore } from "../api/client";
import { type InvitationPreview, acceptInvitation, getInvitation } from "../api/invitations";
import { TmcLogo } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { brand } from "../theme";

function HeroPanel() {
  return (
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
        Join your team on TMC Cloud.
      </Typography>
      <Typography sx={{ mt: 2, color: brand.heroMuted, maxWidth: 420 }}>
        You're joining your company's existing account, so you share the same Customer ID, balance and
        invoices. Set a password to get started.
      </Typography>
    </Box>
  );
}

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
      .catch((e) =>
        setLoadError(e instanceof ApiError ? e.message : "This invitation link is invalid or has expired."),
      );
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

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1fr)" },
        minHeight: "100vh",
      }}
    >
      <HeroPanel />
      <Stack sx={{ position: "relative", justifyContent: "center", alignItems: "center", px: 3, py: 4 }}>
        <ThemeToggle sx={{ position: "absolute", top: 16, right: 16 }} />
        <Box sx={{ width: "100%", maxWidth: 400 }}>
          <Box sx={{ display: { md: "none" }, mb: 3 }}>
            <TmcLogo height={28} />
          </Box>

          {loadError ? (
            <>
              <Alert severity="error" sx={{ mb: 2 }}>
                {loadError}
              </Alert>
              <Button component={RouterLink} to="/login" variant="outlined">
                Go to sign in
              </Button>
            </>
          ) : !preview ? (
            <Typography color="text.secondary">Checking your invitation…</Typography>
          ) : (
            <Box component="form" onSubmit={submit}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
                <GroupAddOutlined sx={{ color: brand.green }} />
                <Typography variant="h5">Accept your invitation</Typography>
              </Stack>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                You've been invited to join <b>{preview.organization}</b> as{" "}
                <Chip size="small" label={preview.role} sx={{ bgcolor: brand.greenSoft, color: brand.okText }} /> ·{" "}
                {preview.email}
              </Typography>
              {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {error}
                </Alert>
              )}
              <TextField
                fullWidth
                required
                label="Full name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                sx={{ mb: 2 }}
              />
              <TextField
                fullWidth
                required
                type="password"
                label="Password"
                autoComplete="new-password"
                helperText="At least 10 characters. A short phrase of several words works well."
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                sx={{ mb: 3 }}
              />
              <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
                {busy ? "Joining…" : "Join the team"}
              </Button>
            </Box>
          )}
        </Box>
      </Stack>
    </Box>
  );
}
