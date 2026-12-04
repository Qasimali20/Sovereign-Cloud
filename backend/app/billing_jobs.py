"""Billing housekeeping that time, not a request, drives:

* lapse: an unpaid order past its hold window is cancelled (awaiting_payment -> cancelled);
* lapse reminder: an unpaid order nearing its hold window reminds the customer, once, before it lapses;
* escalate: an order under review past the escalation window pings the reviewers once;
* trial expiry: a free trial past its expiry has its unspent credit removed;
* trial sales alerts: half-used and day-before-expiry trials ping TMC staff once, for sales follow-up;
* low-balance alerts: a balance crossing a more severe threshold notifies the customer's admins once.

Each job is idempotent and safe to run on any schedule. run_billing_jobs loops them like the metering
sampler; a single sweep is sweep(), used directly by tests.
"""

import asyncio
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app import app_settings, audit, ledger, notifications, order_status
from app.billing import _latest_proof, _notify_org, _reviewer_ids
from app.db import now
from app.models import AuditEvent, Order, Organization, TrialGrant, User

log = logging.getLogger("tap.billing")

ESCALATED = "order.escalated"
LAPSE_REMINDER = "order.lapse_reminder"
TRIAL_HALF_USED = "trial.half_used"
TRIAL_EXPIRING = "trial.expiring_soon"

REMINDER_LEAD_HOURS = 6  # remind a customer this long before an unpaid order lapses
TRIAL_DANGER_HOURS = 24  # alert sales this long before a free trial expires


def _has_marker(db: Session, action: str, entity_id: str) -> bool:
    return db.scalar(select(AuditEvent.id).where(AuditEvent.action == action,
                                                 AuditEvent.entity_id == entity_id)) is not None


def _mark(db: Session, action: str, *, org_id: str, entity: str, entity_id: str) -> None:
    audit.record(db, None, None, action=action, organization_id=org_id, actor_label="system",
                 actor_type="system", entity=entity, entity_id=entity_id)

# Low-balance alert copy, by level. "low" is the customer's threshold, "critical" 20% of it, "empty" zero.
BALANCE_ALERTS = {
    "low": ("Your balance is running low", "Add credit to avoid any interruption to your service.", "warning"),
    "critical": ("Your balance is very low", "Top up now to keep your service running.", "warning"),
    "empty": ("Your balance has run out", "Service is paused until you add credit.", "error"),
}


def lapse_unpaid_orders(db: Session) -> int:
    """Cancel orders still awaiting payment past their hold window. The lapse is a system transition, so the
    customer may ask a reviewer to reopen it if the money has since arrived."""
    count = 0
    orders = db.scalars(select(Order).where(Order.status == order_status.AWAITING_PAYMENT,
                                            Order.expires_at.is_not(None), Order.expires_at < now()))
    for order in orders:
        order_status.apply_transition(db, order, order_status.CANCELLED, actor=None, actor_type="system",
                                      reason="lapsed")
        order.expires_at = None
        _notify_org(db, order, f"Order {order.order_number} has lapsed",
                    body="It was not paid in time. Place a new order, or contact us if you have paid.",
                    level="warning")
        count += 1
    return count


def remind_unpaid_orders(db: Session) -> int:
    """Remind a customer, once, that their unpaid order is about to lapse — before it does, not after."""
    count = 0
    cutoff = now() + REMINDER_LEAD_HOURS * 3600
    orders = db.scalars(select(Order).where(Order.status == order_status.AWAITING_PAYMENT,
                                            Order.expires_at.is_not(None),
                                            Order.expires_at > now(), Order.expires_at <= cutoff))
    for order in orders:
        if _latest_proof(db, order) is not None or _has_marker(db, LAPSE_REMINDER, order.order_number):
            continue  # already paid/uploaded, or already reminded
        _notify_org(db, order, f"Order {order.order_number} is about to lapse",
                    body="Pay and upload your proof before it expires, or the order will be cancelled.",
                    level="warning")
        _mark(db, LAPSE_REMINDER, org_id=order.organization_id, entity="order", entity_id=order.order_number)
        count += 1
    return count


def trial_sales_alerts(db: Session) -> int:
    """Alert TMC staff so sales can follow up: once when a trial account has used over half its credit, and
    once a day before the trial expires. Each alert fires a single time."""
    staff = notifications.platform_admin_ids(db)
    if not staff:
        return 0
    count = 0
    seen: set[str] = set()
    for grant in db.scalars(select(TrialGrant).where(TrialGrant.expires_at > now())):
        org = db.get(Organization, grant.organization_id)
        if org is None:
            continue
        who = org.customer_id or org.name
        if grant.expires_at - now() <= TRIAL_DANGER_HOURS * 3600 and not _has_marker(db, TRIAL_EXPIRING, grant.id):
            notifications.notify(db, staff, f"Trial ending soon: {org.name}",
                                 body=f"{who}'s free trial expires within a day.", link="/customers")
            _mark(db, TRIAL_EXPIRING, org_id=org.id, entity="trial", entity_id=grant.id)
            count += 1
        if org.id in seen:
            continue
        seen.add(org.id)
        granted = ledger._sum(db, org.id, ledger.TRIAL)
        if granted <= 0:
            continue
        consumed = granted - ledger.trial_remaining_paisa(db, org)
        if consumed * 2 >= granted and not _has_marker(db, TRIAL_HALF_USED, org.id):
            notifications.notify(db, staff, f"Trial half used: {org.name}",
                                 body=f"{who} has used over half its free trial credit.", link="/customers")
            _mark(db, TRIAL_HALF_USED, org_id=org.id, entity="organization", entity_id=org.id)
            count += 1
    return count


