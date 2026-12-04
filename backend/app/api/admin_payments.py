"""The payment-verification queue for TMC staff: list orders awaiting review oldest-first with a countdown,
and the review actions (approve, reject, mark partial, request information, reopen). The lifecycle, money and
provisioning live in app.billing and app.provisioning; these routes authenticate the reviewer and commit.
"""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import app_settings, billing, order_status, provisioning
from app.api.billing import order_view, proof_view
from app.api.resources import PlatformDep
from app.db import now
from app.deps import DB, PaymentReviewer
from app.models import Order, Organization, PaymentProof

router = APIRouter(tags=["admin-payments"])


class Reject(BaseModel):
    reason: str = Field(min_length=1, max_length=200)


class Partial(BaseModel):
    received_paisa: int = Field(ge=0)


class RequestInfo(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


def _settings(db: Session):
    return app_settings.get_settings_row(db)


def _order(db: Session, order_id: str) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    return order


def _queue_view(db: Session, order: Order, settings) -> dict:
    org = db.get(Organization, order.organization_id)
    view = order_view(db, order, detail=True)
    view["organization"] = {"id": org.id, "name": org.name, "customer_id": org.customer_id} if org else None
    # The full proof history (newest first), so a reviewer can see earlier attempts, not just the latest.
    history = db.scalars(select(PaymentProof).where(PaymentProof.order_id == order.id)
                         .order_by(PaymentProof.created_at.desc())).all()
    view["proofs"] = [proof_view(p) for p in history]
    proof = view.get("proof")
    if proof:
        deadline = proof["created_at"] + settings.review_hours * 3600
        escalate_at = proof["created_at"] + settings.escalation_hours * 3600
        view["review_deadline"] = deadline
        view["seconds_to_deadline"] = int(deadline - now())
        view["escalated"] = now() >= escalate_at
        # Flag a reference that also appears on another order (uploads block this, so it means legacy data).
        dup = db.scalar(select(func.count()).select_from(PaymentProof)
                        .join(Order, Order.id == PaymentProof.order_id)
                        .where(PaymentProof.reference == proof["reference"], Order.id != order.id))
        view["duplicate_reference"] = bool(dup)
    return view


@router.get("/admin/payments")
def queue(reviewer: PaymentReviewer, db: DB) -> list[dict]:
    """Orders under review, oldest first (longest-waiting at the top), each with its countdown."""
    settings = _settings(db)
    rows = db.scalars(select(Order).where(Order.status == order_status.UNDER_REVIEW)
                      .order_by(Order.created_at))
    return [_queue_view(db, o, settings) for o in rows]


@router.get("/admin/payments/{order_id}")
def detail(order_id: str, reviewer: PaymentReviewer, db: DB) -> dict:
    return _queue_view(db, _order(db, order_id), _settings(db))


def _act(db: Session, order_id: str, reviewer, action) -> dict:
    order = _order(db, order_id)
    try:
        action(order)
    except order_status.InvalidTransition as exc:
        db.commit()  # the refusal is recorded in the audit trail
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    return _queue_view(db, order, _settings(db))


@router.post("/admin/payments/{order_id}/approve")
def approve(order_id: str, request: Request, reviewer: PaymentReviewer, db: DB, platform: PlatformDep) -> dict:
    hook = provisioning.default_provision(platform)

    def run(order: Order) -> None:
        org = db.get(Organization, order.organization_id)
        billing.approve(db, org, order, reviewer, provision=hook, request=request)

    return _act(db, order_id, reviewer, run)


@router.post("/admin/payments/{order_id}/reject")
def reject(order_id: str, body: Reject, request: Request, reviewer: PaymentReviewer, db: DB) -> dict:
    return _act(db, order_id, reviewer, lambda o: billing.reject(db, o, reviewer, reason=body.reason,
                                                                 request=request))


@router.post("/admin/payments/{order_id}/partial")
def mark_partial(order_id: str, body: Partial, request: Request, reviewer: PaymentReviewer, db: DB) -> dict:
    return _act(db, order_id, reviewer, lambda o: billing.mark_partial(
        db, o, reviewer, _settings(db), received_paisa=body.received_paisa, request=request))


@router.post("/admin/payments/{order_id}/request-info")
def request_information(order_id: str, body: RequestInfo, request: Request, reviewer: PaymentReviewer,
                       db: DB) -> dict:
    return _act(db, order_id, reviewer, lambda o: billing.request_information(db, o, reviewer,
                                                                              message=body.message, request=request))


@router.post("/admin/payments/{order_id}/reopen")
def reopen(order_id: str, request: Request, reviewer: PaymentReviewer, db: DB) -> dict:
    return _act(db, order_id, reviewer, lambda o: billing.reopen(db, o, reviewer, _settings(db), request=request))
