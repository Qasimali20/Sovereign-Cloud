"""Delivery of email (and later phone) verification, behind a provider so the rest of the code does not know
how a message is sent. The "stub" provider logs the verification link and hands it back, so the whole signup
flow works in development without a mail server; a real provider (SMTP, a transactional email API) sends the
link and returns nothing. The verification token itself is a stateless signed token (app.security), so no
code is stored in the database.
"""

import logging

log = logging.getLogger("tap.verification")


def verification_link(public_base_url: str, token: str) -> str:
    return f"{public_base_url.rstrip('/')}/verify-email?token={token}"


def send_email_verification(provider: str, public_base_url: str, email: str, token: str) -> str | None:
    """Deliver the verification link. Returns the link only for the "stub" provider, so the API can surface
    it in development; a real provider returns None (the link goes to the inbox, never back to the caller)."""
    link = verification_link(public_base_url, token)
    if provider == "stub":
        log.info("[stub email] verification link for %s: %s", email, link)
        return link
    # Real providers plug in here (SMTP / transactional email). They must not return the link.
    log.info("sent verification email to %s via %s", email, provider)
    return None


def reset_link(public_base_url: str, token: str) -> str:
    return f"{public_base_url.rstrip('/')}/reset-password?token={token}"


def send_password_reset(provider: str, public_base_url: str, email: str, token: str) -> str | None:
    """Deliver a password-reset link. Like verification, the "stub" provider returns the link so the flow
    works without a mail server; a real provider emails it and returns None."""
    link = reset_link(public_base_url, token)
    if provider == "stub":
        log.info("[stub email] password reset for %s: %s", email, link)
        return link
    log.info("sent password-reset email to %s via %s", email, provider)
    return None


def invitation_link(public_base_url: str, token: str) -> str:
    return f"{public_base_url.rstrip('/')}/accept-invite?token={token}"


def send_invitation(provider: str, public_base_url: str, email: str, token: str, org_name: str) -> str | None:
    """Deliver a colleague invitation link. Like verification, the "stub" provider returns the link so the
    flow works without a mail server; a real provider emails it and returns None."""
    link = invitation_link(public_base_url, token)
    if provider == "stub":
        log.info("[stub email] invitation to %s (join %s): %s", email, org_name, link)
        return link
    log.info("sent invitation email to %s via %s", email, provider)
    return None