def _already_escalated(db: Session, order: Order) -> bool:
    return db.scalar(select(AuditEvent.id).where(AuditEvent.action == ESCALATED,
                                                 AuditEvent.entity_id == order.order_number)) is not None


def escalate_slow_reviews(db: Session, settings) -> int:
    """Once an order has waited longer than the escalation window, notify the reviewers a single time."""
    count = 0
    cutoff = now() - settings.escalation_hours * 3600
    orders = db.scalars(select(Order).where(Order.status == order_status.UNDER_REVIEW))
    for order in orders:
        proof = _latest_proof(db, order)
        waited_from = proof.created_at if proof else order.created_at
        if waited_from > cutoff or _already_escalated(db, order):
            continue
        audit.record(db, None, None, action=ESCALATED, target=order.order_number,
                     organization_id=order.organization_id, actor_label="system", actor_type="system",
                     entity="order", entity_id=order.order_number, from_status=order.status,
                     to_status=order.status, waited_hours=round((now() - waited_from) / 3600, 1))
        notifications.notify(db, _reviewer_ids(db), f"Payment review overdue: {order.order_number}",
                             body=f"Waiting over {settings.escalation_hours} hours.", link="/admin/payments",
                             level="warning")
        count += 1
    return count


def expire_trials(db: Session) -> int:
    """Remove unspent trial credit for every grant past its expiry. ledger.expire_trial is idempotent, so a
    grant whose leftover is already gone is skipped without a second entry."""
    count = 0
    grants = db.scalars(select(TrialGrant).where(TrialGrant.expires_at < now()))
    seen: set[str] = set()
    for grant in grants:
        if grant.organization_id in seen:
            continue
        seen.add(grant.organization_id)
        org = db.get(Organization, grant.organization_id)
        if org is not None and ledger.expire_trial(db, org) is not None:
            count += 1
    return count


def _org_admin_ids(db: Session, org_id: str) -> list[str]:
    return list(db.scalars(select(User.id).where(User.organization_id == org_id, User.role == "admin")))


def low_balance_alerts(db: Session) -> int:
    """Notify a customer's admins once each time the balance crosses to a more severe low-balance level
    (threshold, then 20% of it, then zero). The level is stored on the organisation, so a steady low balance
    is not re-alerted, and a top-up that recovers the balance re-arms the next dip."""
    count = 0
    orgs = db.scalars(select(Organization).where(Organization.customer_id.is_not(None)))
    for org in orgs:
        if not ledger.ever_credited(db, org):
            continue  # never funded: a zero balance is not "run out"
        level = ledger.alert_level(ledger.balance_paisa(db, org), org.low_balance_threshold_paisa)
        current = ledger.ALERT_ORDER.index(level)
        stored = org.balance_alert_level if org.balance_alert_level in ledger.ALERT_ORDER else "ok"
        previous = ledger.ALERT_ORDER.index(stored)
        if current > previous:
            title, body, severity = BALANCE_ALERTS[level]
            notifications.notify(db, _org_admin_ids(db, org.id), title, body=body, link="/account",
                                 level=severity)
            org.balance_alert_level = level
            count += 1
        elif current < previous:
            org.balance_alert_level = level  # recovered: reset silently so the next dip alerts again
    return count


def sweep(db: Session) -> dict[str, int]:
    """Run every job once in one transaction. Returns how many rows each job touched."""
    settings = app_settings.get_settings_row(db)
    result = {
        "lapsed": lapse_unpaid_orders(db),
        "lapse_reminders": remind_unpaid_orders(db),
        "escalated": escalate_slow_reviews(db, settings),
        "trials_expired": expire_trials(db),
        "trial_sales_alerts": trial_sales_alerts(db),
        "balance_alerts": low_balance_alerts(db),
    }
    db.commit()
    return result


async def run_billing_jobs(sessions: sessionmaker[Session], interval: float) -> None:
    """Sweep forever. One failed cycle is logged and does not stop the loop."""
    while True:
        await asyncio.sleep(interval)

        def work() -> dict[str, int]:
            with sessions() as db:
                return sweep(db)

        try:
            touched = await asyncio.to_thread(work)
            if any(touched.values()):
                log.info("billing sweep: %s", touched)
        except Exception:  # noqa: BLE001 - one bad cycle must not stop housekeeping
            log.exception("billing sweep failed")
