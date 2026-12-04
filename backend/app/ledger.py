"""The balance is the sum of ledger_entries, cached on the organisation for speed. Every rupee added or
spent is one row: top-ups, the free trial, usage batches, the trial expiry, and manual adjustments.

Trial credit is spent before paid credit, so at expiry only the unspent trial is removed.
"""

import time

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import AppSettings, LedgerEntry, Order, Organization, Resource, TrialGrant

TOPUP = "topup"
TRIAL = "trial"
USAGE = "usage"
TRIAL_EXPIRY = "trial_expiry"
ADJUSTMENT = "adjustment"

# Trial credit is consumed by usage only. Manual operator adjustments (ADJUSTMENT, + or -) correct the
# overall paid balance and are deliberately left out of trial accounting, so a credit adjustment can never
# inflate the trial remaining and a debit never silently eats it.
TRIAL_CONSUMED_BY = (USAGE,)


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


def record_adjustment(db: Session, org: Organization, amount_paisa: int) -> LedgerEntry:
    """A manual operator correction to the balance: positive credits, negative debits."""
    return add_entry(db, org, ADJUSTMENT, amount_paisa)


def record_usage(db: Session, org: Organization, *, amount_paisa: int, model_id: str | None = None,
                 api_key_id: str | None = None, tokens_in: int = 0, tokens_out: int = 0) -> LedgerEntry:
    """Deduct a usage batch (amount_paisa given as a positive cost; stored negative)."""
    return add_entry(db, org, USAGE, -abs(amount_paisa), model_id=model_id, api_key_id=api_key_id,
                     tokens_in=tokens_in, tokens_out=tokens_out)


# Free public mailbox providers: a shared address here is one person, not one company, so their trial is
# keyed per individual (the full email) rather than per domain. A company domain is one trial per company.
PUBLIC_EMAIL_DOMAINS = frozenset({
    "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com", "outlook.com", "live.com",
    "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "zoho.com",
    "mail.com", "yandex.com", "pm.me",
})


def trial_key(email: str, account_type: str = "business") -> str:
    """The one-trial dedup key for an account. Individuals get one trial per person (the full email address),
    as do business signups on a public/personal mailbox (where the "domain" is not a company). A business on
    its own domain gets one trial per company (the domain)."""
    email = email.strip().lower()
    domain = email.split("@", 1)[1] if "@" in email else ""
    if account_type == "individual" or domain in PUBLIC_EMAIL_DOMAINS:
        return email
    return domain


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


def trial_remaining_paisa(db: Session, org: Organization) -> int:
    """Unspent trial credit (granted minus spend, never below zero). Trial is spent before paid credit."""
    granted = _sum(db, org.id, TRIAL) + _sum(db, org.id, TRIAL_EXPIRY)  # expiry rows are negative
    spent = -_sum(db, org.id, *TRIAL_CONSUMED_BY)
    return max(0, granted - spent)


def trial_expiry(db: Session, org: Organization) -> float | None:
    """When the organisation's trial runs out, but only while unspent trial credit remains. None once the
    trial is used up or was never granted — so a caller can show a "trial ending" prompt only when it matters."""
    if trial_remaining_paisa(db, org) <= 0:
        return None
    return db.scalar(select(func.min(TrialGrant.expires_at)).where(TrialGrant.organization_id == org.id))


def ever_credited(db: Session, org: Organization) -> bool:
    """Whether the organisation has ever received credit (a top-up or a trial). A balance of zero only means
    "run out" for these; a brand-new account that was never funded is simply not using the service yet."""
    return (_sum(db, org.id, TOPUP) + _sum(db, org.id, TRIAL)) > 0


def member_api_key_ids(db: Session, user_id: str) -> list[str]:
    """The resource (API key) ids a user created — how a member's own usage is attributed."""
    return list(db.scalars(select(Resource.id).where(Resource.created_by == user_id)))


def _usage_clauses(org_id: str, restrict_keys: list[str] | None):
    clauses = [LedgerEntry.organization_id == org_id, LedgerEntry.type == USAGE]
    if restrict_keys is not None:  # a member view: only their own API keys ([] → nothing)
        clauses.append(LedgerEntry.api_key_id.in_(restrict_keys))
    return clauses


def member_spend_paisa(db: Session, user_id: str) -> int:
    """Total spend (positive) on the resources a member created — what counts against their allocation."""
    keys = member_api_key_ids(db, user_id)
    if not keys:
        return 0
    stmt = select(func.coalesce(func.sum(-LedgerEntry.amount_paisa), 0)).where(
        LedgerEntry.type == USAGE, LedgerEntry.api_key_id.in_(keys))
    return int(db.scalar(stmt) or 0)


def spend_since_paisa(db: Session, org_id: str, since: float, restrict_keys: list[str] | None = None) -> int:
    """Total spend (as a positive number) since a moment, for the burn-rate estimate. `restrict_keys` scopes
    it to a member's own API keys."""
    stmt = select(func.coalesce(func.sum(-LedgerEntry.amount_paisa), 0)).where(
        *_usage_clauses(org_id, restrict_keys), LedgerEntry.created_at >= since)
    return int(db.scalar(stmt) or 0)


def _spend_grouped(db: Session, org_id: str, column, restrict_keys: list[str] | None = None):
    """Usage grouped by a column (model or API key): (key, spend_paisa, tokens_in, tokens_out)."""
    stmt = (select(column, func.coalesce(func.sum(-LedgerEntry.amount_paisa), 0),
                   func.coalesce(func.sum(LedgerEntry.tokens_in), 0),
                   func.coalesce(func.sum(LedgerEntry.tokens_out), 0))
            .where(*_usage_clauses(org_id, restrict_keys))
            .group_by(column).order_by(func.sum(-LedgerEntry.amount_paisa).desc()))
    return [(k, int(s), int(ti), int(to)) for k, s, ti, to in db.execute(stmt).all()]


def spend_by_model(db: Session, org_id: str, restrict_keys: list[str] | None = None):
    return _spend_grouped(db, org_id, LedgerEntry.model_id, restrict_keys)


def spend_by_api_key(db: Session, org_id: str, restrict_keys: list[str] | None = None):
    return _spend_grouped(db, org_id, LedgerEntry.api_key_id, restrict_keys)


# Low-balance alert levels, most severe last. The customer sets a threshold; 20% of it is the "critical"
# second warning, and zero is the hard stop (where usage also returns HTTP 402).
ALERT_ORDER = ("ok", "low", "critical", "empty")


def alert_level(balance_paisa: int, threshold_paisa: int) -> str:
    if balance_paisa <= 0:
        return "empty"
    if threshold_paisa > 0:
        if balance_paisa <= threshold_paisa // 5:
            return "critical"
        if balance_paisa <= threshold_paisa:
            return "low"
    return "ok"


def expire_trial(db: Session, org: Organization) -> LedgerEntry | None:
    """Remove whatever trial credit is unspent. Trial is spent before paid credit, so the leftover is
    trial_granted minus total spend (never below zero). Idempotent: a second call does nothing."""
    if _sum(db, org.id, TRIAL_EXPIRY) < 0:  # already expired
        return None
    granted = _sum(db, org.id, TRIAL)
    if granted <= 0:
        return None
    spent = -_sum(db, org.id, *TRIAL_CONSUMED_BY)  # positive total spent
    leftover = max(0, granted - spent)
    if leftover == 0:
        return None
    return add_entry(db, org, TRIAL_EXPIRY, -leftover)
