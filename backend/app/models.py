"""Platform state: organizations → users and projects → resources → operations, plus metering records."""

from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, new_id, now


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    slug: Mapped[str] = mapped_column(String(63), unique=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)

    # Customer identity and activation (billing journey). customer_id is assigned at signup and never changes.
    customer_id: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    account_type: Mapped[str] = mapped_column(String(16), default="business", server_default="business")
    company_name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    department: Mapped[str] = mapped_column(String(120), default="", server_default="")
    activation_status: Mapped[str] = mapped_column(String(16), default="registered", server_default="registered")
    # Billing profile, collected during account activation; printed on invoices.
    legal_name: Mapped[str] = mapped_column(String(200), default="", server_default="")
    ntn: Mapped[str] = mapped_column(String(32), default="", server_default="")
    strn: Mapped[str] = mapped_column(String(32), default="", server_default="")
    billing_address: Mapped[str] = mapped_column(String(400), default="", server_default="")
    city: Mapped[str] = mapped_column(String(120), default="", server_default="")
    billing_contact_name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    billing_contact_email: Mapped[str] = mapped_column(String(254), default="", server_default="")
    billing_contact_phone: Mapped[str] = mapped_column(String(32), default="", server_default="")
    technical_contact: Mapped[str] = mapped_column(String(254), default="", server_default="")
    po_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Cached balance in paisa (the truth is the sum of ledger_entries; this is kept in step for speed).
    balance_cache_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    # Customer-set low-balance alert threshold in paisa (0 = off). Alerts fire at this amount, at 20% of it,
    # and at zero. balance_alert_level records the most severe level already notified ("" | low | critical |
    # empty), reset when the balance recovers, so each crossing notifies once.
    low_balance_threshold_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    balance_alert_level: Mapped[str] = mapped_column(String(16), default="", server_default="")


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), default="member")  # admin | member (within the organisation)
    # owner | member: the first user to sign up for a company is its owner (billing journey).
    org_role: Mapped[str] = mapped_column(String(16), default="member", server_default="member")
    phone: Mapped[str] = mapped_column(String(32), default="", server_default="")
    phone_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # TMC operators: can create and list customer organisations. Never granted through the API.
    is_platform_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # A TMC staff role that may work the payment-verification queue without full platform admin.
    is_payment_reviewer: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # A per-member spend allocation (budget) in paisa, set by an org admin. None = no cap (admins/owners see
    # and spend against the whole organisation balance). A member with an allocation sees only their own
    # allocation and usage, and their metered calls are blocked once they have spent it.
    allocation_paisa: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    # Set when someone else chose the password (new user, reset): the console asks for a new one first.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Tokens issued before this moment are rejected, so a password change signs out every other session.
    password_changed_at: Mapped[float] = mapped_column(Float, default=0, server_default="0")
    created_at: Mapped[float] = mapped_column(Float, default=now)

    organization: Mapped[Organization] = relationship(lazy="joined")


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("organization_id", "name"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(63))
    namespace: Mapped[str] = mapped_column(String(63), unique=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)


