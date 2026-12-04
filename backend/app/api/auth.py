from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from app import audit
from app.deps import DB, CurrentUser
from app.models import Project, User
from app.security import DUMMY_HASH, issue_token, verify_password

router = APIRouter(tags=["auth"])


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=256)


def user_view(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "email_verified": user.email_verified,
        "is_platform_admin": user.is_platform_admin,
        "is_payment_reviewer": user.is_payment_reviewer,
        "must_change_password": user.must_change_password,
        "organization": {"id": user.organization.id, "name": user.organization.name, "slug": user.organization.slug},
    }


@router.post("/auth/login")
def login(body: LoginRequest, request: Request, db: DB) -> dict:
    settings, throttle = request.app.state.settings, request.app.state.throttle
    email = body.email.strip().lower()
    email_key, ip_key = f"email:{email}", f"ip:{request.client.host if request.client else '-'}"
    wait = throttle.blocked_for(email_key, ip_key)
    if wait:
        raise HTTPException(429, f"Too many failed attempts. Try again in {wait // 60 + 1} min.")
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    # Always run one scrypt check, so timing does not reveal whether the email exists.
    valid = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if not (user and valid):
        throttle.fail(email_key, ip_key)
        audit.record(db, request, user, "auth.login_failed", email, actor_label=email[:254])
        db.commit()
        raise HTTPException(401, "Email or password is incorrect.")
    throttle.reset(email_key)
    audit.record(db, request, user, "auth.login", user.email)
    db.commit()
    token = issue_token(settings.secret_key, user.id, user.organization_id, settings.jwt_lifetime_minutes)
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": settings.jwt_lifetime_minutes * 60,
        "user": user_view(user),
    }


@router.get("/me")
def me(user: CurrentUser) -> dict:
    return user_view(user)


@router.get("/projects")
def projects(user: CurrentUser, db: DB) -> list[dict]:
    rows = db.scalars(
        select(Project).where(Project.organization_id == user.organization_id).order_by(Project.created_at)
    )
    return [{"id": p.id, "name": p.name, "created_at": p.created_at} for p in rows]
