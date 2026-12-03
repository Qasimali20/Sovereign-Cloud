"""Ledger and identifiers: balance is the sum of entries, the trial is granted once and spent before paid
credit, and Customer IDs / order numbers are unique and sequential."""

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import app_settings, ids, ledger
from app.db import Base
from app.models import Order, Organization


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def _org(db: Session, slug: str = "acme") -> Organization:
    org = Organization(name=slug.title(), slug=slug)
    db.add(org)
    db.flush()
    return org


def test_customer_id_and_order_number_are_sequential() -> None:
    db = _session()
    a = _org(db, "a")
    a.customer_id = ids.next_customer_id(db)
    db.flush()
    b = _org(db, "b")
    b.customer_id = ids.next_customer_id(db)
    assert a.customer_id == "TMC-C-000001"
    assert b.customer_id == "TMC-C-000002"

    def _order(num: str) -> None:
        db.add(Order(order_number=num, organization_id=a.id, type="standard", payment_method="bank_transfer",
                     total_paisa=1, net_paisa=1, tax_paisa=0, tax_rate=0.16, credit_paisa=1, status="x"))
        db.flush()

    n1 = ids.next_order_number(db, year=2026)
    _order(n1)
    n2 = ids.next_order_number(db, year=2026)
    assert n1 == "TMC-2026-000001"
    assert n2 == "TMC-2026-000002"


def test_balance_is_sum_and_cache_tracks_it() -> None:
    db = _session()
    org = _org(db)
    ledger.add_entry(db, org, ledger.TOPUP, 500_000)
    ledger.record_usage(db, org, amount_paisa=120_000, model_id="qwen3.6")
    assert ledger.balance_paisa(db, org) == 380_000
    assert org.balance_cache_paisa == 380_000  # cache kept in step


def test_trial_granted_once_per_domain() -> None:
    db = _session()
    settings = app_settings.get_settings_row(db)
    org = _org(db, "acme")
    first = ledger.grant_trial(db, org, settings, email_domain="acme.test")
    assert first is not None and first.amount_paisa == 50_000
    org2 = _org(db, "acme2")
    again = ledger.grant_trial(db, org2, settings, email_domain="acme.test")
    assert again is None  # same company domain, no second trial


def test_trial_spent_before_paid_and_leftover_removed_at_expiry() -> None:
    db = _session()
    settings = app_settings.get_settings_row(db)
    org = _org(db)
    ledger.grant_trial(db, org, settings, email_domain="acme.test")  # +500 trial
    ledger.add_entry(db, org, ledger.TOPUP, 1_000_00)               # +1000 paid
    ledger.record_usage(db, org, amount_paisa=20_000)              # -200 spend (drawn from trial first)
    # leftover trial = 500 - 200 = 300; after expiry balance = paid 1000 + remaining... = 1000 + 300? no:
    # balance before expiry = 500 + 1000 - 200 = 1300. Expiry removes leftover trial 300 -> 1000.
    assert ledger.balance_paisa(db, org) == 130_000
    entry = ledger.expire_trial(db, org)
    assert entry is not None and entry.amount_paisa == -30_000
    assert ledger.balance_paisa(db, org) == 100_000  # only paid credit remains
    assert ledger.expire_trial(db, org) is None       # idempotent
