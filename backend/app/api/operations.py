import time

from fastapi import APIRouter, Query

from app.api.resources import PlatformDep, operation_view, refresh, resource_view
from app.deps import DB, CurrentUser, OwnedProject, owned_operation
from app.metering import period_start, usage

router = APIRouter(tags=["operations"])


@router.get("/operations/{operation_id}")
def get_operation(operation_id: str, user: CurrentUser, db: DB, platform: PlatformDep) -> dict:
    """The poll target: reads live status, persists it, and advances the operation."""
    operation, resource = owned_operation(db, user, operation_id)
    if operation.status == "running":
        refresh(db, platform, resource)
        db.refresh(operation)
    return {**operation_view(operation), "resource": resource_view(db, platform, resource)}


@router.get("/projects/{project}/usage")
def get_usage(
    project: OwnedProject, db: DB, platform: PlatformDep,
    start: float | None = Query(None, description="Unix time; default the start of this month (UTC)"),
    end: float | None = Query(None, description="Unix time; default now"),
) -> dict:
    return usage(db, platform.catalog, project.id, start or period_start(), end or time.time())
