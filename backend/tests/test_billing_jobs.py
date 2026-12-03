"""Time-driven billing housekeeping: unpaid orders lapse, slow reviews escalate once, and expired trials
have their unspent credit removed."""

from sqlalchemy import create_engine, select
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
    assert result == {"lapsed": 1, "escalated": 0, "trials_expired": 0}
