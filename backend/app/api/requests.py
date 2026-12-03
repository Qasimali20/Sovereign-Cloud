"""Access requests: a tenant asks for a service that is not self-service yet, and TMC operators follow up."""

import logging

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import audit, notifications
from app.db import now
from app.deps import DB, CurrentUser, PlatformAdmin
from app.models import AccessRequest, Organization

router = APIRouter(tags=["access requests"])
log = logging.getLogger("tap.requests")


class NewRequest(BaseModel):
    service: str = Field(pattern=r"^[a-z0-9-]{1,64}$", description="the catalogue service's short name")
    message: str = Field("", max_length=2000)


def view(r: AccessRequest, organization: str | None = None) -> dict:
    out = {"id": r.id, "service": r.service, "message": r.message, "status": r.status, "requester": r.requester,
           "created_at": r.created_at, "handled_at": r.handled_at}
    if organization is not None:
        out["organization"] = organization
    return out


async def notify(webhook: str, text: str) -> None:
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            (await client.post(webhook, json={"text": text})).raise_for_status()
    except httpx.HTTPError as exc:  # a missed notification must never fail the request itself
        log.warning("access request notification failed: %s", exc)


@router.post("/access-requests", status_code=201)
def create_request(body: NewRequest, request: Request, user: CurrentUser, db: DB, background: BackgroundTasks) -> dict:
    open_already = select(AccessRequest).where(AccessRequest.organization_id == user.organization_id,
                                               AccessRequest.service == body.service,
                                               AccessRequest.status == "open")
    if db.scalar(open_already):
        raise HTTPException(409, "Your organisation already has an open request for this service. We will be in touch.")
    item = AccessRequest(organization_id=user.organization_id, user_id=user.id, requester=user.email,
                         service=body.service, message=body.message.strip())
    db.add(item)
    audit.record(db, request, user, "access_request.create", body.service)
    notifications.notify(db, notifications.platform_admin_ids(db), f"Access request: {body.service}",
                         body=f"{user.organization.name} ({user.email}) asked for {body.service}.", link="/customers")
    db.commit()
    webhook = request.app.state.settings.notify_webhook
    if webhook:
        note = f": {item.message[:300]}" if item.message else ""
        text = f"TMC Cloud access request: {user.organization.name} ({user.email}) wants {body.service}{note}"
        background.add_task(notify, webhook, text)
    return view(item)


@router.get("/access-requests")
def my_organisation_requests(user: CurrentUser, db: DB) -> list[dict]:
    rows = db.scalars(select(AccessRequest).where(AccessRequest.organization_id == user.organization_id)
                      .order_by(AccessRequest.created_at.desc()))
    return [view(r) for r in rows]


@router.get("/admin/access-requests")
def all_requests(operator: PlatformAdmin, db: DB, status: str | None = None) -> list[dict]:
    q = (select(AccessRequest, Organization.name).join(Organization, Organization.id == AccessRequest.organization_id)
         .order_by(AccessRequest.created_at.desc()))
    if status:
        q = q.where(AccessRequest.status == status)
    return [view(r, org) for r, org in db.execute(q)]


@router.post("/admin/access-requests/{request_id}:handle")
def handle_request(request_id: str, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    item = db.get(AccessRequest, request_id)
    if item is None:
        raise HTTPException(404, "Request not found")
    item.status, item.handled_at = "handled", now()
    audit.record(db, request, operator, "access_request.handle", item.service, organization_id=item.organization_id)
    if item.user_id:
        notifications.notify(db, [item.user_id], f"Your request for {item.service} was handled",
                             body="TMC has followed up on your access request.", link=f"/products/{item.service}",
                             level="success")
    db.commit()
    return view(item)
