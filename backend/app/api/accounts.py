"""Accounts: changing your own password, organisation admins managing their users and projects, and
platform operators (TMC) creating customer organisations.

Passwords chosen by someone else (a new user, a reset) are generated, shown once, and must be changed at
the next sign-in. Changing a password signs out every other session of that user.
"""

import csv
import io
import re
import secrets
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit, passwords
from app.api.auth import user_view
from app.db import now
from app.deps import DB, CurrentUser, OrgAdmin, PlatformAdmin
from app.models import AuditEvent, Organization, Project, Resource, User
from app.security import hash_password, issue_token, verify_password
from app.services import capacity

router = APIRouter(tags=["accounts"])

LOGIN = re.compile(r"^([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|[a-z0-9][a-z0-9._-]{2,63})$")
SLUG = re.compile(r"^[a-z0-9]([-a-z0-9]{0,30}[a-z0-9])?$")


def temporary_password() -> str:
    return secrets.token_urlsafe(12)


def validate_login(value: str) -> str:
    login = value.strip().lower()
    if not LOGIN.match(login):
        raise HTTPException(400, "Use an email address, or a username of 3–64 lowercase letters, numbers, . _ -")
    return login


def namespace_for(prefix: str, org_slug: str, project: str) -> str:
    """Kubernetes namespace for a project: readable, unique, and within the 63-character limit."""
    base = f"{prefix}{org_slug}-{project}"[:56].rstrip("-")
    return f"{base}-{secrets.token_hex(3)}"


def _login_taken(db: Session, login: str) -> bool:
    return db.scalar(select(func.count()).select_from(User).where(func.lower(User.email) == login)) > 0


def _new_user(db: Session, org: Organization, login: str, name: str, role: str,
              allocation_paisa: int | None = None) -> tuple[User, str]:
    if _login_taken(db, login):
        raise HTTPException(409, f"{login} is already in use.")
    password = temporary_password()
    # An allocation (spend budget) only applies to members; admins/owners are never capped.
    allocation = allocation_paisa if role == "member" else None
    user = User(organization_id=org.id, email=login, name=name.strip(), role=role,
                password_hash=hash_password(password), must_change_password=True, allocation_paisa=allocation)
    db.add(user)
    return user, password


# Your own account

