"""In-console notifications: written in the same transaction as the event that causes them."""

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Notification, Resource, User

KIND_LABEL = {"vm": "VM", "database": "Database", "llm": "Model endpoint"}
KIND_PATH = {"vm": "vms", "database": "databases", "llm": "llm"}


def notify(db: Session, user_ids: Iterable[str], title: str, body: str = "", link: str = "",
           level: str = "info") -> None:
    for user_id in dict.fromkeys(user_ids):  # once per user, order kept
        db.add(Notification(user_id=user_id, title=title[:200], body=body[:1000], link=link[:200], level=level))


def platform_admin_ids(db: Session) -> list[str]:
    return list(db.scalars(select(User.id).where(User.is_platform_admin.is_(True))))


def resource_finished(db: Session, resource: Resource, succeeded: bool, detail: str = "") -> None:
    """Tell whoever created a resource that it is ready, or that it failed."""
    if not resource.created_by or db.get(User, resource.created_by) is None:
        return
    label = KIND_LABEL.get(resource.kind, resource.kind)
    link = f"/{KIND_PATH.get(resource.kind, resource.kind)}/{resource.id}"
    if succeeded:
        notify(db, [resource.created_by], f"{label} {resource.name} is ready", link=link, level="success")
    else:
        notify(db, [resource.created_by], f"{label} {resource.name} failed to start", body=detail, link=link,
               level="error")


def view(n: Notification) -> dict:
    return {"id": n.id, "at": n.created_at, "level": n.level, "title": n.title, "body": n.body, "link": n.link,
            "read": n.read_at is not None}
