"""The audit trail: one append-only row per security-relevant action.

Account changes are recorded in the same transaction as the change, so both are stored or neither is.
Resource actions are recorded as soon as the substrate has accepted them.
"""

from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditEvent, User


def client_ip(request: Request | None) -> str:
    if request is None or request.client is None:
        return ""
    return request.client.host  # uvicorn runs with --proxy-headers behind the edge, so this is the real client


def record(db: Session, request: Request | None, actor: User | None, action: str, target: str = "",
           organization_id: str | None = None, actor_label: str | None = None,
           actor_type: str = "user", entity: str = "", entity_id: str = "",
           from_status: str = "", to_status: str = "", **detail: Any) -> None:
    db.add(AuditEvent(
        organization_id=organization_id or (actor.organization_id if actor else None),
        actor_id=actor.id if actor else None,
        actor=actor_label or (actor.email if actor else "anonymous"),
        action=action,
        target=target[:200],
        detail=detail,
        ip=client_ip(request),
        actor_type=actor_type,
        entity=entity,
        entity_id=entity_id,
        from_status=from_status,
        to_status=to_status,
    ))


def view(e: AuditEvent) -> dict:
    return {"id": e.id, "at": e.created_at, "actor": e.actor, "action": e.action, "target": e.target,
            "detail": e.detail, "ip": e.ip}
