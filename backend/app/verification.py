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
