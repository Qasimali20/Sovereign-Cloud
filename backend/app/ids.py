"""Human-facing identifiers: Customer IDs (TMC-C-000123, assigned at signup, never reused) and order numbers
(TMC-2026-000123, unique and sequential). Both derive the next value from the highest existing one."""

import re
import time
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Order, Organization

_TRAILING = re.compile(r"(\d+)$")


def _max_trailing(values: Iterable[str | None]) -> int:
    best = 0
    for value in values:
        if value and (m := _TRAILING.search(value)):
            best = max(best, int(m.group(1)))
    return best


def next_customer_id(db: Session) -> str:
    existing = db.scalars(select(Organization.customer_id).where(Organization.customer_id.is_not(None)))
    return f"TMC-C-{_max_trailing(existing) + 1:06d}"


def next_order_number(db: Session, year: int | None = None) -> str:
    year = year or time.gmtime().tm_year
    existing = db.scalars(select(Order.order_number))
    return f"TMC-{year}-{_max_trailing(existing) + 1:06d}"