class Resource(Base):
    """A VM, database or LLM endpoint. `spec` is copied from the catalogue at create time, prices included,
    so later catalogue changes never alter what an existing resource is or re-price its history."""

    __tablename__ = "resources"
    __table_args__ = (Index("ix_resources_project_kind", "project_id", "kind"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))  # vm | database | llm
    name: Mapped[str] = mapped_column(String(63))
    k8s_name: Mapped[str] = mapped_column(String(63))
    namespace: Mapped[str] = mapped_column(String(63))
    spec: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(16), default="provisioning")  # provisioning|running|stopped|error
    status_detail: Mapped[str] = mapped_column(String(500), default="")
    connection: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    # LLM endpoints only: the key is looked up by hash and kept encrypted so the console can show it again.
    api_key_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    api_key_encrypted: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Who created it: told when it becomes ready or fails. Kept as an id so removing the user keeps the resource.
    created_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    deleted_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class Operation(Base):
    __tablename__ = "operations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(16))  # create
    status: Mapped[str] = mapped_column(String(16), default="running")  # running | succeeded | failed
    error: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[float] = mapped_column(Float, default=now)
    finished_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class UsageSample(Base):
    """One meter reading of a running VM or database. `seconds` is the interval it covers, so usage is the
    sum of footprint × seconds regardless of how often the sampler ran."""

    __tablename__ = "usage_samples"
    __table_args__ = (Index("ix_usage_samples_project_at", "project_id", "sampled_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    sampled_at: Mapped[float] = mapped_column(Float, default=now)
    seconds: Mapped[float] = mapped_column(Float)
    vcpu: Mapped[float] = mapped_column(Float)
    memory_gb: Mapped[float] = mapped_column(Float)
    storage_gb: Mapped[float] = mapped_column(Float, default=0)


class TokenUsage(Base):
    __tablename__ = "token_usage"
    __table_args__ = (Index("ix_token_usage_project_at", "project_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    resource_id: Mapped[str] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    input_tokens: Mapped[int] = mapped_column(Integer)
    output_tokens: Mapped[int] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(16))  # playground | api


class AuditEvent(Base):
    """Append-only record of who did what. Never updated or deleted by the application."""

    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_events_org_at", "organization_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    # Null for events with no organisation yet (a failed sign-in for an unknown login).
    organization_id: Mapped[str | None] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    actor_id: Mapped[str | None] = mapped_column(String(32), nullable=True)  # kept even if the user is removed
    actor: Mapped[str] = mapped_column(String(254))  # login at the time, so the record reads on its own
    action: Mapped[str] = mapped_column(String(48))  # e.g. vm.create, user.reset_password, auth.login_failed
    target: Mapped[str] = mapped_column(String(200), default="")
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    ip: Mapped[str] = mapped_column(String(64), default="")
    # Billing journey: every order status change and admin action is recorded with its before/after.
    # actor_type is one of customer | admin | system | user.
    actor_type: Mapped[str] = mapped_column(String(16), default="user", server_default="user")
    entity: Mapped[str] = mapped_column(String(32), default="", server_default="")  # e.g. order, payment_proof
    entity_id: Mapped[str] = mapped_column(String(64), default="", server_default="")
    from_status: Mapped[str] = mapped_column(String(32), default="", server_default="")
    to_status: Mapped[str] = mapped_column(String(32), default="", server_default="")


class AccessRequest(Base):
    """A tenant asking for a service that is not self-service yet."""

    __tablename__ = "access_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    requester: Mapped[str] = mapped_column(String(254))
    service: Mapped[str] = mapped_column(String(64))
    message: Mapped[str] = mapped_column(String(2000), default="")
    status: Mapped[str] = mapped_column(String(16), default="open")  # open | handled
    created_at: Mapped[float] = mapped_column(Float, default=now)
    handled_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class Notification(Base):
    """Something a user should know about, shown under the bell in the console."""

    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_created", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    created_at: Mapped[float] = mapped_column(Float, default=now)
    level: Mapped[str] = mapped_column(String(16), default="info")  # info | success | warning | error
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(1000), default="")
    link: Mapped[str] = mapped_column(String(200), default="")  # a console path, e.g. /vms/<id>
    read_at: Mapped[float | None] = mapped_column(Float, nullable=True)


# ---------------------------------------------------------------------------------------------------------
# Billing journey: signup -> activation -> prepaid top-up orders -> payment proof -> review -> credit.
# Money is whole paisa (see app.money). Balance is the sum of ledger_entries, cached on the organisation.
# ---------------------------------------------------------------------------------------------------------


class Invitation(Base):
    """An owner invites a colleague into the same organisation (same Customer ID)."""

    __tablename__ = "invitations"
    __table_args__ = (Index("ix_invitations_org", "organization_id"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(254))
    role: Mapped[str] = mapped_column(String(16), default="member")  # member | admin within the org
    token: Mapped[str] = mapped_column(String(64), unique=True, default=new_id)
    created_at: Mapped[float] = mapped_column(Float, default=now)
    expires_at: Mapped[float] = mapped_column(Float)
    accepted_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class Package(Base):
    """A standard top-up package admins manage. Price includes tax; credit is what lands on the balance."""

    __tablename__ = "packages"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    credit_paisa: Mapped[int] = mapped_column(BigInteger)
    bonus_credit_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    price_paisa: Mapped[int] = mapped_column(BigInteger)
    validity_days: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = no expiry
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[float] = mapped_column(Float, default=now)


class Order(Base):
    """A prepaid top-up. Prices and the tax rate are copied on at placement, so later changes never apply."""

    __tablename__ = "orders"
    __table_args__ = (Index("ix_orders_org_created", "organization_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    order_number: Mapped[str] = mapped_column(String(32), unique=True)  # e.g. TMC-2026-000123
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    type: Mapped[str] = mapped_column(String(16))  # standard | custom
    package_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    payment_method: Mapped[str] = mapped_column(String(16))  # bank_transfer | pay_order
    total_paisa: Mapped[int] = mapped_column(BigInteger)   # tax-inclusive amount payable
    net_paisa: Mapped[int] = mapped_column(BigInteger)     # total split: amount before tax
    tax_paisa: Mapped[int] = mapped_column(BigInteger)     # total split: the tax
    tax_rate: Mapped[float] = mapped_column(Float)         # copied from settings at placement
    credit_paisa: Mapped[int] = mapped_column(BigInteger)  # what the balance is credited on approval
    status: Mapped[str] = mapped_column(String(24), default="awaiting_payment")
    expires_at: Mapped[float | None] = mapped_column(Float, nullable=True)  # unpaid orders lapse at this time
    proforma_url: Mapped[str] = mapped_column(String(300), default="")
    receipt_url: Mapped[str] = mapped_column(String(300), default="")
    tax_invoice_url: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[float] = mapped_column(Float, default=now)


class OrderLine(Base):
    """One model line of a custom package. Rates are copied on at placement (per 1,000,000 tokens, paisa)."""

    __tablename__ = "order_lines"
    __table_args__ = (Index("ix_order_lines_order", "order_id"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    model_id: Mapped[str] = mapped_column(String(64))
    input_tokens: Mapped[int] = mapped_column(BigInteger)
    output_tokens: Mapped[int] = mapped_column(BigInteger)
    input_rate_paisa_per_1m: Mapped[int] = mapped_column(BigInteger)
    output_rate_paisa_per_1m: Mapped[int] = mapped_column(BigInteger)
    line_total_paisa: Mapped[int] = mapped_column(BigInteger)


class PaymentProof(Base):
    """Evidence a customer uploads for an order. One order may have several over time; a reference is unique
    across all proofs so the same transaction can't be claimed twice."""

    __tablename__ = "payment_proofs"
    __table_args__ = (Index("ix_payment_proofs_order", "order_id"),)

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    method: Mapped[str] = mapped_column(String(16))  # bank_transfer | pay_order
    amount_paisa: Mapped[int] = mapped_column(BigInteger)
    payment_date: Mapped[float | None] = mapped_column(Float, nullable=True)
    bank: Mapped[str] = mapped_column(String(120), default="")
    reference: Mapped[str] = mapped_column(String(120), unique=True)  # unique across every proof
    files: Mapped[list[str]] = mapped_column(JSON, default=list)  # stored object keys
    note: Mapped[str] = mapped_column(String(1000), default="")
    wht_amount_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    wht_certificate_file: Mapped[str] = mapped_column(String(300), default="")
    status: Mapped[str] = mapped_column(String(16), default="submitted")  # submitted|withdrawn|accepted|rejected
    reviewer_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reason: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[float] = mapped_column(Float, default=now)
    decided_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class LedgerEntry(Base):
    """One rupee movement. Balance is the sum of these; every top-up, trial grant, usage batch, trial
    expiry and manual adjustment is a row. Usage is written in batches, not per request."""

    __tablename__ = "ledger_entries"
    __table_args__ = (Index("ix_ledger_org_created", "organization_id", "created_at"),)

    # BigInteger on Postgres; SQLite only autoincrements INTEGER, so use that variant for the test DB.
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(16))  # topup | trial | usage | trial_expiry | adjustment
    amount_paisa: Mapped[int] = mapped_column(BigInteger)  # positive credit, negative spend
    order_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    api_key_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    model_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tokens_in: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    tokens_out: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    expires_at: Mapped[float | None] = mapped_column(Float, nullable=True)  # trial credit expiry
    created_at: Mapped[float] = mapped_column(Float, default=now)


class TrialGrant(Base):
    """Enforces one free trial per company (email domain) or per individual (verified phone)."""

    __tablename__ = "trial_grants"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    organization_id: Mapped[str] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    email_domain: Mapped[str] = mapped_column(String(254), default="", index=True)
    phone: Mapped[str] = mapped_column(String(32), default="", index=True)
    granted_at: Mapped[float] = mapped_column(Float, default=now)
    expires_at: Mapped[float] = mapped_column(Float)


class AppSettings(Base):
    """Admin-editable business values. One row (id='singleton'). No business value is hard-coded in code;
    anything still unset reads as empty/zero and the admin Settings screen flags it."""

    __tablename__ = "app_settings"

    id: Mapped[str] = mapped_column(String(16), primary_key=True, default="singleton")
    tax_rate: Mapped[float] = mapped_column(Float, default=0.16, server_default="0.16")
    bank_account_title: Mapped[str] = mapped_column(String(200), default="")
    bank_name: Mapped[str] = mapped_column(String(200), default="")
    bank_branch: Mapped[str] = mapped_column(String(200), default="")
    bank_account_number: Mapped[str] = mapped_column(String(64), default="")
    bank_iban: Mapped[str] = mapped_column(String(64), default="")
    pay_order_payee: Mapped[str] = mapped_column(String(200), default="")
    office_address: Mapped[str] = mapped_column(String(400), default="")
    min_custom_order_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    trial_amount_paisa: Mapped[int] = mapped_column(BigInteger, default=50000, server_default="50000")
    trial_days: Mapped[int] = mapped_column(Integer, default=14, server_default="14")
    order_hold_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24")
    review_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24")
    escalation_hours: Mapped[int] = mapped_column(Integer, default=20, server_default="20")
    zero_balance_buffer_paisa: Mapped[int] = mapped_column(BigInteger, default=0, server_default="0")
    updated_at: Mapped[float] = mapped_column(Float, default=now)