class PasswordChange(BaseModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(max_length=256)


@router.post("/me/password")
def change_password(body: PasswordChange, request: Request, user: CurrentUser, db: DB) -> dict:
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Your current password is incorrect.")
    passwords.check(body.new_password, login=user.email, organization=user.organization.name)
    if body.new_password == body.current_password:
        raise HTTPException(400, "Choose a password different from the current one.")
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    user.password_changed_at = now()
    audit.record(db, request, user, "user.change_password", user.email)
    db.commit()
    settings = request.app.state.settings
    token = issue_token(settings.secret_key, user.id, user.organization_id, settings.jwt_lifetime_minutes)
    return {"access_token": token, "token_type": "bearer", "expires_in": settings.jwt_lifetime_minutes * 60,
            "user": user_view(user)}


# Organisation admins: users

class NewUser(BaseModel):
    email: str = Field(max_length=254, description="email address or username")
    name: str = Field(min_length=1, max_length=120)
    role: str = Field("member", pattern="^(admin|member)$")
    # Optional spend allocation for a member, in paisa. None = no cap (full organisation balance).
    allocation_paisa: int | None = Field(default=None, ge=0, le=10_000_000_000)


class RoleChange(BaseModel):
    role: str = Field(pattern="^(admin|member)$")


class Allocation(BaseModel):
    allocation_paisa: int | None = Field(default=None, ge=0, le=10_000_000_000)


def _org_user(db: Session, admin: User, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None or user.organization_id != admin.organization_id:
        raise HTTPException(404, "User not found")
    return user


def _admins(db: Session, org_id: str) -> int:
    return db.scalar(select(func.count()).select_from(User).where(User.organization_id == org_id,
                                                                    User.role == "admin"))


@router.get("/org/users")
def list_users(admin: OrgAdmin, db: DB) -> list[dict]:
    rows = db.scalars(select(User).where(User.organization_id == admin.organization_id).order_by(User.created_at))
    return [{"id": u.id, "email": u.email, "name": u.name, "role": u.role, "created_at": u.created_at,
             "must_change_password": u.must_change_password, "is_finance": u.is_payment_reviewer,
             "allocation_paisa": u.allocation_paisa} for u in rows]


@router.post("/org/users", status_code=201)
def create_user(body: NewUser, request: Request, admin: OrgAdmin, db: DB) -> dict:
    user, password = _new_user(db, admin.organization, validate_login(body.email), body.name, body.role,
                               body.allocation_paisa)
    audit.record(db, request, admin, "user.create", user.email, role=user.role,
                 allocation_paisa=user.allocation_paisa)
    db.commit()
    return {"id": user.id, "email": user.email, "name": user.name, "role": user.role,
            "allocation_paisa": user.allocation_paisa, "temporary_password": password}


@router.patch("/org/users/{user_id}")
def change_role(user_id: str, body: RoleChange, request: Request, admin: OrgAdmin, db: DB) -> dict:
    user = _org_user(db, admin, user_id)
    if user.role == "admin" and body.role != "admin" and _admins(db, admin.organization_id) == 1:
        raise HTTPException(409, "An organisation needs at least one admin.")
    previous, user.role = user.role, body.role
    # An admin is never capped; promoting a member to admin clears any allocation they had.
    if user.role == "admin":
        user.allocation_paisa = None
    audit.record(db, request, admin, "user.change_role", user.email, previous=previous, role=user.role)
    db.commit()
    return {"id": user.id, "role": user.role, "allocation_paisa": user.allocation_paisa}


@router.patch("/org/users/{user_id}/allocation")
def set_allocation(user_id: str, body: Allocation, request: Request, admin: OrgAdmin, db: DB) -> dict:
    """Set or clear a member's spend allocation (budget). None lifts the cap. Admins cannot be capped."""
    user = _org_user(db, admin, user_id)
    if user.role != "member":
        raise HTTPException(409, "Only members can have a spend allocation.")
    user.allocation_paisa = body.allocation_paisa
    audit.record(db, request, admin, "user.set_allocation", user.email, allocation_paisa=body.allocation_paisa)
    db.commit()
    return {"id": user.id, "allocation_paisa": user.allocation_paisa}


class FinanceFlag(BaseModel):
    is_finance: bool


@router.patch("/org/users/{user_id}/finance")
def set_finance(user_id: str, body: FinanceFlag, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    """Add or remove a user from the TMC finance team (the payment-verification queue). Platform-admin only,
    and only for users in the operator's own (TMC) organisation — finance reviewers are TMC staff."""
    user = db.get(User, user_id)
    if user is None or user.organization_id != operator.organization_id:
        raise HTTPException(404, "User not found")
    user.is_payment_reviewer = body.is_finance
    audit.record(db, request, operator, "user.set_finance", user.email, is_finance=body.is_finance)
    db.commit()
    return {"id": user.id, "is_finance": user.is_payment_reviewer}


@router.post("/org/users/{user_id}/reset-password")
def reset_password(user_id: str, request: Request, admin: OrgAdmin, db: DB) -> dict:
    user = _org_user(db, admin, user_id)
    password = temporary_password()
    user.password_hash = hash_password(password)
    user.must_change_password = True
    user.password_changed_at = now()  # signs the user out everywhere
    audit.record(db, request, admin, "user.reset_password", user.email)
    db.commit()
    return {"id": user.id, "temporary_password": password}


@router.delete("/org/users/{user_id}", status_code=204)
def delete_user(user_id: str, request: Request, admin: OrgAdmin, db: DB) -> Response:
    user = _org_user(db, admin, user_id)
    if user.id == admin.id:
        raise HTTPException(409, "You cannot remove yourself.")
    audit.record(db, request, admin, "user.delete", user.email)
    db.delete(user)
    db.commit()
    return Response(status_code=204)


# Organisation admins: projects

class NewProject(BaseModel):
    name: str = Field(max_length=31)


@router.post("/projects", status_code=201)
def create_project(body: NewProject, request: Request, admin: OrgAdmin, db: DB) -> dict:
    name = body.name.strip().lower()
    if not SLUG.match(name):
        raise HTTPException(400, "Use 1–32 lowercase letters, numbers and dashes.")
    exists = select(func.count()).select_from(Project).where(Project.organization_id == admin.organization_id,
                                                               Project.name == name)
    if db.scalar(exists):
        raise HTTPException(409, f"A project named {name} already exists.")
    prefix = request.app.state.settings.namespace_prefix
    project = Project(organization_id=admin.organization_id, name=name,
                      namespace=namespace_for(prefix, admin.organization.slug, name))
    db.add(project)
    audit.record(db, request, admin, "project.create", name)
    db.commit()
    return {"id": project.id, "name": project.name, "created_at": project.created_at}


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, request: Request, admin: OrgAdmin, db: DB) -> Response:
    project = db.get(Project, project_id)
    if project is None or project.organization_id != admin.organization_id:
        raise HTTPException(404, "Project not found")
    live = select(func.count()).select_from(Resource).where(Resource.project_id == project.id,
                                                             Resource.deleted_at.is_(None))
    if db.scalar(live):
        raise HTTPException(409, "Delete the project's VMs, databases and model endpoints first.")
    remaining = select(func.count()).select_from(Project).where(Project.organization_id == admin.organization_id)
    if db.scalar(remaining) == 1:
        raise HTTPException(409, "An organisation needs at least one project.")
    audit.record(db, request, admin, "project.delete", project.name)
    db.delete(project)
    db.commit()
    return Response(status_code=204)


# Platform operators: customer organisations

class NewOrganization(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(max_length=32)
    admin_email: str = Field(max_length=254, description="email address or username of the first admin")
    admin_name: str = Field(min_length=1, max_length=120)
    project: str = Field(max_length=31)


@router.get("/admin/organizations")
def list_organizations(operator: PlatformAdmin, db: DB) -> list[dict]:
    users = dict(db.execute(select(User.organization_id, func.count()).group_by(User.organization_id)).all())
    projects = dict(db.execute(select(Project.organization_id, func.count()).group_by(Project.organization_id)).all())
    live = dict(db.execute(
        select(Project.organization_id, func.count())
        .join(Resource, Resource.project_id == Project.id)
        .where(Resource.deleted_at.is_(None))
        .group_by(Project.organization_id)
    ).all())
    return [
        {"id": o.id, "name": o.name, "slug": o.slug, "created_at": o.created_at,
         "customer_id": o.customer_id, "account_type": o.account_type,
         "activation_status": o.activation_status, "balance_paisa": o.balance_cache_paisa or 0,
         "users": users.get(o.id, 0), "projects": projects.get(o.id, 0), "resources": live.get(o.id, 0)}
        for o in db.scalars(select(Organization).order_by(Organization.created_at))
    ]


@router.post("/admin/organizations", status_code=201)
def create_organization(body: NewOrganization, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    slug, project_name = body.slug.strip().lower(), body.project.strip().lower()
    if not SLUG.match(slug) or not SLUG.match(project_name):
        raise HTTPException(400, "Short name and project: 1–32 lowercase letters, numbers and dashes.")
    if db.scalar(select(func.count()).select_from(Organization).where(Organization.slug == slug)):
        raise HTTPException(409, f"An organisation with the short name {slug} already exists.")
    org = Organization(name=body.name.strip(), slug=slug)
    db.add(org)
    db.flush()
    admin, password = _new_user(db, org, validate_login(body.admin_email), body.admin_name, "admin")
    prefix = request.app.state.settings.namespace_prefix
    project = Project(organization_id=org.id, name=project_name, namespace=namespace_for(prefix, slug, project_name))
    db.add(project)
    audit.record(db, request, operator, "organization.create", org.name, organization_id=org.id,
                 slug=org.slug, admin=admin.email)
    db.commit()
    return {"id": org.id, "name": org.name, "slug": org.slug, "project": project.name,
            "admin": {"email": admin.email, "temporary_password": password}}


@router.get("/admin/capacity")
def platform_capacity(request: Request, operator: PlatformAdmin, db: DB) -> dict:
    """How much of TAP's ceiling is handed out, across all tenants."""
    return capacity(db, request.app.state.platform)



# Audit trail

def _audit_query(organization_id: str | None, action: str | None, actor: str | None,
                 before: int | None = None):
    """Audit events newest first, narrowed by the optional filters. `action` matches by prefix so
    "user" catches user.create, user.delete, …; `actor` is a case-insensitive substring of the login."""
    q = select(AuditEvent).order_by(AuditEvent.id.desc())
    if organization_id is not None:
        q = q.where(AuditEvent.organization_id == organization_id)
    if action:
        q = q.where(AuditEvent.action.like(f"{action}%"))
    if actor:
        q = q.where(AuditEvent.actor.ilike(f"%{actor}%"))
    if before:
        q = q.where(AuditEvent.id < before)
    return q


def _events(db: Session, organization_id: str | None, limit: int, before: int | None,
            action: str | None = None, actor: str | None = None) -> list[dict]:
    q = _audit_query(organization_id, action, actor, before).limit(min(max(limit, 1), 500))
    return [audit.view(e) for e in db.scalars(q)]


def _audit_csv(db: Session, organization_id: str | None, action: str | None, actor: str | None) -> Response:
    """The same filtered trail as a CSV download, capped so one request cannot stream the whole table."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["at_utc", "actor", "action", "target", "entity", "entity_id",
                     "from_status", "to_status", "ip", "detail"])
    for e in db.scalars(_audit_query(organization_id, action, actor).limit(10_000)):
        writer.writerow([
            datetime.fromtimestamp(e.created_at, UTC).isoformat(timespec="seconds"),
            e.actor, e.action, e.target, e.entity, e.entity_id, e.from_status, e.to_status, e.ip,
            "; ".join(f"{k}={v}" for k, v in (e.detail or {}).items()),
        ])
    return Response(content=buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=audit.csv"})


@router.get("/org/audit")
def org_audit(admin: OrgAdmin, db: DB, limit: int = 100, before: int | None = None,
              action: str | None = None, actor: str | None = None) -> list[dict]:
    """Your organisation's activity, newest first. Page with `before` = the last id you saw;
    narrow with `action` (prefix) and `actor` (substring)."""
    return _events(db, admin.organization_id, limit, before, action, actor)


@router.get("/org/audit.csv")
def org_audit_csv(admin: OrgAdmin, db: DB, action: str | None = None, actor: str | None = None) -> Response:
    """Your organisation's filtered activity as a CSV download."""
    return _audit_csv(db, admin.organization_id, action, actor)


@router.get("/admin/audit")
def platform_audit(operator: PlatformAdmin, db: DB, limit: int = 100, before: int | None = None,
                   action: str | None = None, actor: str | None = None) -> list[dict]:
    """Activity across every organisation, including failed sign-ins for unknown logins."""
    return _events(db, None, limit, before, action, actor)


@router.get("/admin/audit.csv")
def platform_audit_csv(operator: PlatformAdmin, db: DB, action: str | None = None,
                       actor: str | None = None) -> Response:
    """Platform-wide filtered activity as a CSV download."""
    return _audit_csv(db, None, action, actor)
