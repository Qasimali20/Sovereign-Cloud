"""The order-status gatekeeper: only table transitions are allowed, and every attempt writes an audit event
(acceptance: 'Every transition not in the transition table is refused, and every change writes an audit')."""

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import order_status as st
from app.db import Base
from app.models import AuditEvent, Order, Organization


def _session() -> Session:
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return Session(engine)


def _order(db: Session, status: str = st.AWAITING_PAYMENT) -> Order:
    org = Organization(name="Acme", slug="acme", customer_id="TMC-C-000001")
    db.add(org)
    db.flush()
    order = Order(order_number="TMC-2026-000001", organization_id=org.id, type="standard",
                  payment_method="bank_transfer", total_paisa=500_000, net_paisa=431_034, tax_paisa=68_966,
                  tax_rate=0.16, credit_paisa=500_000, status=status)
    db.add(order)
    db.flush()
    return order


def test_transition_table_matches_spec() -> None:
    assert st.can_transition(st.AWAITING_PAYMENT, st.UNDER_REVIEW)
    assert st.can_transition(st.UNDER_REVIEW, st.APPROVED)
    assert st.can_transition(st.APPROVED, st.BALANCE_CREDITED)
    assert st.can_transition(st.CANCELLED, st.AWAITING_PAYMENT)   # reviewer reopens a lapsed order
    assert st.can_transition(st.REJECTED, st.UNDER_REVIEW)        # customer re-uploads
    assert not st.can_transition(st.AWAITING_PAYMENT, st.APPROVED)   # can't skip review
    assert not st.can_transition(st.BALANCE_CREDITED, st.UNDER_REVIEW)  # terminal


def test_valid_transition_moves_and_audits() -> None:
    db = _session()
    order = _order(db)
    st.apply_transition(db, order, st.UNDER_REVIEW, actor=None, actor_type="customer")
    assert order.status == st.UNDER_REVIEW
    ev = db.scalars(select(AuditEvent)).all()
    assert len(ev) == 1
    assert ev[0].action == "order.under_review"
    assert ev[0].entity == "order" and ev[0].entity_id == "TMC-2026-000001"
    assert ev[0].from_status == st.AWAITING_PAYMENT and ev[0].to_status == st.UNDER_REVIEW


def test_invalid_transition_refused_and_logged() -> None:
    db = _session()
    order = _order(db)
    with pytest.raises(st.InvalidTransition):
        st.apply_transition(db, order, st.APPROVED, actor=None, actor_type="customer")
    assert order.status == st.AWAITING_PAYMENT  # unchanged
    ev = db.scalars(select(AuditEvent)).all()
    assert len(ev) == 1 and ev[0].action == "order.transition_refused"
    assert ev[0].to_status == st.APPROVED


def test_happy_path_chain() -> None:
    db = _session()
    order = _order(db)
    for to in (st.UNDER_REVIEW, st.APPROVED, st.BALANCE_CREDITED):
        st.apply_transition(db, order, to, actor=None)
    assert order.status == st.BALANCE_CREDITED
    assert len(db.scalars(select(AuditEvent)).all()) == 3
