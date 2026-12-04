"""Platform-operator configuration for the billing journey: the admin-editable business values (tax rate,
bank and pay-order details, trial, the hour windows) and the standard top-up packages. No business value is
hard-coded; these routes are how an operator sets them. The Settings screen uses `unconfigured` to flag what
still needs filling before the journey works end to end.
"""

import csv
import io
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import app_settings, audit, ledger, money
from app.api.billing import order_view
from app.db import now
from app.deps import DB, PlatformAdmin
from app.models import AppSettings, LedgerEntry, Order, Organization, Package

router = APIRouter(tags=["admin-billing"])


# ------------------------------------------------------------------------------------------------------------
# App settings
# ------------------------------------------------------------------------------------------------------------

class SettingsUpdate(BaseModel):
    """Every field optional: only those sent are changed (PATCH semantics)."""

    tax_rate: float | None = Field(None, ge=0, le=1)
    bank_account_title: str | None = Field(None, max_length=200)
    bank_name: str | None = Field(None, max_length=200)
    bank_branch: str | None = Field(None, max_length=200)
    bank_account_number: str | None = Field(None, max_length=64)
    bank_iban: str | None = Field(None, max_length=64)
    pay_order_payee: str | None = Field(None, max_length=200)
    office_address: str | None = Field(None, max_length=400)
    min_custom_order_paisa: int | None = Field(None, ge=0)
    trial_amount_paisa: int | None = Field(None, ge=0)
    trial_days: int | None = Field(None, ge=0)
    order_hold_hours: int | None = Field(None, ge=1)
    review_hours: int | None = Field(None, ge=1)
    escalation_hours: int | None = Field(None, ge=1)
    zero_balance_buffer_paisa: int | None = Field(None, ge=0)


def settings_view(row: AppSettings) -> dict:
    fields = ("tax_rate", "bank_account_title", "bank_name", "bank_branch", "bank_account_number", "bank_iban",
              "pay_order_payee", "office_address", "min_custom_order_paisa", "trial_amount_paisa", "trial_days",
              "order_hold_hours", "review_hours", "escalation_hours", "zero_balance_buffer_paisa", "updated_at")
    view = {name: getattr(row, name) for name in fields}
    view["unconfigured"] = app_settings.unconfigured(row)
    return view


@router.get("/admin/settings")
def get_settings(operator: PlatformAdmin, db: DB) -> dict:
    return settings_view(app_settings.get_settings_row(db))


@router.put("/admin/settings")
def update_settings(body: SettingsUpdate, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    row = app_settings.get_settings_row(db)
    changes = body.model_dump(exclude_unset=True)
    for name, value in changes.items():
        setattr(row, name, value)
    row.updated_at = now()
    audit.record(db, request, operator, "settings.update", "app_settings", actor_type="admin",
                 entity="app_settings", fields=sorted(changes))
    db.commit()
    return settings_view(row)


# ------------------------------------------------------------------------------------------------------------
# Standard packages
# ------------------------------------------------------------------------------------------------------------

class PackageBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    credit_paisa: int = Field(ge=0)
    price_paisa: int = Field(ge=0)
    bonus_credit_paisa: int = Field(0, ge=0)
    validity_days: int | None = Field(None, ge=1)
    sort_order: int = 0
    is_active: bool = True


class PackagePatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=120)
    credit_paisa: int | None = Field(None, ge=0)
    price_paisa: int | None = Field(None, ge=0)
    bonus_credit_paisa: int | None = Field(None, ge=0)
    validity_days: int | None = Field(None, ge=1)
    sort_order: int | None = None
    is_active: bool | None = None


def package_view(p: Package) -> dict:
    return {"id": p.id, "name": p.name, "credit_paisa": p.credit_paisa, "price_paisa": p.price_paisa,
            "bonus_credit_paisa": p.bonus_credit_paisa, "validity_days": p.validity_days,
            "sort_order": p.sort_order, "is_active": p.is_active, "created_at": p.created_at}


def _package(db: Session, package_id: str) -> Package:
    package = db.get(Package, package_id)
    if package is None:
        raise HTTPException(404, "Package not found")
    return package


@router.get("/admin/packages")
def list_packages(operator: PlatformAdmin, db: DB) -> list[dict]:
    rows = db.scalars(select(Package).order_by(Package.sort_order, Package.price_paisa))
    return [package_view(p) for p in rows]


