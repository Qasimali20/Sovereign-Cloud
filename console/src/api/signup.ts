// Self-service signup and email verification. Mirrors backend/app/api/signup.py. Public (no token yet), so
// these are plain api() calls like the login page, not cached queries.

import { api } from "./client";
import type { LoginResponse } from "./types";

export interface SignupBody {
  account_type: "business" | "individual";
  name: string;
  company_name?: string;
  department?: string;
  email: string;
  phone?: string;
  password: string;
}

export interface SignupResult {
  customer_id: string;
  email: string;
  verification_sent: boolean;
  /** Present only with the dev "stub" email provider; a real provider emails the link instead. */
  verification_link: string | null;
}

export function signup(body: SignupBody): Promise<SignupResult> {
  return api<SignupResult>("POST", "/signup", body);
}

export function verifyEmail(token: string): Promise<LoginResponse> {
  return api<LoginResponse>("POST", "/verify-email", { token });
}

export interface ForgotResult {
  reset_requested: boolean;
  /** Present only with the dev "stub" email provider; a real provider emails the link instead. */
  reset_link: string | null;
}

export function forgotPassword(email: string): Promise<ForgotResult> {
  return api<ForgotResult>("POST", "/auth/forgot-password", { email });
}

export function resetPassword(token: string, password: string): Promise<LoginResponse> {
  return api<LoginResponse>("POST", "/auth/reset-password", { token, password });
}

/** The verification token out of a link, whichever host it points at (the dev stub uses the API base URL). */
export function tokenFromLink(link: string): string {
  return link.split("token=", 2)[1] ?? "";
}
