from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select, update

from app.db import now
from app.deps import DB, CurrentUser
from app.models import Notification
from app.notifications import view

router = APIRouter(tags=["notifications"])


@router.get("/notifications")
def list_notifications(user: CurrentUser, db: DB, limit: int = 30) -> dict:
    """The newest notifications and how many are unread (one cheap call for the bell)."""
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id)
                      .order_by(Notification.id.desc()).limit(min(max(limit, 1), 100)))
    unread = db.scalar(select(func.count()).select_from(Notification)
                       .where(Notification.user_id == user.id, Notification.read_at.is_(None)))
    return {"unread": unread, "items": [view(n) for n in rows]}


@router.post("/notifications/{notification_id}:read")
def mark_read(notification_id: int, user: CurrentUser, db: DB) -> dict:
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "Notification not found")
    n.read_at = n.read_at or now()
    db.commit()
    return view(n)


@router.post("/notifications:read-all")
def mark_all_read(user: CurrentUser, db: DB) -> dict:
    result = db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
                        .values(read_at=now()))
    db.commit()
    return {"marked": result.rowcount}
