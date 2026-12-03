"""Admin-editable business values (the app_settings singleton). No business value is hard-coded: code reads
them from here, and anything still unset is reported by `unconfigured()` so the admin Settings screen can
flag it (spec: "If a value is missing, add a clearly named setting and flag it")."""

from sqlalchemy.orm import Session

from app.models import AppSettings

SINGLETON_ID = "singleton"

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


def unconfigured(row: AppSettings) -> list[str]:
    """Business values an admin still needs to set. The Settings screen flags these; placing an order that
    needs them (e.g. bank details on the payment page) should warn until they are filled."""
    missing = [name for name in REQUIRED_BEFORE_LIVE if not str(getattr(row, name)).strip()]
    if row.min_custom_order_paisa <= 0:
        missing.append("min_custom_order_paisa")
    return missing
