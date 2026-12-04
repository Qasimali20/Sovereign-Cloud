"""Self-service signup (spec Stage 2): create the account and nothing else, then verify the email.

Signup creates the organisation and its owner, assigns the permanent Customer ID, and leaves the account at
status "registered" — paid services stay locked until the owner activates (app.api.billing). A default,
empty project is created so the console works before anything is provisioned; it carries no resources and no
charge, and the first-paid-order provisioning reuses it.

Email verification uses a stateless signed token (app.security.issue_purpose_token), delivered through a
provider (app.verification). With the dev "stub" provider the link is logged and returned, so the flow works
without a mail server. Phone OTP, "Continue with Google" and a captcha are out of this version; signups are
rate-limited per hour by client address and by email instead.
"""

import re

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit, ids, passwords, verification
from app.api.accounts import namespace_for, validate_login
from app.api.auth import user_view
from app.db import now
from app.deps import DB
from app.models import Organization, Project, User
from app.security import hash_password, issue_purpose_token, issue_token, read_purpose_token

router = APIRouter(tags=["signup"])

VERIFY_EMAIL = "verify_email"
VERIFY_LIFETIME_MINUTES = 24 * 60
RESET_PASSWORD = "reset_password"
RESET_LIFETIME_MINUTES = 60
_NON_SLUG = re.compile(r"[^a-z0-9]+")


class SignupBody(BaseModel):
    account_type: str = Field("business", pattern="^(business|individual)$")
    name: str = Field(min_length=1, max_length=120)
    company_name: str = Field("", max_length=200)
    department: str = Field("", max_length=120)
    email: str = Field(max_length=254, description="work email address")
    phone: str = Field("", max_length=32)
    password: str = Field(max_length=256)


class VerifyBody(BaseModel):
    token: str = Field(min_length=1, max_length=4096)


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)


class ResetBody(BaseModel):
    token: str = Field(min_length=1, max_length=4096)
    password: str = Field(max_length=256)


def _unique_slug(db: Session, base: str) -> str:
    """A short, URL-safe organisation slug derived from the company name, made unique with a numeric suffix."""
    root = _NON_SLUG.sub("-", base.lower()).strip("-")[:28] or "org"
    candidate, n = root, 1
    while db.scalar(select(func.count()).select_from(Organization).where(Organization.slug == candidate)):
        n += 1
        candidate = f"{root[:24]}-{n}"
    return candidate


def _rate_limit(request: Request, email: str) -> None:
    limiter = request.app.state.signup_limiter
    for key in (f"ip:{audit.client_ip(request)}", f"email:{email}"):
        if limiter.retry_after(key):
            raise HTTPException(429, "Too many signups from here just now. Please try again later.")


@router.post("/signup", status_code=201)
def signup(body: SignupBody, request: Request, db: DB) -> dict:
    email = validate_login(body.email)
    _rate_limit(request, email)
    if body.account_type == "business" and not body.company_name.strip():
        raise HTTPException(400, "Company name is required for a business account.")
    if db.scalar(select(func.count()).select_from(User).where(func.lower(User.email) == email)):
        raise HTTPException(409, f"{email} is already registered. Sign in, or reset your password.")
    passwords.check(body.password, login=email, organization=body.company_name)

    org_name = body.company_name.strip() or body.name.strip()
    org = Organization(
        name=org_name, slug=_unique_slug(db, org_name or email.split("@")[0]),
        account_type=body.account_type, company_name=body.company_name.strip(),
        department=body.department.strip(), activation_status="registered",
        customer_id=ids.next_customer_id(db))
    db.add(org)
    db.flush()
    user = User(organization_id=org.id, email=email, name=body.name.strip(),
                password_hash=hash_password(body.password), role="admin", org_role="owner",
                phone=body.phone.strip())
    db.add(user)
    # An empty default project so the console works before provisioning (no resources, no charge); the
    # first paid order's provisioning reuses it.
    prefix = request.app.state.settings.namespace_prefix
    db.add(Project(organization_id=org.id, name="default",
                   namespace=namespace_for(prefix, org.slug, "default")))
    audit.record(db, request, user, "account.signup", org.customer_id, organization_id=org.id,
                 actor_type="customer", entity="organization", entity_id=org.customer_id)
    db.commit()

    settings = request.app.state.settings
    token = issue_purpose_token(settings.secret_key, user.id, VERIFY_EMAIL, VERIFY_LIFETIME_MINUTES)
    link = verification.send_email_verification(settings.email_provider, settings.public_base_url, email, token)
    return {"customer_id": org.customer_id, "email": email, "verification_sent": True,
            "verification_link": link}  # link is present only with the dev "stub" provider


@router.post("/verify-email")
def verify_email(body: VerifyBody, request: Request, db: DB) -> dict:
    settings = request.app.state.settings
    user_id = read_purpose_token(settings.secret_key, body.token, VERIFY_EMAIL)
    user = db.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(400, "This verification link is invalid or has expired. Request a new one.")
    if not user.email_verified:
        user.email_verified = True
        audit.record(db, request, user, "account.email_verified", user.email)
        db.commit()
    token = issue_token(settings.secret_key, user.id, user.organization_id, settings.jwt_lifetime_minutes)
    return {"access_token": token, "token_type": "bearer",
            "expires_in": settings.jwt_lifetime_minutes * 60, "user": user_view(user)}


@router.post("/auth/forgot-password")
def forgot_password(body: ForgotBody, request: Request, db: DB) -> dict:
    """Start a self-service password reset. Always reports success, whether or not the email is registered,
    so this cannot be used to discover which addresses have accounts. Rate-limited like signup."""
    email = body.email.strip().lower()
    _rate_limit(request, email)
    settings = request.app.state.settings
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    link = None
    if user is not None:
        token = issue_purpose_token(settings.secret_key, user.id, RESET_PASSWORD, RESET_LIFETIME_MINUTES)
        link = verification.send_password_reset(settings.email_provider, settings.public_base_url, email, token)
        audit.record(db, request, user, "account.password_reset_requested", user.email)
        db.commit()
    # `reset_link` is present only with the dev "stub" provider; a real provider emails it and returns None.
    return {"reset_requested": True, "reset_link": link}


@router.post("/auth/reset-password")
def reset_password(body: ResetBody, request: Request, db: DB) -> dict:
    """Complete a reset with a valid token: set the new password and sign out every existing session
    (password_changed_at advances, so tokens issued earlier stop working), then hand back a fresh session."""
    settings = request.app.state.settings
    user_id = read_purpose_token(settings.secret_key, body.token, RESET_PASSWORD)
    user = db.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(400, "This reset link is invalid or has expired. Request a new one.")
    passwords.check(body.password, login=user.email, organization=user.organization.name)
    user.password_hash = hash_password(body.password)
    user.must_change_password = False
    user.password_changed_at = now()
    # A reset also confirms control of the inbox, so an unverified account becomes verified.
    user.email_verified = True
    audit.record(db, request, user, "account.password_reset", user.email)
    db.commit()
    token = issue_token(settings.secret_key, user.id, user.organization_id, settings.jwt_lifetime_minutes)
    return {"access_token": token, "token_type": "bearer",
            "expires_in": settings.jwt_lifetime_minutes * 60, "user": user_view(user)}
