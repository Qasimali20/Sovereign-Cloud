import MarkEmailReadOutlined from "@mui/icons-material/MarkEmailReadOutlined";
import {
  Alert,
  Box,
  Button,
  Link,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import { ApiError, planStore, tokenStore } from "../api/client";
import { type SignupResult, signup, tokenFromLink, verifyEmail } from "../api/signup";
import { TmcLogo } from "../components/Brand";
import { ThemeToggle } from "../components/ThemeToggle";
import { brand } from "../theme";

type AccountType = "business" | "individual";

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
        Get started on TMC Cloud.
      </Typography>
      <Typography sx={{ mt: 2, color: brand.heroMuted, maxWidth: 420 }}>
        Create your account in under two minutes. Activation and payment happen inside the console, after —
        service goes live once we verify your payment.
      </Typography>
    </Box>
  );
}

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
    <Box sx={{ width: "100%", maxWidth: 400, textAlign: "center" }}>
      <MarkEmailReadOutlined sx={{ fontSize: 44, color: brand.green }} />
      <Typography variant="h5" sx={{ mt: 1, mb: 0.5 }}>
        Check your email
      </Typography>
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SignupResult | null>(null);
  const [params] = useSearchParams();
  const plan = params.get("plan");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // A visitor who clicked Buy on the pricing page arrives with ?plan=<package>. Remember it so Add credit
  // can pre-select that package once the account is activated.
  useEffect(() => {
    if (plan) planStore.set(plan);
  }, [plan]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await signup({
        account_type: type,
        name: form.name,
        company_name: type === "business" ? form.company_name : "",
        department: form.department,
        email: form.email,
        phone: form.phone,
        password: form.password,
      });
      setDone(result);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cannot reach the console. Try again.");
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
        {done ? (
          <VerifyStep result={done} />
        ) : (
          <Box component="form" onSubmit={submit} sx={{ width: "100%", maxWidth: 400 }}>
            <Box sx={{ display: { md: "none" }, mb: 3 }}>
              <TmcLogo height={28} />
            </Box>
            <Typography variant="h5" sx={{ mb: 0.5 }}>
              Create your account
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              Already have one?{" "}
              <Link component={RouterLink} to="/login" underline="hover">
                Sign in
              </Link>
              .
            </Typography>
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
            {plan && (
              <Alert severity="success" sx={{ mb: 2 }}>
                Your chosen package is saved. Finish signup and activation, then it’s one click to buy.
              </Alert>
            )}

            <ToggleButtonGroup
              exclusive
              fullWidth
              size="small"
              value={type}
              onChange={(_, v: AccountType | null) => v && setType(v)}
              sx={{ mb: 2 }}
            >
              <ToggleButton value="business">Business</ToggleButton>
              <ToggleButton value="individual">Individual</ToggleButton>
            </ToggleButtonGroup>

            <TextField fullWidth required label="Full name" value={form.name} onChange={set("name")} sx={{ mb: 2 }} />
            {type === "business" && (
              <>
                <TextField fullWidth required label="Company name" value={form.company_name} onChange={set("company_name")} sx={{ mb: 2 }} />
                <TextField fullWidth label="Department or job title (optional)" value={form.department} onChange={set("department")} sx={{ mb: 2 }} />
              </>
            )}
            <TextField
              fullWidth
              required
              type="email"
              label="Work email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={form.email}
              onChange={set("email")}
              sx={{ mb: 2 }}
            />
            <TextField fullWidth label="Mobile number (optional)" value={form.phone} onChange={set("phone")} sx={{ mb: 2 }} />
            <TextField
              fullWidth
              required
              type="password"
              label="Password"
              autoComplete="new-password"
              helperText="At least 10 characters. A short phrase of several words works well."
              value={form.password}
              onChange={set("password")}
              sx={{ mb: 3 }}
            />
            <Button type="submit" variant="contained" fullWidth size="large" disabled={busy}>
              {busy ? "Creating…" : "Create account"}
            </Button>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
