"""Prepaid enforcement on the inference path: a customer's endpoint is blocked at zero balance and every
metered call is deducted, while internal endpoints (no Customer ID) are neither gated nor charged."""

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import app_settings, inference_billing, ledger
from app.db import Base
from app.models import Organization, Project, Resource

SPEC = {"model": "qwen3.6-35b", "price_per_million": {"input": 55, "output": 170}}


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def _endpoint(db: Session, *, customer_id: str | None) -> tuple[Organization, Resource]:
    org = Organization(name="Acme", slug="acme", customer_id=customer_id)
    db.add(org)
    db.flush()
    project = Project(organization_id=org.id, name="default", namespace="tap-acme-default-abc123")
    db.add(project)
    db.flush()
    resource = Resource(project_id=project.id, kind="llm", name="qwen3-6-35b", k8s_name="qwen-ab12",
                        namespace=project.namespace, spec=SPEC, status="running")
    db.add(resource)
    db.flush()
    return org, resource


def test_prepaid_endpoint_blocked_at_zero_then_freed_by_topup() -> None:
    db = _session()
    app_settings.get_settings_row(db)  # zero_balance_buffer_paisa defaults to 0
    org, resource = _endpoint(db, customer_id="TMC-C-000001")
    assert inference_billing.balance_exhausted(db, resource) is True  # no balance yet
    ledger.add_entry(db, org, ledger.TOPUP, 100_000)
    assert inference_billing.balance_exhausted(db, resource) is False
    ledger.record_usage(db, org, amount_paisa=100_000)  # spend it all back to zero
    assert inference_billing.balance_exhausted(db, resource) is True


def test_internal_endpoint_never_blocked_or_charged() -> None:
    db = _session()
    app_settings.get_settings_row(db)
    _org, resource = _endpoint(db, customer_id=None)  # no Customer ID -> not on the billing journey
    assert inference_billing.balance_exhausted(db, resource) is False
    inference_billing.charge(db, resource, 1_000_000, 1_000_000)
    assert db.query(ledger.LedgerEntry).count() == 0


def test_charge_deducts_token_cost_from_prepaid_balance() -> None:
    db = _session()
    org, resource = _endpoint(db, customer_id="TMC-C-000002")
    ledger.add_entry(db, org, ledger.TOPUP, 100_000)
    # 1,000,000 input at Rs 55/1M = Rs 55 (5500 paisa); 500,000 output at Rs 170/1M = Rs 85 (8500 paisa).
    inference_billing.charge(db, resource, 1_000_000, 500_000)
    assert ledger.balance_paisa(db, org) == 100_000 - 5_500 - 8_500
    entry = db.query(ledger.LedgerEntry).filter(ledger.LedgerEntry.type == ledger.USAGE).one()
    assert entry.amount_paisa == -14_000 and entry.tokens_in == 1_000_000 and entry.tokens_out == 500_000
