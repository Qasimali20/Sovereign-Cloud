"""The order-status state machine (Rules › Order status transitions in the spec).

Every status change goes through apply_transition(), which checks the transition table and writes an audit
event. A transition not in the table is refused and logged. Side effects (ledger, provisioning, emails) are
the caller's job; this module owns only the allowed moves and the audit trail.
"""

from dataclasses import dataclass

from fastapi import Request
from sqlalchemy.orm import Session

from app import audit
from app.models import Order, User

# Order statuses (6 states).
AWAITING_PAYMENT = "awaiting_payment"
UNDER_REVIEW = "under_review"
APPROVED = "approved"
BALANCE_CREDITED = "balance_credited"
REJECTED = "rejected"
CANCELLED = "cancelled"

START = AWAITING_PAYMENT  # an order is created here (— → awaiting_payment)

TERMINAL = {BALANCE_CREDITED}


@dataclass(frozen=True)
class Transition:
    trigger: str          # what causes it, e.g. "customer uploads proof"
    actor_type: str       # customer | admin | system


# Allowed transitions: (from, to) -> metadata. Anything not here is refused.
TRANSITIONS: dict[tuple[str, str], Transition] = {
    (AWAITING_PAYMENT, UNDER_REVIEW): Transition("customer uploads proof", "customer"),
    (AWAITING_PAYMENT, CANCELLED): Transition("customer cancels, or the order lapses", "customer"),
    (UNDER_REVIEW, REJECTED): Transition("reviewer rejects with a reason", "admin"),
    (REJECTED, UNDER_REVIEW): Transition("customer uploads a new proof", "customer"),
    (UNDER_REVIEW, AWAITING_PAYMENT): Transition("reviewer marks partial", "admin"),
    (UNDER_REVIEW, APPROVED): Transition("reviewer approves", "admin"),
    (APPROVED, BALANCE_CREDITED): Transition("system credits the balance", "system"),
    (CANCELLED, AWAITING_PAYMENT): Transition("reviewer reopens a lapsed order", "admin"),
}


class InvalidTransition(Exception):
    """A status change that the transition table does not allow. Mapped to HTTP 409 by the API."""

    def __init__(self, frm: str, to: str) -> None:
        super().__init__(f"An order cannot move from {frm} to {to}.")
        self.frm, self.to = frm, to


def can_transition(frm: str, to: str) -> bool:
    return (frm, to) in TRANSITIONS


def apply_transition(db: Session, order: Order, to_status: str, *, actor: User | None,
                     actor_type: str | None = None, request: Request | None = None,
                     reason: str = "", **detail: object) -> None:
    """Move `order` to `to_status` if the table allows it, writing an audit event either way. Raises
    InvalidTransition (after logging the refusal) when the move is not allowed."""
    frm = order.status
    move = TRANSITIONS.get((frm, to_status))
    if move is None:
        audit.record(db, request, actor, action="order.transition_refused", target=order.order_number,
                     organization_id=order.organization_id, actor_type=actor_type or "system",
                     entity="order", entity_id=order.order_number, from_status=frm, to_status=to_status,
                     reason=reason, **detail)
        raise InvalidTransition(frm, to_status)

    order.status = to_status
    audit.record(db, request, actor, action=f"order.{to_status}", target=order.order_number,
                 organization_id=order.organization_id, actor_type=actor_type or move.actor_type,
                 entity="order", entity_id=order.order_number, from_status=frm, to_status=to_status,
                 reason=reason, **detail)
