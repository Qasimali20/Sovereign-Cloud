"""Service activation on the first paid order.

When a customer's first top-up is approved, billing.approve calls a ProvisionHook. The real hook here gives
the organisation a default project (if it has none) and a running endpoint for each catalogue model, so when
the customer signs in the service is already live and an API key is waiting. It is injected by the API layer;
tests pass their own no-op or spy, keeping billing substrate-free.
"""

import re
import secrets

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import services
from app.models import Organization, Project, Resource
from app.services import Platform


def _namespace(prefix: str, slug: str) -> str:
    base = f"{prefix}{slug}-default"[:56].rstrip("-")
    return f"{base}-{secrets.token_hex(3)}"


def _endpoint_name(model_id: str) -> str:
    """A valid resource name derived from a model id (which may contain dots): qwen3.6 -> qwen3-6."""
    name = re.sub(r"[^a-z0-9-]+", "-", model_id.lower()).strip("-")[:40]
    return name if name and name[0].isalpha() else f"m-{name}"[:40].rstrip("-")


def _ensure_project(db: Session, platform: Platform, org: Organization) -> Project:
    project = db.scalar(
        select(Project).where(Project.organization_id == org.id).order_by(Project.created_at))
    if project is not None:
        return project
    project = Project(organization_id=org.id, name="default",
                      namespace=_namespace(platform.settings.namespace_prefix, org.slug))
    db.add(project)
    db.flush()
    return project


def default_provision(platform: Platform):
    """Return a ProvisionHook that activates an organisation's service on its first paid order."""

    def provision(db: Session, org: Organization) -> None:
        project = _ensure_project(db, platform, org)
        for model in platform.catalog.enabled_models:
            name = _endpoint_name(model.id)
            already = db.scalar(select(Resource).where(
                Resource.project_id == project.id, Resource.kind == "llm",
                Resource.name == name, Resource.deleted_at.is_(None)))
            if already is not None:
                continue
            try:
                services.create_llm(db, platform, project, name, model.id)
            except HTTPException:
                continue  # a quota or naming limit on one model must not fail the whole approval

    return provision
