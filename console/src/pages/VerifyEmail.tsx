import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { ApiError } from "../api/client";
import { verifyEmail } from "../api/signup";
import { AuthError, AuthHead, AuthShell, CheckCircle, SIGNUP_PANEL } from "../auth/AuthRef";

type State = "verifying" | "done" | "error";

export function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>(token ? "verifying" : "error");
  const [error, setError] = useState<string | null>(token ? null : "This verification link is missing its token.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // verify once, even under React's double-invoke in development
    verifyEmail(token)
      .then(() => setState("done"))
      .catch((e) => {
        setError(e instanceof ApiError ? e.message : "This verification link is invalid or has expired.");
        setState("error");
      });
  }, [token]);

  if (state === "verifying") {
    return (
      <AuthShell panel={SIGNUP_PANEL}>
        <AuthHead title="Verifying your email…">Hold on while we confirm your email address.</AuthHead>
      </AuthShell>
    );
  }

  if (state === "error") {
    return (
      <AuthShell panel={SIGNUP_PANEL}>
        <AuthHead title="Verification failed" />
        <AuthError>{error}</AuthError>
        <a href="/signup" className="btn btn-green btn-full">
          Back to sign up
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel={SIGNUP_PANEL}>
      <AuthHead title="Email verified">Your email address is confirmed. Sign in to activate your account and get your free trial credit.</AuthHead>
      <div className="sent" role="status">
        <CheckCircle />
        <p>
          <strong>You're ready to sign in</strong>
          Use the email or username and password you just created.
        </p>
      </div>
      <a href="/login" className="btn btn-green btn-full">
        Sign in
      </a>
      <div className="afoot">
        <span>
          Not sure yet? <a className="alink" href="/">See what TAP does</a>
        </span>
      </div>
    </AuthShell>
  );
}
