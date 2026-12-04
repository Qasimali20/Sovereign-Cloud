"""Order lifecycle: place a top-up order, upload a payment proof, and the reviewer's verify actions. Every
status change goes through order_status.apply_transition (which audits); money goes through app.money and
app.ledger. Provisioning on the first paid order is an injected callable so this stays substrate-free.
"""

from collections.abc import Callable
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import audit, ids, ledger, money, notifications, order_status
from app.catalog import Catalog, Model
from app.db import now
from app.models import AppSettings, Order, OrderLine, Organization, Package, PaymentProof, User

# A hook that provisions an org's first paid service (project + API key). The API layer supplies one that
# calls services.create_llm; tests pass a no-op or a spy.
ProvisionHook = Callable[[Session, Organization], None]


def _rates_paisa_per_1m(model: Model) -> tuple[int, int]:
    """Catalogue per-1M token prices (rupees, tax-inclusive) as whole paisa."""
    return round(model.price_per_million.input * 100), round(model.price_per_million.output * 100)


def _order_link(order: Order) -> str:
    return f"/billing/orders/{order.id}"


def _reviewer_ids(db: Session) -> list[str]:
    """The finance team: who gets notified of new payments and overdue reviews. Finance-only by design —
    platform admins are not notified unless they are also on the finance team."""
    return list(db.scalars(select(User.id).where(User.is_payment_reviewer.is_(True))))


def _notify_org(db: Session, order: Order, title: str, body: str = "", level: str = "info") -> None:
    if order.created_by:
        notifications.notify(db, [order.created_by], title, body=body, link=_order_link(order), level=level)


# --------------------------------------------------------------------------------------------------------
# Customer: place order, upload proof, cancel
# --------------------------------------------------------------------------------------------------------

def place_order(db: Session, catalog: Catalog, org: Organization, user: User, settings: AppSettings, *,
                order_type: str, payment_method: str, package_id: str | None = None,
                lines: list[dict[str, Any]] | None = None, request: Request | None = None) -> Order:
    """Create an order at Awaiting payment. Prices and the tax rate are copied on, so later changes never
    apply to it. Custom orders below the configured minimum are refused."""
    if not user.email_verified:
        raise HTTPException(403, "Verify your email before buying.")
    if org.activation_status != "activated":
        raise HTTPException(403, "Activate your account before buying.")
    if payment_method not in ("bank_transfer", "pay_order"):
        raise HTTPException(400, "Choose bank transfer or pay order.")

    order_lines: list[OrderLine] = []
    if order_type == "standard":
        package = db.get(Package, package_id) if package_id else None
        if package is None or not package.is_active:
            raise HTTPException(404, "Unknown package.")
        total = package.price_paisa
        credit = package.credit_paisa + package.bonus_credit_paisa
    elif order_type == "custom":
        for line in lines or []:
            model = catalog.model(line["model_id"])
            if model is None:
                raise HTTPException(400, f"Unknown model {line['model_id']!r}.")
            in_rate, out_rate = _rates_paisa_per_1m(model)
            in_tok, out_tok = int(line["input_tokens"]), int(line["output_tokens"])
            order_lines.append(OrderLine(
                model_id=model.id, input_tokens=in_tok, output_tokens=out_tok,
                input_rate_paisa_per_1m=in_rate, output_rate_paisa_per_1m=out_rate,
                line_total_paisa=money.custom_line_paisa(in_tok, out_tok, in_rate, out_rate)))
        if not order_lines:
            raise HTTPException(400, "Add at least one model to a custom package.")
        total = money.custom_order_total_paisa([ol.line_total_paisa for ol in order_lines])
        if settings.min_custom_order_paisa > 0 and total < settings.min_custom_order_paisa:
            minimum = money.format_rupees(settings.min_custom_order_paisa)
            raise HTTPException(400, f"The minimum custom order is {minimum}.")
        credit = total
    else:
        raise HTTPException(400, "Order type must be standard or custom.")

    net, tax = money.split_tax(total, settings.tax_rate)
    order = Order(
        order_number=ids.next_order_number(db), organization_id=org.id,
        created_by=user.id if user else None, type=order_type, package_id=package_id,
        payment_method=payment_method, total_paisa=total, net_paisa=net, tax_paisa=tax,
        tax_rate=settings.tax_rate, credit_paisa=credit, status=order_status.AWAITING_PAYMENT,
        expires_at=now() + settings.order_hold_hours * 3600)
    db.add(order)
    db.flush()
    order.proforma_url = f"/billing/orders/{order.id}/proforma.pdf"
    for ol in order_lines:
        ol.order_id = order.id
        db.add(ol)
    audit.record(db, request, user, action="order.created", target=order.order_number,
                 organization_id=org.id, actor_type="customer", entity="order",
                 entity_id=order.order_number, to_status=order_status.AWAITING_PAYMENT)
    _notify_org(db, order, f"Payment instructions for {order.order_number}",
                body=f"Amount payable {money.format_rupees(total)}. Upload your payment proof to start review.")
    return order


