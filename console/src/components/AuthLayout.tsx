// Shared shell for the seven account screens (sign in, create account, reset, set password,
// check email, email verified, accept invite). A dark brand panel on the left, the form on the
// right. On phones the panel is replaced by a slim dark top bar with "Back to website".
// Design values come from the TAP website handover; the form fields themselves are styled by tapTheme.

import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { Box, IconButton, InputAdornment, Link, TextField, Typography, type TextFieldProps } from "@mui/material";
import { useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

const INK = "#242424";

export interface AuthPanel {
  /** Big Red Hat Display headline on the dark panel. */
  heading: string;
  /** Supporting line under the headline (omitted on the sign-up panel, which leads with steps). */
  line?: string;
  /** Optional numbered steps (sign-up panel); the last step is highlighted green. */
  steps?: { title: string; detail: string }[];
  /** Optional muted note under the copy (e.g. "TMC verifies payments, usually within 24 hours."). */
  note?: string;
}

/** The sign-in brand panel, shared by the sign-in and reset screens. */
export const SIGNIN_PANEL: AuthPanel = {
  heading: "Sovereign AI, under your control.",
  line: "Welcome back. Your endpoints, usage and balance are all in one console.",
};

/** The sign-up brand panel, shared by create-account and the email-verification screens. */
export const SIGNUP_PANEL: AuthPanel = {
  heading: "Start with free trial credit.",
  steps: [
    { title: "Sign up and activate", detail: "Activation adds free trial credit to your account." },
    { title: "Top up in rupees", detail: "Choose a package and pay by bank transfer or pay order." },
    { title: "Deploy and call", detail: "Launch a private endpoint and point your existing code at it." },
  ],
  note: "TMC verifies payments, usually within 24 hours.",
};

function TapLogo({ height }: { height: number }) {
  return (
    <Link component={RouterLink} to="/" aria-label="TAP home" sx={{ display: "inline-flex" }}>
      <Box component="img" src="/tap-logo-white.svg" alt="TAP, TMC Agent Platform" sx={{ height, display: "block" }} />
    </Link>
  );
}

function PanelCopy({ panel }: { panel: AuthPanel }) {
  const last = (panel.steps?.length ?? 0) - 1;
  return (
    <Box sx={{ position: "relative", display: "flex", flexDirection: "column", gap: 2, mt: 11, maxWidth: 460 }}>
      <Typography
        component="h2"
        sx={{
          fontFamily: (t) => t.typography.h1.fontFamily,
          fontSize: 44,
          lineHeight: 1.05,
          letterSpacing: "-0.025em",
          fontWeight: 800,
          color: "#fff",
          textWrap: "balance",
        }}
      >
        {panel.heading}
      </Typography>
      {panel.line && <Typography sx={{ fontSize: 18, lineHeight: 1.55, color: "#E6E7E8", textWrap: "pretty" }}>{panel.line}</Typography>}
      {panel.steps && (
        <Box component="ol" sx={{ listStyle: "none", m: "8px 0 0", p: 0, display: "flex", flexDirection: "column", gap: 1.75 }}>
          {panel.steps.map((s, i) => (
            <Box component="li" key={s.title} sx={{ display: "grid", gridTemplateColumns: "28px minmax(0,1fr)", gap: 1.5, alignItems: "start" }}>
              <Box
                aria-hidden
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 13,
                  fontWeight: 700,
                  bgcolor: i === last ? "#8AC441" : "rgba(255,255,255,0.12)",
                  color: i === last ? INK : "#fff",
                }}
              >
                {i + 1}
              </Box>
              <Box>
                <Box sx={{ fontSize: 16, fontWeight: 600, color: "#fff", lineHeight: "28px" }}>{s.title}</Box>
                <Box sx={{ fontSize: 14, lineHeight: 1.5, color: "#B3B2B3" }}>{s.detail}</Box>
              </Box>
            </Box>
          ))}
        </Box>
      )}
      {panel.note && <Typography sx={{ mt: 0.5, fontSize: 14, lineHeight: 1.5, color: "#B3B2B3" }}>{panel.note}</Typography>}
    </Box>
  );
}

export function AuthLayout({ panel, children }: { panel: AuthPanel; children: ReactNode }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,46fr) minmax(0,54fr)" }, minHeight: "100vh" }}>
      {/* Dark brand panel — desktop only. A display:none grid item takes no column, so the form sits in column 2. */}
      <Box
        sx={{
          position: "relative",
          overflow: "hidden",
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          p: "40px 56px 48px",
          color: "#fff",
          backgroundColor: INK,
          backgroundImage: "url(/hall-panel.jpg)",
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          backgroundRepeat: "no-repeat",
          "&::before": {
            content: '""',
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg,rgba(36,36,36,0.95) 0%,rgba(36,36,36,0.9) 50%,rgba(36,36,36,0.4) 76%,rgba(36,36,36,0.15) 100%)",
          },
        }}
      >
        <Box sx={{ position: "relative" }}>
          <TapLogo height={30} />
        </Box>
        <PanelCopy panel={panel} />
      </Box>

      {/* Mobile dark top bar with "Back to website". */}
      <Box sx={{ display: { xs: "flex", md: "none" }, alignItems: "center", justifyContent: "space-between", px: 2.5, py: 1.5, bgcolor: INK }}>
        <TapLogo height={24} />
        <Link component={RouterLink} to="/" underline="hover" sx={{ color: "#fff", fontSize: 14, fontWeight: 600 }}>
          Back to website
        </Link>
      </Box>

      {/* Form column. */}
      <Box sx={{ display: "flex", flexDirection: "column", justifyContent: "center", px: { xs: 3, md: 4 }, py: { xs: 6, md: 7 }, bgcolor: "background.paper" }}>
        <Box sx={{ width: "100%", maxWidth: 400, mx: "auto" }}>{children}</Box>
      </Box>
    </Box>
  );
}

/** Page heading inside the form column: 32px Red Hat Display title with an optional supporting line. */
export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 3 }}>
      <Typography
        component="h1"
        sx={{ fontFamily: (t) => t.typography.h1.fontFamily, fontSize: 32, lineHeight: 1.15, letterSpacing: "-0.02em", fontWeight: 700, color: "text.primary" }}
      >
        {title}
      </Typography>
      {children && <Typography sx={{ fontSize: 16, lineHeight: 1.5, color: "text.secondary" }}>{children}</Typography>}
    </Box>
  );
}

/** A password field with the show/hide eye button (44x44, fixed "Show password" label, aria-pressed). */
export function PasswordField(props: TextFieldProps) {
  const [shown, setShown] = useState(false);
  const inputSlot = (props.slotProps?.input ?? {}) as Record<string, unknown>;
  return (
    <TextField
      {...props}
      type={shown ? "text" : "password"}
      slotProps={{
        ...props.slotProps,
        input: {
          ...inputSlot,
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                onClick={() => setShown((s) => !s)}
                aria-label="Show password"
                aria-pressed={shown}
                edge="end"
                sx={{ width: 44, height: 44 }}
              >
                {shown ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