@router.post("/admin/packages", status_code=201)
def create_package(body: PackageBody, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    package = Package(**body.model_dump())
    db.add(package)
    db.flush()
    audit.record(db, request, operator, "package.create", package.name, actor_type="admin",
                 entity="package", entity_id=package.id)
    db.commit()
    return package_view(package)


@router.patch("/admin/packages/{package_id}")
def update_package(package_id: str, body: PackagePatch, request: Request, operator: PlatformAdmin,
                   db: DB) -> dict:
    package = _package(db, package_id)
    for name, value in body.model_dump(exclude_unset=True).items():
        setattr(package, name, value)
    audit.record(db, request, operator, "package.update", package.name, actor_type="admin",
                 entity="package", entity_id=package.id)
    db.commit()
    return package_view(package)


@router.delete("/admin/packages/{package_id}")
def delete_package(package_id: str, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    """A package that orders already reference is deactivated (so its history reads), never hard-deleted.
    One with no orders is removed outright."""
    package = _package(db, package_id)
    used = db.scalar(select(func.count()).select_from(Order).where(Order.package_id == package_id))
    if used:
        package.is_active = False
        audit.record(db, request, operator, "package.deactivate", package.name, actor_type="admin",
                     entity="package", entity_id=package.id)
        db.commit()
        return {"id": package.id, "deactivated": True}
    audit.record(db, request, operator, "package.delete", package.name, actor_type="admin",
                 entity="package", entity_id=package.id)
    db.delete(package)
    db.commit()
    return {"id": package_id, "deleted": True}


# ------------------------------------------------------------------------------------------------------------
# Customers: billing detail, ledger, and manual balance adjustments
# ------------------------------------------------------------------------------------------------------------

LEDGER_LABEL = {
    ledger.TOPUP: "Top-up", ledger.TRIAL: "Trial credit", ledger.USAGE: "Usage",
    ledger.TRIAL_EXPIRY: "Trial expiry", ledger.ADJUSTMENT: "Adjustment",
}


def _org(db: Session, org_id: str) -> Organization:
    org = db.get(Organization, org_id)
    if org is None:
        raise HTTPException(404, "Customer not found.")
    return org


def ledger_view(e: LedgerEntry) -> dict:
    return {"id": e.id, "type": e.type, "label": LEDGER_LABEL.get(e.type, e.type),
            "amount_paisa": e.amount_paisa, "amount": money.format_rupees(e.amount_paisa),
            "created_at": e.created_at}


def customer_billing_view(db: Session, org: Organization, *, limit: int = 100) -> dict:
    balance = ledger.balance_paisa(db, org)
    entries = db.scalars(select(LedgerEntry).where(LedgerEntry.organization_id == org.id)
                         .order_by(LedgerEntry.id.desc()).limit(min(max(limit, 1), 500)))
    return {
        "id": org.id, "customer_id": org.customer_id, "name": org.name,
        "account_type": org.account_type, "activation_status": org.activation_status,
        "balance_paisa": balance, "balance": money.format_rupees(balance),
        "trial_remaining_paisa": ledger.trial_remaining_paisa(db, org),
        "ledger": [ledger_view(e) for e in entries],
    }


@router.get("/admin/organizations/{org_id}/billing")
def customer_billing(org_id: str, operator: PlatformAdmin, db: DB, limit: int = 100) -> dict:
    """A customer's balance, trial and ledger history, for the admin Customers screen."""
    return customer_billing_view(db, _org(db, org_id), limit=limit)


class Adjustment(BaseModel):
    amount_paisa: int = Field(description="positive credits, negative debits")
    reason: str = Field(min_length=1, max_length=400)


@router.post("/admin/organizations/{org_id}/adjustment")
def adjust_balance(org_id: str, body: Adjustment, request: Request, operator: PlatformAdmin, db: DB) -> dict:
    """Manually credit (positive) or debit (negative) a customer's balance, with a required reason. A debit
    can take the balance to zero but never negative."""
    org = _org(db, org_id)
    if body.amount_paisa == 0:
        raise HTTPException(400, "Enter a non-zero amount.")
    balance = ledger.balance_paisa(db, org)
    if balance + body.amount_paisa < 0:
        raise HTTPException(400, f"That debit exceeds the balance ({money.format_rupees(balance)}).")
    ledger.record_adjustment(db, org, body.amount_paisa)
    audit.record(db, request, operator, "billing.adjustment", org.customer_id or org.id, actor_type="admin",
                 entity="organization", entity_id=org.id, amount_paisa=body.amount_paisa, reason=body.reason)
    db.commit()
    return customer_billing_view(db, org)


# ------------------------------------------------------------------------------------------------------------
# Orders: the platform-wide order list, with filters and CSV export
# ------------------------------------------------------------------------------------------------------------

ORDER_STATUSES = ("awaiting_payment", "under_review", "approved", "balance_credited", "rejected", "cancelled")
PAYMENT_METHODS = ("bank_transfer", "pay_order")


def _orders_query(status: str | None, payment_method: str | None, customer_id: str | None):
    q = select(Order, Organization).join(Organization, Organization.id == Order.organization_id)
    if status:
        q = q.where(Order.status == status)
    if payment_method:
        q = q.where(Order.payment_method == payment_method)
    if customer_id:
        q = q.where(Organization.customer_id == customer_id)
    return q.order_by(Order.created_at.desc())


def admin_order_row(db: Session, order: Order, org: Organization) -> dict:
    view = order_view(db, order)
    view["organization"] = {"id": org.id, "name": org.name, "customer_id": org.customer_id}
    return view


@router.get("/admin/orders")
def list_all_orders(operator: PlatformAdmin, db: DB, status: str | None = None,
                    payment_method: str | None = None, customer_id: str | None = None,
                    limit: int = 200) -> list[dict]:
    """Every order across all customers, newest first, filterable by status, method and Customer ID."""
    rows = db.execute(_orders_query(status, payment_method, customer_id).limit(min(max(limit, 1), 1000))).all()
    return [admin_order_row(db, o, org) for o, org in rows]


@router.get("/admin/orders.csv")
def export_orders_csv(operator: PlatformAdmin, db: DB, status: str | None = None,
                      payment_method: str | None = None, customer_id: str | None = None) -> Response:
    """The same filtered order list as a CSV download."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["order_number", "customer_id", "organisation", "type", "payment_method", "status",
                     "total_rupees", "net_rupees", "tax_rupees", "credit_rupees", "placed_utc"])
    for order, org in db.execute(_orders_query(status, payment_method, customer_id)).all():
        writer.writerow([
            order.order_number, org.customer_id or "", org.name, order.type, order.payment_method, order.status,
            f"{order.total_paisa / 100:.2f}", f"{order.net_paisa / 100:.2f}", f"{order.tax_paisa / 100:.2f}",
            f"{order.credit_paisa / 100:.2f}",
            datetime.fromtimestamp(order.created_at, UTC).isoformat(timespec="seconds"),
        ])
    return Response(content=buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=orders.csv"})
