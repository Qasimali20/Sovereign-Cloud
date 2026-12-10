import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { ApiError, planStore, tokenStore } from "../api/client";
import { type SignupResult, signup, tokenFromLink, verifyEmail } from "../api/signup";
import { AuthError, AuthHead, AuthShell, MailIcon, PasswordField, SIGNUP_PANEL } from "../auth/AuthRef";
import { rupeesWhole } from "../format";
import { findPackage } from "../pricing";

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
    <AuthShell panel={SIGNUP_PANEL}>
      <AuthHead title="Check your email">
        We sent a verification link to <strong style={{ fontWeight: 600, color: "#242424" }}>{result.email}</strong>. Open it to verify your email
        address.
      </AuthHead>
      {error && <AuthError>{error}</AuthError>}
      <div className="sent">
        <MailIcon />
        <p>
          <strong>Next: activate your account</strong>
          Once your email is verified, sign in and activate your account to get your free trial credit. Your Customer ID is {result.customer_id}.
        </p>
      </div>
      {token && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button type="button" className="btn btn-green btn-full" onClick={verifyNow} disabled={busy}>
            {busy ? "Verifying…" : "Verify email & continue"}
          </button>
          <p className="hint">Development mode: email delivery is stubbed, so you can verify directly here.</p>
        </div>
      )}
      <div className="afoot">
        <span>
          Already verified? <a className="alink" href="/login">Sign in</a>
        </span>
        <span>
          Wrong email? <a className="alink" href="/signup">Sign up again</a>
        </span>
      </div>
    </AuthShell>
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
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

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

  if (done) return <VerifyStep result={done} />;

  const biz = type === "business";

  return (
    <AuthShell panel={SIGNUP_PANEL}>
      <AuthHead title="Create your TAP account">
        Already have an account? <a className="alink" href="/login">Sign in</a>
      </AuthHead>
      <form onSubmit={submit} noValidate style={{ display: "contents" }}>
        {error && <AuthError>{error}</AuthError>}
        {pkg && (
          <div className="pkg" role="note" aria-label="Your chosen package">
            <div>
              <span className="k">Your package</span>
              <span className="v">{pkg.name}</span>
              <span className="s">
                {rupeesWhole(pkg.pay)} · {pkg.bonusPct > 0 ? `+${pkg.bonusPct}% bonus credit` : "no bonus"}
              </span>
            </div>
            <a href="/pricing">Change</a>
          </div>
        )}
        <div className="seg" role="group" aria-label="Account type">
          <button type="button" className={biz ? "on" : ""} aria-pressed={biz} onClick={() => setType("business")}>
            Business
          </button>
          <button type="button" className={biz ? "" : "on"} aria-pressed={!biz} onClick={() => setType("individual")}>
            Individual
          </button>
        </div>
        <div className="fields">
          <div className="fld">
            <label htmlFor="su-name">Full name</label>
            <input className="inp" id="su-name" type="text" autoComplete="name" value={form.name} onChange={set("name")} required />
          </div>
          {biz && (
            <>
              <div className="fld">
                <label htmlFor="su-co">Company name</label>
                <input className="inp" id="su-co" type="text" autoComplete="organization" value={form.company_name} onChange={set("company_name")} required />
              </div>
              <div className="fld">
                <label htmlFor="su-role">
                  Department or job title <span className="opt">(optional)</span>
                </label>
                <input className="inp" id="su-role" type="text" autoComplete="organization-title" value={form.department} onChange={set("department")} />
              </div>
            </>
          )}
          <div className="fld">
            <label htmlFor="su-email">Work email</label>
            <input
              className="inp"
              id="su-email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="su-email-hint"
              value={form.email}
              onChange={set("email")}
              required
            />
            {!biz && (
              <p className="hint" id="su-email-hint">
                Use the email you'll sign in with.
              </p>
            )}
          </div>
          <div className="fld">
            <label htmlFor="su-mob">
              Mobile number <span className="opt">(optional)</span>
            </label>
            <div className={phoneError ? "pre bad" : "pre"}>
              <span aria-hidden="true">+92</span>
              <input
                id="su-mob"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="3XX XXXXXXX"
                aria-label="Mobile number, optional, after the +92 country code"
                value={form.phone}
                onChange={(e) => {
                  setPhoneError(false);
                  setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }));
                }}
                onBlur={() => setPhoneError(Boolean(form.phone) && !PHONE_OK.test(form.phone))}
              />
            </div>
            {phoneError && <p className="hint bad">Enter a mobile number like 3XX XXXXXXX.</p>}
          </div>
          <div className="fld">
            <label htmlFor="su-pw">Password</label>
            <PasswordField id="su-pw" autoComplete="new-password" aria-describedby="su-pw-hint" value={form.password} onChange={set("password")} required />
            <p className="hint" id="su-pw-hint">
              At least 10 characters. Avoid common passwords and your username or company name.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button type="submit" className="btn btn-green btn-full" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </button>
          <p className="terms">
            By creating an account, you agree to the <a href="#">Terms of Service</a> and <a href="#">Privacy Policy</a>.
          </p>
        </div>
      </form>
      <div className="afoot">
        <span>
          Want to know more first? <a className="alink" href="/">Explore TAP</a>
        </span>
      </div>
    </AuthShell>
  );
}
