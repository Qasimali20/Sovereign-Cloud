import MarkEmailReadOutlined from "@mui/icons-material/MarkEmailReadOutlined";
import {
  Alert,
  Box,
  Button,
  InputAdornment,
  Link,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, planStore, tokenStore } from "../api/client";
import { type SignupResult, signup, tokenFromLink, verifyEmail } from "../api/signup";
import { AuthHeading, AuthLayout, PasswordField, SIGNUP_PANEL } from "../components/AuthLayout";
import { findPackage } from "../pricing";
import { rupeesWhole } from "../format";

type AccountType = "business" | "individual";

const PHONE_OK = /^3\d{9}$/; // +92 followed by 10 digits starting with 3

/** After signup: confirm the email. In dev the stub provider returns the link, so we offer a one-click
 * "Verify & continue"; in production the customer clicks the link we email them. */
function VerifyStep({ result }: { result: SignupResult }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = result.verification_link ? tokenFromLink(result.verification_link) : "";

  const verifyNow = async () => {
    setBusy(true);
    setError(null);
    try {
      const login = await verifyEmail(token);
      tokenStore.set(login.access_token);
      window.location.assign("/");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not verify. Try again.");
      setBusy(false);
    }
  };

  return (
    <Box sx={{ textAlign: "center" }}>
      <MarkEmailReadOutlined sx={{ fontSize: 44, color: "primary.main" }} />
      <AuthHeading title="Check your email" />
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        We sent a verification link to <b>{result.email}</b>. Your Customer ID is <b>{result.customer_id}</b>.
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>
          {error}
        </Alert>
      )}
      {token ? (
        <>
          <Alert severity="info" sx={{ mb: 2, textAlign: "left" }}>
            Development mode: email delivery is stubbed, so you can verify directly here.
          </Alert>
          <Button variant="contained" fullWidth size="large" disabled={busy} onClick={verifyNow}>
            {busy ? "Verifying…" : "Verify email & continue"}
          </Button>
        </>
      ) : (
        <Typography variant="body2" color="text.secondary">
          Open the link in that email to finish and sign in.
        </Typography>
      )}
    </Box>
  );
}

export function Signup() {
  const [type, setType] = useState<AccountType>("business");
  const [form, setForm] = useState({ name: "", company_name: "", department: "", email: "", phone: "", password: "" });
  const [phoneError, setPhoneError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SignupResult | null>(null);
  const [params] = useSearchParams();
  const plan = params.get("plan");
  const pkg = useMemo(() => findPackage(plan), [plan]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // A visitor who clicked Buy on the pricing page arrives with ?plan=<package>. Remember it so Add credit
  // can pre-select that package once the account is activated.
  useEffect(() => {
    if (plan) planStore.set(plan);
  }, [plan]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (form.phone && !PHONE_OK.test(form.phone)) {
      setPhoneError(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await signup({
        account_type: type,
        name: form.name,
        company_name: type === "business" ? form.company_name : "",
        department: form.department,
        email: form.email,
        phone: form.phone ? `+92${form.phone}` : "",
        password: form.password,
      });
      setDone(result);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cannot reach the console. Try again.");
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthLayout panel={SIGNUP_PANEL}>
        <VerifyStep result={done} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout panel={SIGNUP_PANEL}>
      <AuthHeading title="Create your TAP account">
        Already have an account?{" "}
        <Link component={RouterLink} to="/login" underline="always" sx={{ fontWeight: 600, color: "text.primary" }}>
          Sign in
        </Link>
      </AuthHeading>
      <Box component="form" onSubmit={submit} noValidate>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {pkg && (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 2,
              p: "14px 16px",
              mb: 2.5,
              borderRadius: 3,
              bgcolor: "rgba(138,196,65,0.10)",
              boxShadow: "inset 0 0 0 1px rgba(138,196,65,0.45)",
            }}
          >
            <Box>
              <Box sx={{ fontSize: 12, fontWeight: 600, color: "#3F5F1F" }}>Your package</Box>
              <Box sx={{ fontSize: 16, fontWeight: 600, color: "text.primary" }}>
                {pkg.name} · {rupeesWhole(pkg.pay)} · {pkg.bonusPct > 0 ? `+${pkg.bonusPct}% bonus credit` : "no bonus"}
              </Box>
            </Box>
            <Link component={RouterLink} to="/pricing" underline="always" sx={{ fontSize: 14, fontWeight: 600, color: "text.primary", whiteSpace: "nowrap" }}>
              Change
            </Link>
          </Box>
        )}

        <Stack sx={{ gap: 2.25 }}>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={type}
            onChange={(_, v: AccountType | null) => v && setType(v)}
            aria-label="Account type"
          >
            <ToggleButton value="business">Business</ToggleButton>
            <ToggleButton value="individual">Individual</ToggleButton>
          </ToggleButtonGroup>

          <TextField required label="Full name" autoComplete="name" value={form.name} onChange={set("name")} />
          {type === "business" && (
            <>
              <TextField required label="Company name" autoComplete="organization" value={form.company_name} onChange={set("company_name")} />
              <TextField label="Department or job title (optional)" value={form.department} onChange={set("department")} />
            </>
          )}
          <TextField
            required
            type="email"
            label="Work email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            helperText={type === "individual" ? "Use the email you'll sign in with." : undefined}
            value={form.email}
            onChange={set("email")}
          />
          <TextField
            label="Mobile number (optional)"
            type="tel"
            autoComplete="tel-national"
            placeholder="3XX XXXXXXX"
            value={form.phone}
            error={phoneError}
            helperText={phoneError ? "Enter a mobile number like 3XX XXXXXXX." : undefined}
            onChange={(e) => {
              setPhoneError(false);
              setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }));
            }}
            onBlur={() => setPhoneError(Boolean(form.phone) && !PHONE_OK.test(form.phone))}
            slotProps={{ input: { startAdornment: <InputAdornment position="start">+92</InputAdornment> } }}
          />
          <PasswordField
            required
            label="Password"
            autoComplete="new-password"
            helperText="At least 10 characters. Avoid common passwords and your username or company name."
            value={form.password}
            onChange={set("password")}
          />
          <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </Button>
        </Stack>
      </Box>

      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        By creating an account, you agree to the{" "}
        <Box component="span" sx={{ textDecoration: "underline", textUnderlineOffset: 3 }}>
          Terms of Service
        </Box>{" "}
        and{" "}
        <Box component="span" sx={{ textDecoration: "underline", textUnderlineOffset: 3 }}>
          Privacy Policy
        </Box>
        .
      </Typography>
      <Typography sx={{ mt: 2.5, textAlign: "center" }}>
        <Link component={RouterLink} to="/" underline="hover" variant="body2" color="text.secondary">
          Want to know more first? Explore TAP
        </Link>
      </Typography>
    </AuthLayout>
  );
}
