"""Admin-editable business values (the app_settings singleton). No business value is hard-coded: code reads
them from here, and anything still unset is reported by `unconfigured()` so the admin Settings screen can
flag it (spec: "If a value is missing, add a clearly named setting and flag it")."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AppSettings, Package

SINGLETON_ID = "singleton"

# Default standard top-up packages for a fresh deployment. Price includes tax; credit is what lands on the
# balance; larger tiers carry promotional bonus credit. Admins can edit, reorder, deactivate or delete these.
DEFAULT_PACKAGES = (
    # name,       price_paisa,   credit_paisa,  bonus_paisa, validity_days, sort_order
    ("Starter",      500_000,       500_000,           0,          None,        1),
    ("Growth",     1_000_000,     1_000_000,      50_000,          None,        2),
    ("Business",   2_500_000,     2_500_000,     200_000,          None,        3),
    ("Scale",      5_000_000,     5_000_000,     500_000,          None,        4),
)

# Values that have no safe default and must be set by an admin before the journey works end to end.
# tax_rate, trial amount/days and the various hour windows come with the defaults named in the spec.
REQUIRED_BEFORE_LIVE = (
    "bank_account_title", "bank_name", "bank_account_number", "bank_iban", "pay_order_payee", "office_address",
)


def get_settings_row(db: Session) -> AppSettings:
    """The single app_settings row, created with spec defaults the first time it is read."""
    row = db.get(AppSettings, SINGLETON_ID)
    if row is None:
        row = AppSettings(id=SINGLETON_ID)
        db.add(row)
        db.flush()
    return row


def seed_default_packages(db: Session) -> int:
    """Create the default standard packages when the catalogue is empty, so a new deployment has something to
    buy. Idempotent: once any package exists (even a deleted/deactivated one), it does nothing."""
    if db.scalar(select(func.count()).select_from(Package)):
        return 0
    for name, price, credit, bonus, validity, order in DEFAULT_PACKAGES:
        db.add(Package(name=name, price_paisa=price, credit_paisa=credit, bonus_credit_paisa=bonus,
                       validity_days=validity, sort_order=order))
    db.commit()
    return len(DEFAULT_PACKAGES)


def unconfigured(row: AppSettings) -> list[str]:
    """Business values an admin still needs to set. The Settings screen flags these; placing an order that
    needs them (e.g. bank details on the payment page) should warn until they are filled."""
    missing = [name for name in REQUIRED_BEFORE_LIVE if not str(getattr(row, name)).strip()]
    if row.min_custom_order_paisa <= 0:
        missing.append("min_custom_order_paisa")
    return missing