def upload_proof(db: Session, org: Organization, user: User, order: Order, settings: AppSettings, *,
                 method: str, amount_paisa: int, reference: str, bank: str = "", files: list[str] | None = None,
                 note: str = "", payment_date: float | None = None, wht_amount_paisa: int = 0,
                 wht_certificate_file: str = "", request: Request | None = None) -> PaymentProof:
    """Record a proof and move the order to Under review. A reference already used on any order is blocked."""
    if order.status not in (order_status.AWAITING_PAYMENT, order_status.REJECTED):
        raise HTTPException(409, "This order is not awaiting payment.")
    if order.status == order_status.AWAITING_PAYMENT and order.expires_at and now() > order.expires_at:
        raise HTTPException(409, "This order has lapsed. Place a new one.")
    if db.scalar(select(PaymentProof).where(PaymentProof.reference == reference)) is not None:
        raise HTTPException(409, "That payment reference has already been used on another order.")

    proof = PaymentProof(order_id=order.id, method=method, amount_paisa=amount_paisa, reference=reference,
                         bank=bank, files=files or [], note=note, payment_date=payment_date,
                         wht_amount_paisa=wht_amount_paisa, wht_certificate_file=wht_certificate_file,
                         status="submitted")
    db.add(proof)
    order_status.apply_transition(db, order, order_status.UNDER_REVIEW, actor=user, actor_type="customer",
                                  request=request)
    order.expires_at = None
    _notify_org(db, order, f"Payment received for {order.order_number}",
                body="We are reviewing it, usually within 24 hours.", level="success")
    notifications.notify(db, _reviewer_ids(db), f"New payment to verify: {order.order_number}",
                         link="/admin/payments", level="info")
    return proof


def cancel_order(db: Session, order: Order, user: User, *, request: Request | None = None) -> None:
    """Customer cancels an unpaid order."""
    order_status.apply_transition(db, order, order_status.CANCELLED, actor=user, actor_type="customer",
                                  request=request)
    _notify_org(db, order, f"Order {order.order_number} cancelled")


# --------------------------------------------------------------------------------------------------------
# Reviewer: approve, reject, mark partial, request information, reopen
# --------------------------------------------------------------------------------------------------------

def _latest_proof(db: Session, order: Order) -> PaymentProof | None:
    return db.scalars(select(PaymentProof).where(PaymentProof.order_id == order.id)
                      .order_by(PaymentProof.created_at.desc())).first()


def _is_first_paid(db: Session, org: Organization) -> bool:
    return ledger._sum(db, org.id, ledger.TOPUP) == 0


def approve(db: Session, org: Organization, order: Order, reviewer: User, *,
            provision: ProvisionHook | None = None, request: Request | None = None) -> None:
    """Approve the payment: credit the full order amount, provision on the first paid order, issue receipt
    and tax invoice. Approve means the money (received + any withholding) covers the order."""
    proof = _latest_proof(db, order)
    if proof is None:
        raise HTTPException(409, "There is no payment proof to approve.")
    if proof.amount_paisa + proof.wht_amount_paisa < order.total_paisa:
        raise HTTPException(409, "The amount is short of the total. Mark the order partial instead.")

    proof.status = "accepted"
    proof.reviewer_id = reviewer.id
    proof.decided_at = now()
    order_status.apply_transition(db, order, order_status.APPROVED, actor=reviewer, actor_type="admin",
                                  request=request)
    first_paid = _is_first_paid(db, org)
    order_status.apply_transition(db, order, order_status.BALANCE_CREDITED, actor=None, actor_type="system",
                                  request=request)
    ledger.credit_order(db, org, order)
    order.receipt_url = f"/billing/orders/{order.id}/receipt.pdf"
    order.tax_invoice_url = f"/billing/orders/{order.id}/tax-invoice.pdf"
    if first_paid and provision is not None:
        provision(db, org)
    _notify_org(db, order, f"Service active — {order.order_number} approved",
                body=f"{money.format_rupees(order.credit_paisa)} credited. Sign in to get your key.",
                level="success")


def reject(db: Session, order: Order, reviewer: User, *, reason: str, request: Request | None = None) -> None:
    proof = _latest_proof(db, order)
    if proof is not None:
        proof.status = "rejected"
        proof.reviewer_id = reviewer.id
        proof.reason = reason
        proof.decided_at = now()
    order_status.apply_transition(db, order, order_status.REJECTED, actor=reviewer, actor_type="admin",
                                  reason=reason, request=request)
    _notify_org(db, order, f"Payment for {order.order_number} needs attention",
                body=reason, level="warning")


def mark_partial(db: Session, order: Order, reviewer: User, settings: AppSettings, *, received_paisa: int,
                 request: Request | None = None) -> None:
    """Record a short payment and send the order back to Awaiting payment with a fresh window."""
    proof = _latest_proof(db, order)
    if proof is not None:
        proof.status = "accepted"
        proof.reviewer_id = reviewer.id
        proof.decided_at = now()
    order.expires_at = now() + settings.order_hold_hours * 3600
    order_status.apply_transition(db, order, order_status.AWAITING_PAYMENT, actor=reviewer, actor_type="admin",
                                  reason="partial", received_paisa=received_paisa, request=request)
    due = max(0, order.total_paisa - received_paisa)
    _notify_org(db, order, f"Part payment recorded for {order.order_number}",
                body=f"Balance due {money.format_rupees(due)}.", level="warning")


def request_information(db: Session, order: Order, reviewer: User, *, message: str,
                        request: Request | None = None) -> None:
    """Ask the customer for more; the order stays Under review (no status change)."""
    audit.record(db, request, reviewer, action="order.request_info", target=order.order_number,
                 organization_id=order.organization_id, actor_type="admin", entity="order",
                 entity_id=order.order_number, from_status=order.status, to_status=order.status, message=message)
    _notify_org(db, order, f"More information needed for {order.order_number}", body=message, level="warning")


def reopen(db: Session, order: Order, reviewer: User, settings: AppSettings, *,
           request: Request | None = None) -> None:
    """Reviewer reopens a lapsed (cancelled) order because the money arrived; original prices stay."""
    order.expires_at = now() + settings.order_hold_hours * 3600
    order_status.apply_transition(db, order, order_status.AWAITING_PAYMENT, actor=reviewer, actor_type="admin",
                                  request=request)
    _notify_org(db, order, f"Order {order.order_number} reopened")
