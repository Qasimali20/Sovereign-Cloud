"""Request dependencies: the caller's identity and the ownership guards.

The guards chain in order: the project exists and belongs to the caller's organisation, the resource
belongs to that project, is of the expected kind and is not deleted. Any failure is a 404, so another
tenant's resources are indistinguishable from ones that do not exist.
"""

from typing import Annotated

from fastapi import Depends, HTTPException, Path, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import kinds
from app.config import Settings
from app.db import get_session
from app.models import Operation, Project, Resource, User
from app.security import decode_token

DB = Annotated[Session, Depends(get_session)]


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


def bearer(request: Request) -> str | None:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    return token.strip() if scheme.lower() == "bearer" and token.strip() else None


def current_user(request: Request, db: DB) -> User:
    token = bearer(request)
    claims = decode_token(request.app.state.settings.secret_key, token) if token else None
    user = db.get(User, claims["sub"]) if claims else None
    if (user is None or user.organization_id != claims["org"]
            or claims.get("iat", 0) < int(user.password_changed_at)):
        raise HTTPException(401, "Sign in again", headers={"WWW-Authenticate": "Bearer"})
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def org_admin(user: CurrentUser) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Only organisation admins can do this.")
    return user


def platform_admin(user: CurrentUser) -> User:
    if not user.is_platform_admin:
        raise HTTPException(403, "Only platform operators can do this.")
    return user


def payment_reviewer(user: CurrentUser) -> User:
    """The TMC finance team: the only staff who may work the payment-verification queue. Platform admins do
    not get the queue by virtue of being admins — a platform admin who should also review payments is given
    the finance role explicitly (so finance and platform administration stay separable)."""
    if not user.is_payment_reviewer:
        raise HTTPException(403, "Only the finance team can do this.")
    return user


OrgAdmin = Annotated[User, Depends(org_admin)]
PlatformAdmin = Annotated[User, Depends(platform_admin)]
PaymentReviewer = Annotated[User, Depends(payment_reviewer)]


def not_found(what: str) -> HTTPException:
    return HTTPException(404, f"{what} not found")


def owned_project(project_id: Annotated[str, Path(alias="project")], user: CurrentUser, db: DB) -> Project:
    project = db.get(Project, project_id)
    if project is None or project.organization_id != user.organization_id:
        raise not_found("Project")
    return project


OwnedProject = Annotated[Project, Depends(owned_project)]


def owned_resource(db: Session, project: Project, resource_id: str, kind: str) -> Resource:
    resource = db.get(Resource, resource_id)
    if resource is None or resource.project_id != project.id or resource.kind != kind or resource.deleted_at:
        raise not_found(kinds.NOT_FOUND[kind])
    return resource


def owned_operation(db: Session, user: User, operation_id: str) -> tuple[Operation, Resource]:
    """Operations are guarded through their resource and its project."""
    row = db.execute(
        select(Operation, Resource, Project)
        .join(Resource, Operation.resource_id == Resource.id)
        .join(Project, Resource.project_id == Project.id)
        .where(Operation.id == operation_id)
    ).first()
    if row is None or row.Project.organization_id != user.organization_id:
        raise not_found("Operation")
    return row.Operation, row.Resource
