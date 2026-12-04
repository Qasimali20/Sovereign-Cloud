"""Order lifecycle: place -> upload proof -> reviewer approves/rejects, with the money, ledger, provisioning
and transition rules from the spec."""

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import app_settings, billing, ledger, order_status
from app.catalog import load_catalog
from app.config import BACKEND_DIR
from app.db import Base
from app.models import AuditEvent, Organization, Package, User

CATALOG = load_catalog(BACKEND_DIR / "catalog" / "example.yaml")


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def _setup(db: Session, *, activated: bool = True) -> tuple[Organization, User, Package]:
    org = Organization(name="Acme", slug="acme", customer_id="TMC-C-000001",
                       activation_status="activated" if activated else "registered")
    db.add(org)
    db.flush()
    user = User(organization_id=org.id, email="owner@acme.test", name="Owner", password_hash="x",
                org_role="owner", email_verified=True)
    pkg = Package(name="Starter", credit_paisa=500_000, bonus_credit_paisa=0, price_paisa=500_000)
    db.add_all([user, pkg])
    db.flush()
    return org, user, pkg


def _settings(db: Session):
    return app_settings.get_settings_row(db)


def test_place_standard_order_copies_prices_and_audits() -> None:
    db = _session()
    org, user, pkg = _setup(db)
    order = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                                payment_method="bank_transfer", package_id=pkg.id)
    assert order.status == order_status.AWAITING_PAYMENT
    assert order.total_paisa == 500_000
    assert (order.net_paisa, order.tax_paisa) == (431_034, 68_966)
    assert order.credit_paisa == 500_000
    assert order.proforma_url and order.expires_at is not None
    actions = {e.action for e in db.scalars(select(AuditEvent))}
    assert "order.created" in actions


def test_place_requires_activation() -> None:
    db = _session()
    org, user, pkg = _setup(db, activated=False)
    with pytest.raises(HTTPException) as e:
        billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                            payment_method="bank_transfer", package_id=pkg.id)
    assert e.value.status_code == 403


def test_custom_order_prices_and_minimum() -> None:
    db = _session()
    org, user, _ = _setup(db)
    settings = _settings(db)
    settings.min_custom_order_paisa = 1_000_000  # Rs 10,000 minimum
    # qwen3.6-35b: input 55, output 170 (rupees/1M). 2M in + 1M out = Rs 110 + Rs 170 = Rs 280 -> below min.
    lines = [{"model_id": "qwen3.6-35b", "input_tokens": 2_000_000, "output_tokens": 1_000_000}]
    with pytest.raises(HTTPException) as e:
        billing.place_order(db, CATALOG, org, user, settings, order_type="custom",
                            payment_method="bank_transfer", lines=lines)
    assert e.value.status_code == 400
    # lower the minimum and it goes through, priced to the whole rupee
    settings.min_custom_order_paisa = 10_000
    order = billing.place_order(db, CATALOG, org, user, settings, order_type="custom",
                                payment_method="bank_transfer", lines=lines)
    assert order.total_paisa == 28_000  # Rs 280.00
    assert order.credit_paisa == 28_000


def test_duplicate_reference_blocked() -> None:
    db = _session()
    org, user, pkg = _setup(db)
    o1 = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                             payment_method="bank_transfer", package_id=pkg.id)
    billing.upload_proof(db, org, user, o1, _settings(db), method="bank_transfer", amount_paisa=500_000,
                         reference="TXN-1")
    o2 = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                             payment_method="bank_transfer", package_id=pkg.id)
    with pytest.raises(HTTPException) as e:
        billing.upload_proof(db, org, user, o2, _settings(db), method="bank_transfer", amount_paisa=500_000,
                             reference="TXN-1")  # same reference
    assert e.value.status_code == 409


def test_full_happy_path_credits_and_provisions_once() -> None:
    db = _session()
    org, user, pkg = _setup(db)
    reviewer = User(organization_id=org.id, email="rev@tmc", name="Rev", password_hash="x",
                    is_payment_reviewer=True)
    db.add(reviewer)
    db.flush()
    provisioned: list[str] = []

    def provision(_db, o):
        provisioned.append(o.id)

    # order 1
    o1 = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                             payment_method="bank_transfer", package_id=pkg.id)
    billing.upload_proof(db, org, user, o1, _settings(db), method="bank_transfer", amount_paisa=500_000,
                         reference="TXN-A")
    assert o1.status == order_status.UNDER_REVIEW
    billing.approve(db, org, o1, reviewer, provision=provision)
    assert o1.status == order_status.BALANCE_CREDITED
    assert ledger.balance_paisa(db, org) == 500_000
    assert o1.receipt_url and o1.tax_invoice_url
    assert provisioned == [org.id]  # provisioned on first paid order

    # order 2: credited again, but provisioning does NOT run a second time
    o2 = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                             payment_method="bank_transfer", package_id=pkg.id)
    billing.upload_proof(db, org, user, o2, _settings(db), method="bank_transfer", amount_paisa=500_000,
                         reference="TXN-B")
    billing.approve(db, org, o2, reviewer, provision=provision)
    assert ledger.balance_paisa(db, org) == 1_000_000
    assert provisioned == [org.id]  # still only once


