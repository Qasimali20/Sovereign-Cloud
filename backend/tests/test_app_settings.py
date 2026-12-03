"""app_settings singleton: spec defaults on first read, and missing business values are flagged."""

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import app_settings
from app.db import Base


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def test_first_read_creates_row_with_spec_defaults() -> None:
    db = _session()
    row = app_settings.get_settings_row(db)
    assert row.id == "singleton"
    assert row.tax_rate == 0.16
    assert row.trial_amount_paisa == 50_000  # Rs 500
    assert row.trial_days == 14
    assert row.order_hold_hours == 24 and row.review_hours == 24 and row.escalation_hours == 20
    # read again returns the same row, not a second one
    assert app_settings.get_settings_row(db).id == "singleton"


def test_unconfigured_flags_missing_business_values() -> None:
    db = _session()
    row = app_settings.get_settings_row(db)
    missing = app_settings.unconfigured(row)
    assert "bank_iban" in missing and "pay_order_payee" in missing
    assert "min_custom_order_paisa" in missing  # defaults to 0 -> must be set
    # once an admin fills them, they clear
    row.bank_account_title = "TMC (Private) Limited"
    row.bank_name = "Bank"
    row.bank_account_number = "123"
    row.bank_iban = "PK00"
    row.pay_order_payee = "TMC (Private) Limited"
    row.office_address = "Somewhere"
    row.min_custom_order_paisa = 100_000
    assert app_settings.unconfigured(row) == []
