"""Platform-operator configuration for the billing journey: the admin-editable business values (tax rate,
bank and pay-order details, trial, the hour windows) and the standard top-up packages. No business value is
hard-coded; these routes are how an operator sets them. The Settings screen uses `unconfigured` to flag what
still needs filling before the journey works end to end.
"""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import app_settings, audit
from app.db import now
from app.deps import DB, PlatformAdmin
from app.models import AppSettings, Order, Package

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