def test_approve_short_payment_refused_but_withholding_allowed() -> None:
    db = _session()
    org, user, pkg = _setup(db)
    reviewer = User(organization_id=org.id, email="rev@tmc", name="Rev", password_hash="x",
                    is_payment_reviewer=True)
    db.add(reviewer)
    db.flush()
    order = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                               payment_method="bank_transfer", package_id=pkg.id)
    # paid Rs 4,500 of Rs 5,000, no withholding certificate -> cannot approve
    billing.upload_proof(db, org, user, order, _settings(db), method="bank_transfer", amount_paisa=450_000,
                         reference="TXN-C")
    with pytest.raises(HTTPException) as e:
        billing.approve(db, org, order, reviewer)
    assert e.value.status_code == 409
    # the Rs 500 gap is withholding tax, certified -> approve credits the full amount
    order.status = order_status.UNDER_REVIEW  # (same state; upload above already set it)
    proof = billing._latest_proof(db, order)
    proof.wht_amount_paisa = 50_000
    billing.approve(db, org, order, reviewer)
    assert order.status == order_status.BALANCE_CREDITED
    assert ledger.balance_paisa(db, org) == 500_000  # full credit despite short cash


def test_reject_sets_reason_and_status() -> None:
    db = _session()
    org, user, pkg = _setup(db)
    reviewer = User(organization_id=org.id, email="rev@tmc", name="Rev", password_hash="x",
                    is_payment_reviewer=True)
    db.add(reviewer)
    db.flush()
    order = billing.place_order(db, CATALOG, org, user, _settings(db), order_type="standard",
                               payment_method="bank_transfer", package_id=pkg.id)
    billing.upload_proof(db, org, user, order, _settings(db), method="bank_transfer", amount_paisa=500_000,
                         reference="TXN-D")
    billing.reject(db, order, reviewer, reason="reference already used")
    assert order.status == order_status.REJECTED
    proof = billing._latest_proof(db, order)
    assert proof.status == "rejected" and proof.reason == "reference already used"
    # customer can upload a new proof: rejected -> under_review
    billing.upload_proof(db, org, user, order, _settings(db), method="bank_transfer", amount_paisa=500_000,
                         reference="TXN-E")
    assert order.status == order_status.UNDER_REVIEW


def test_trial_key_public_vs_company_domain() -> None:
    # A public mailbox is keyed per person (the full address); a company domain is keyed per company.
    assert ledger.trial_key("Alice@Gmail.com") == "alice@gmail.com"
    assert ledger.trial_key("bob@gmail.com") != ledger.trial_key("alice@gmail.com")
    assert ledger.trial_key("a@acme.com") == "acme.com" == ledger.trial_key("b@acme.com")


def test_trial_is_per_person_on_public_domains_but_per_company_otherwise() -> None:
    db = _session()
    settings = _settings(db)

    def activate(slug: str, email: str, phone: str = "") -> int:
        org = Organization(name=slug, slug=slug, activation_status="activated")
        db.add(org)
        db.flush()
        grant = ledger.grant_trial(db, org, settings, email_domain=ledger.trial_key(email), phone=phone)
        db.flush()
        return grant.amount_paisa if grant else 0

    # Two different gmail people both get a trial; the same person twice does not.
    assert activate("p1", "alice@gmail.com") == settings.trial_amount_paisa
    assert activate("p2", "bob@gmail.com") == settings.trial_amount_paisa
    assert activate("p3", "alice@gmail.com") == 0
    # Same company domain: only the first gets a trial.
    assert activate("c1", "x@acme.com") == settings.trial_amount_paisa
    assert activate("c2", "y@acme.com") == 0
    # Phone also dedups an individual across addresses.
    assert activate("ph1", "z@acme2.com", phone="+92300") == settings.trial_amount_paisa
    assert activate("ph2", "other@acme3.com", phone="+92300") == 0


def test_seed_default_packages_is_idempotent_and_skips_when_present() -> None:
    db = _session()
    assert db.scalar(select(func.count()).select_from(Package)) == 0
    added = app_settings.seed_default_packages(db)
    assert added == len(app_settings.DEFAULT_PACKAGES) >= 1
    names = db.scalars(select(Package.name).order_by(Package.sort_order)).all()
    assert names[0] == "Starter" and all(p.is_active for p in db.scalars(select(Package)))

    # Running again adds nothing; a catalogue that already has a package is left untouched.
    assert app_settings.seed_default_packages(db) == 0
    assert db.scalar(select(func.count()).select_from(Package)) == len(app_settings.DEFAULT_PACKAGES)
