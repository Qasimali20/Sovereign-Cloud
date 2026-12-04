"""Time-driven billing housekeeping: unpaid orders lapse, slow reviews escalate once, and expired trials
have their unspent credit removed."""

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import app_settings, billing_jobs, ledger, order_status
from app.db import Base, now
from app.models import AuditEvent, Notification, Order, Organization, PaymentProof, TrialGrant, User


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def _org(db: Session) -> Organization:
    org = Organization(name="Acme", slug="acme", customer_id="TMC-C-000001")
    db.add(org)
    db.flush()
    return org


def _order(db: Session, org: Organization, status: str, *, expires_at: float | None = None,
           number: str = "TMC-2026-000001") -> Order:
    order = Order(order_number=number, organization_id=org.id, type="standard",
                  payment_method="bank_transfer", total_paisa=500_000, net_paisa=431_034, tax_paisa=68_966,
                  tax_rate=0.16, credit_paisa=500_000, status=status, expires_at=expires_at)
    db.add(order)
    db.flush()
    return order


def test_unpaid_order_lapses_after_its_window() -> None:
    db = _session()
    org = _org(db)
    order = _order(db, org, order_status.AWAITING_PAYMENT, expires_at=now() - 10)  # already past the window
    fresh = _order(db, org, order_status.AWAITING_PAYMENT, expires_at=now() + 3600,
                   number="TMC-2026-000002")
    assert billing_jobs.lapse_unpaid_orders(db) == 1
    assert order.status == order_status.CANCELLED and order.expires_at is None
    assert fresh.status == order_status.AWAITING_PAYMENT  # still inside its window


def test_slow_review_escalates_exactly_once() -> None:
    db = _session()
    settings = app_settings.get_settings_row(db)
    org = _org(db)
    reviewer = User(organization_id=org.id, email="rev@tmc", name="Rev", password_hash="x",
                    is_payment_reviewer=True)
    order = _order(db, org, order_status.UNDER_REVIEW)
    db.add(reviewer)
    db.add(PaymentProof(order_id=order.id, method="bank_transfer", amount_paisa=500_000, reference="TXN-1",
                        status="submitted", created_at=now() - settings.escalation_hours * 3600 - 60))
    db.flush()

    assert billing_jobs.escalate_slow_reviews(db, settings) == 1
    assert db.scalar(select(AuditEvent).where(AuditEvent.action == billing_jobs.ESCALATED)) is not None
    assert db.scalar(select(Notification).where(Notification.user_id == reviewer.id)) is not None
    assert billing_jobs.escalate_slow_reviews(db, settings) == 0  # not escalated a second time


def test_expired_trial_credit_is_removed() -> None:
    db = _session()
    settings = app_settings.get_settings_row(db)
    org = _org(db)
    ledger.grant_trial(db, org, settings, email_domain="acme.test")  # Rs 500 trial
    assert ledger.balance_paisa(db, org) == 50_000
    db.scalar(select(TrialGrant)).expires_at = now() - 10  # mark it past expiry
    db.flush()

    assert billing_jobs.expire_trials(db) == 1
    assert ledger.balance_paisa(db, org) == 0
    assert billing_jobs.expire_trials(db) == 0  # idempotent


def test_sweep_runs_all_jobs() -> None:
    db = _session()
    org = _org(db)
    _order(db, org, order_status.AWAITING_PAYMENT, expires_at=now() - 10)
    result = billing_jobs.sweep(db)
    assert result == {"lapsed": 1, "lapse_reminders": 0, "escalated": 0, "trials_expired": 0,
                      "trial_sales_alerts": 0, "balance_alerts": 0}


def _admin(db: Session, org: Organization) -> User:
    user = User(organization_id=org.id, email="admin@acme.test", name="Admin",
                password_hash="x", role="admin")
    db.add(user)
    db.flush()
    return user


def _notes(db: Session, user_id: str) -> int:
    return db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == user_id))


def test_low_balance_alerts_fire_once_per_crossing_and_rearm() -> None:
    db = _session()
    org = _org(db)
    org.low_balance_threshold_paisa = 100_000
    admin = _admin(db, org)
    ledger.add_entry(db, org, ledger.TOPUP, 150_000)  # above the threshold: nothing to alert
    assert billing_jobs.low_balance_alerts(db) == 0
    assert org.balance_alert_level in ("", "ok") and _notes(db, admin.id) == 0

    ledger.record_usage(db, org, amount_paisa=80_000)  # balance 70,000 <= threshold → "low"
    assert billing_jobs.low_balance_alerts(db) == 1
    assert org.balance_alert_level == "low" and _notes(db, admin.id) == 1
    assert billing_jobs.low_balance_alerts(db) == 0  # steady: no repeat alert

    ledger.record_usage(db, org, amount_paisa=55_000)  # balance 15,000 <= 20,000 (20%) → "critical"
    assert billing_jobs.low_balance_alerts(db) == 1
    assert org.balance_alert_level == "critical" and _notes(db, admin.id) == 2

    ledger.add_entry(db, org, ledger.TOPUP, 200_000)  # recovered above threshold: reset silently
    assert billing_jobs.low_balance_alerts(db) == 0
    assert org.balance_alert_level == "ok" and _notes(db, admin.id) == 2

    ledger.record_usage(db, org, amount_paisa=200_000)  # dips again → alerts again
    assert billing_jobs.low_balance_alerts(db) == 1
    assert _notes(db, admin.id) == 3


def test_lapse_reminder_fires_once_before_lapse() -> None:
    db = _session()
    org = _org(db)
    _order(db, org, order_status.AWAITING_PAYMENT, expires_at=now() + 3600)  # within the 6h reminder window
    later = _order(db, org, order_status.AWAITING_PAYMENT, expires_at=now() + 20 * 3600,
                   number="TMC-2026-000002")  # outside it
    assert billing_jobs.remind_unpaid_orders(db) == 1
    assert billing_jobs.remind_unpaid_orders(db) == 0  # reminded only once
    assert later.status == order_status.AWAITING_PAYMENT

    # A proof on an order inside the window suppresses the reminder.
    db.add(PaymentProof(order_id=later.id, method="bank_transfer", amount_paisa=500_000, reference="TXN-1"))
    later.expires_at = now() + 3600
    db.flush()
    assert billing_jobs.remind_unpaid_orders(db) == 0


def test_trial_sales_alerts_half_used_and_expiring_fire_once() -> None:
    db = _session()
    staff_org = Organization(name="TMC", slug="tmc")
    db.add(staff_org)
    db.flush()
    db.add(User(organization_id=staff_org.id, email="ops@tmc", name="Ops", password_hash="x",
                is_platform_admin=True))
    org = _org(db)
    db.add(TrialGrant(organization_id=org.id, email_domain="acme.com", expires_at=now() + 12 * 3600))
    ledger.add_entry(db, org, ledger.TRIAL, 50_000, expires_at=now() + 12 * 3600)
    ledger.record_usage(db, org, amount_paisa=30_000)  # over half the Rs 500 trial used
    db.flush()

    assert billing_jobs.trial_sales_alerts(db) == 2  # half-used + expiring-within-a-day
    assert billing_jobs.trial_sales_alerts(db) == 0  # each alert only once
