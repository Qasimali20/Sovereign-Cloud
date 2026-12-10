// Shared shell + controls for the account screens, reproducing the design team's reference pages
// (TAP-website.zip signin/signup/reset-password/set-password/verify-email/email-verified/accept-invite)
// exactly: the same markup, classes and stylesheet. Unlike the public landing/pricing (static, served in
// an iframe) these are live forms, so they stay React — the pages wire these controls to the backend API.
// The shared stylesheet is injected per-mount (only while an auth screen is shown), so its global rules
// (body/a/.btn/.inp) never leak into the console.

import { useState, type InputHTMLAttributes, type ReactNode } from "react";

import authCss from "./auth-ref.css?raw";

export type AuthPanel = {
  heading: string;
  line?: string;
  steps?: { t: string; d: string }[];
  note?: string;
};

export const SIGNIN_PANEL: AuthPanel = {
  heading: "Sovereign AI, under your control.",
  line: "Welcome back. Your endpoints, usage and balance are all in one console.",
};

export const SIGNUP_PANEL: AuthPanel = {
  heading: "Start with free trial credit.",
  steps: [
    { t: "Sign up and activate", d: "Activation adds free trial credit to your account." },
    { t: "Top up in rupees", d: "Choose a package and pay by bank transfer or pay order." },
    { t: "Deploy and call", d: "Launch a private endpoint and point your existing code at it." },
  ],
  note: "TMC verifies payments, usually within 24 hours.",
};

export const INVITE_PANEL: AuthPanel = {
  heading: "Join your team on TAP.",
  line: "You're joining your company's existing account, so you share the same Customer ID, balance and invoices.",
};

const EyeOn = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EyeOff = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 3l18 18" />
    <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
);

const BackArrow = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M14 8H3M7 4L3 8l4 4" />
  </svg>
);

export const CheckCircle = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#68933F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12.5l2.7 2.7L16 9.8" />
  </svg>
);

export const MailIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#68933F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </svg>
);

/** The reference stylesheet has no error or :disabled rules; add the few we need, in its palette. */
const EXTRA_CSS = `
.aerr{margin:0 0 4px;padding:12px 14px;border-radius:8px;background:#FEF3F2;box-shadow:inset 0 0 0 1px #FDA29B;color:#912018;font-size:14px;line-height:1.5}
.btn:disabled{opacity:.55;cursor:default;transform:none}
.inp.bad,.pre.bad{border-color:#D92D20}
.hint.bad{color:#B42318}
`;

export function AuthShell({ panel, children }: { panel: AuthPanel; children: ReactNode }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: authCss + EXTRA_CSS }} />
      <div style={{ fontFamily: "'Red Hat Text', system-ui, sans-serif", color: "#333333", background: "#FFFFFF", width: "100%" }}>
        <a className="skip" href="#main">Skip to content</a>
        <div className="mbar">
          <a href="/" aria-label="TAP home" style={{ display: "inline-flex", alignItems: "center" }}>
            <img src="/tap-logo-white.svg" alt="TAP, TMC Agent Platform" style={{ height: 22, width: "auto" }} />
          </a>
          <a className="back" href="/">
            <BackArrow />
            Back to website
          </a>
        </div>
        <div className="auth">
          <aside className="apanel" aria-label="About TAP">
            <a href="/" aria-label="TAP home" style={{ display: "inline-flex", alignItems: "center" }}>
              <img src="/tap-logo-white.svg" alt="TAP, TMC Agent Platform" style={{ height: 26, width: "auto" }} />
            </a>
            <div className="pcopy">
              <p className="phead">{panel.heading}</p>
              {panel.line && <p className="pline">{panel.line}</p>}
              {panel.steps && (
                <ol className="psteps">
                  {panel.steps.map((s, i) => (
                    <li key={s.t}>
                      <span className="n" aria-hidden="true">{i + 1}</span>
                      <span>
                        <span className="t">{s.t}</span>
                        <span className="d">{s.d}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {panel.note && <p className="pnote">{panel.note}</p>}
            </div>
          </aside>
          <main className="amain" id="main">
            <div className="aform">{children}</div>
          </main>
        </div>
      </div>
    </>
  );
}

export function AuthHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ahead">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  );
}

export function AuthError({ children }: { children: ReactNode }) {
  return (
    <p className="aerr" role="alert">
      {children}
    </p>
  );
}

type PwProps = InputHTMLAttributes<HTMLInputElement> & { id: string; bad?: boolean };

export function PasswordField({ id, bad, ...props }: PwProps) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw">
      <input className={bad ? "inp bad" : "inp"} id={id} type={shown ? "text" : "password"} {...props} />
      <button
        type="button"
        className="eye"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        aria-controls={id}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? <EyeOff /> : <EyeOn />}
      </button>
    </div>
  );
}
