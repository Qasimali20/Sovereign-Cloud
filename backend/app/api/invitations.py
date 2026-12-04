"""Team invitations: an organisation's owner or admin invites a colleague by email; the colleague follows
a link, sets a name and password, and joins the same organisation — and therefore the same Customer ID,
balance and invoices — rather than opening a separate account.

The invite link carries a stateless-looking random token stored on the invitation row (so it can be revoked
and resent). Accepting is public (the colleague has no account yet) and, because they arrived through the
emailed link, their email is marked verified. Invitation delivery goes through the same pluggable provider as
email verification; the "stub" provider returns the link so the flow works in development.
"""

import time

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit, passwords, verification
from app.api.accounts import validate_login
from app.api.auth import user_view
from app.db import new_id
from app.deps import DB, OrgAdmin
from app.models import Invitation, Organization, User
from app.security import hash_password, issue_token

router = APIRouter(tags=["invitations"])


class NewInvitation(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    role: str = Field("member", pattern="^(admin|member)$")


class AcceptInvitation(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=1, max_length=256)


def _settings(request: Request):
    return request.app.state.settings


def _status(inv: Invitation) -> str:
    if inv.accepted_at is not None:
        return "accepted"
    return "expired" if inv.expires_at < time.time() else "pending"


def _admin_view(inv: Invitation, link: str | None = None) -> dict:
    view = {"id": inv.id, "email": inv.email, "role": inv.role, "created_at": inv.created_at,
            "expires_at": inv.expires_at, "accepted_at": inv.accepted_at, "status": _status(inv)}
    if link:
        view["invitation_link"] = link  # present only with the dev "stub" email provider
    return view


def _user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def _pending(db: Session, org_id: str, email: str) -> Invitation | None:
    return db.scalar(select(Invitation).where(
        Invitation.organization_id == org_id, func.lower(Invitation.email) == email.lower(),
        Invitation.accepted_at.is_(None)))


@router.get("/org/invitations")
def list_invitations(admin: OrgAdmin, db: DB) -> list[dict]:
    rows = db.scalars(select(Invitation).where(Invitation.organization_id == admin.organization_id)
                      .order_by(Invitation.created_at.desc()))
    return [_admin_view(inv) for inv in rows]


@router.post("/org/invitations", status_code=201)
def invite(body: NewInvitation, request: Request, admin: OrgAdmin, db: DB) -> dict:
    email = validate_login(body.email)
    if "@" not in email:
        raise HTTPException(400, "Enter the colleague's work email address.")
    if _user_by_email(db, email) is not None:
        raise HTTPException(409, "Someone with that email already has an account.")

    settings = _settings(request)
    inv = _pending(db, admin.organization_id, email)
    if inv is None:
        inv = Invitation(organization_id=admin.organization_id, email=email, role=body.role)
        db.add(inv)
    else:
        inv.role = body.role  # re-inviting refreshes the pending invite rather than making a duplicate
    inv.token = new_id()
    inv.created_at = time.time()
    inv.expires_at = time.time() + settings.invitation_ttl_days * 86400
    db.flush()
    org = db.get(Organization, admin.organization_id)
    link = verification.send_invitation(settings.email_provider, settings.public_base_url, email, inv.token,
                                        org.company_name or org.name)
    audit.record(db, request, admin, "invitation.create", email, role=inv.role)
    db.commit()
    return _admin_view(inv, link)


@router.post("/org/invitations/{invitation_id}/resend")
def resend(invitation_id: str, request: Request, admin: OrgAdmin, db: DB) -> dict:
    inv = db.get(Invitation, invitation_id)
    if inv is None or inv.organization_id != admin.organization_id:
        raise HTTPException(404, "Invitation not found")
    if inv.accepted_at is not None:
        raise HTTPException(409, "That invitation has already been accepted.")
    settings = _settings(request)
    inv.token = new_id()
    inv.created_at = time.time()
    inv.expires_at = time.time() + settings.invitation_ttl_days * 86400
    db.flush()
    org = db.get(Organization, admin.organization_id)
    link = verification.send_invitation(settings.email_provider, settings.public_base_url, inv.email, inv.token,
                                        org.company_name or org.name)
    audit.record(db, request, admin, "invitation.resend", inv.email)
    db.commit()
    return _admin_view(inv, link)


@router.delete("/org/invitations/{invitation_id}", status_code=204)
def revoke(invitation_id: str, request: Request, admin: OrgAdmin, db: DB):
    inv = db.get(Invitation, invitation_id)
    if inv is None or inv.organization_id != admin.organization_id:
        raise HTTPException(404, "Invitation not found")
    if inv.accepted_at is not None:
        raise HTTPException(409, "That invitation has already been accepted.")
    db.delete(inv)
    audit.record(db, request, admin, "invitation.revoke", inv.email)
    db.commit()


def _open_invite(db: Session, token: str) -> Invitation:
    inv = db.scalar(select(Invitation).where(Invitation.token == token))
    if inv is None or inv.accepted_at is not None or inv.expires_at < time.time():
        raise HTTPException(400, "This invitation link is invalid or has expired. Ask for a new one.")
    return inv


@router.get("/invitations/{token}")
def view_invitation(token: str, db: DB) -> dict:
    """Public: what the accept page shows before the colleague sets a password."""
    inv = _open_invite(db, token)
    org = db.get(Organization, inv.organization_id)
    return {"email": inv.email, "role": inv.role, "organization": org.company_name or org.name}


@router.post("/invitations/{token}/accept")
def accept(token: str, body: AcceptInvitation, request: Request, db: DB) -> dict:
    inv = _open_invite(db, token)
    if _user_by_email(db, inv.email) is not None:
        raise HTTPException(409, "That email already has an account. Sign in instead.")
    org = db.get(Organization, inv.organization_id)
    passwords.check(body.password, login=inv.email, organization=org.company_name or org.name)

    user = User(organization_id=org.id, email=inv.email, name=body.name.strip(),
                password_hash=hash_password(body.password), role=inv.role, org_role="member",
                email_verified=True)
    db.add(user)
    inv.accepted_at = time.time()
    db.flush()
    audit.record(db, request, user, "invitation.accept", user.email, role=user.role)
    db.commit()

    settings = _settings(request)
    jwt = issue_token(settings.secret_key, user.id, user.organization_id, settings.jwt_lifetime_minutes)
    return {"access_token": jwt, "token_type": "bearer", "expires_in": settings.jwt_lifetime_minutes * 60,
            "user": user_view(user)}
