"""The balance is the sum of ledger_entries, cached on the organisation for speed. Every rupee added or
spent is one row: top-ups, the free trial, usage batches, the trial expiry, and manual adjustments.

Trial credit is spent before paid credit, so at expiry only the unspent trial is removed.
"""

import time

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import AppSettings, LedgerEntry, Order, Organization, TrialGrant

TOPUP = "topup"
TRIAL = "trial"
USAGE = "usage"
TRIAL_EXPIRY = "trial_expiry"
ADJUSTMENT = "adjustment"

SPEND_TYPES = (USAGE, ADJUSTMENT)  # negative movements that draw the trial down before paid credit


def _sum(db: Session, org_id: str, *types: str) -> int:
    stmt = select(func.coalesce(func.sum(LedgerEntry.amount_paisa), 0)).where(
        LedgerEntry.organization_id == org_id)
    if types:
        stmt = stmt.where(LedgerEntry.type.in_(types))
    return int(db.scalar(stmt) or 0)


def balance_paisa(db: Session, org: Organization) -> int:
    """Authoritative balance (sum of all entries); also refreshes the cache on the organisation."""
    total = _sum(db, org.id)
    org.balance_cache_paisa = total
    return total


def add_entry(db: Session, org: Organization, entry_type: str, amount_paisa: int, *,
              order_id: str | None = None, api_key_id: str | None = None, model_id: str | None = None,
              tokens_in: int = 0, tokens_out: int = 0, expires_at: float | None = None) -> LedgerEntry:
    entry = LedgerEntry(organization_id=org.id, type=entry_type, amount_paisa=amount_paisa, order_id=order_id,
                        api_key_id=api_key_id, model_id=model_id, tokens_in=tokens_in, tokens_out=tokens_out,
                        expires_at=expires_at)
    db.add(entry)
    org.balance_cache_paisa = (org.balance_cache_paisa or 0) + amount_paisa  # kept in step with the sum
    return entry


def credit_order(db: Session, org: Organization, order: Order) -> LedgerEntry:
    """Credit an approved order's amount to the balance (a top-up)."""
    return add_entry(db, org, TOPUP, order.credit_paisa, order_id=order.id)


def record_usage(db: Session, org: Organization, *, amount_paisa: int, model_id: str | None = None,
                 api_key_id: str | None = None, tokens_in: int = 0, tokens_out: int = 0) -> LedgerEntry:
    """Deduct a usage batch (amount_paisa given as a positive cost; stored negative)."""
    return add_entry(db, org, USAGE, -abs(amount_paisa), model_id=model_id, api_key_id=api_key_id,
                     tokens_in=tokens_in, tokens_out=tokens_out)


def has_trial(db: Session, *, email_domain: str = "", phone: str = "") -> bool:
    """A trial is one per company email domain or per verified individual phone."""
    clauses = []
    if email_domain:
        clauses.append(TrialGrant.email_domain == email_domain)
    if phone:
        clauses.append(TrialGrant.phone == phone)
    if not clauses:
        return False
    return db.scalar(select(func.count()).select_from(TrialGrant).where(or_(*clauses))) > 0


def grant_trial(db: Session, org: Organization, settings: AppSettings, *, email_domain: str = "",
                phone: str = "") -> LedgerEntry | None:
    """Grant the one-time free trial if this company/individual has not had one. Returns None if blocked."""
    if has_trial(db, email_domain=email_domain, phone=phone):
        return None
    expires_at = time.time() + settings.trial_days * 86400
    db.add(TrialGrant(organization_id=org.id, email_domain=email_domain, phone=phone, expires_at=expires_at))
    return add_entry(db, org, TRIAL, settings.trial_amount_paisa, expires_at=expires_at)


def expire_trial(db: Session, org: Organization) -> LedgerEntry | None:
    """Remove whatever trial credit is unspent. Trial is spent before paid credit, so the leftover is
    trial_granted minus total spend (never below zero). Idempotent: a second call does nothing."""
    if _sum(db, org.id, TRIAL_EXPIRY) < 0:  # already expired
        return None
    granted = _sum(db, org.id, TRIAL)
    if granted <= 0:
        return None
    spent = -_sum(db, org.id, *SPEND_TYPES)  # positive total spent
    leftover = max(0, granted - spent)
    if leftover == 0:
        return None
    return add_entry(db, org, TRIAL_EXPIRY, -leftover)
