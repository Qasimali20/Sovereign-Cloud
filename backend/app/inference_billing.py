"""Prepaid enforcement on the inference path.

A customer's API key stops serving once their prepaid balance is at or below the buffer (402), and every
metered call is deducted from the balance as a ledger usage entry so the balance is always the sum of
ledger_entries. Only organisations on the billing journey are affected: an organisation is "prepaid" once it
has a Customer ID. Internal and platform endpoints (no Customer ID) are neither gated nor deducted, so the
console's own endpoints and the test fixtures keep working without a balance.
"""

from sqlalchemy.orm import Session, sessionmaker

from app import app_settings, ledger, money
from app.models import Organization, Project, Resource, User


def _org(db: Session, resource: Resource) -> Organization | None:
    project = db.get(Project, resource.project_id)
    return db.get(Organization, project.organization_id) if project else None


def is_prepaid(org: Organization | None) -> bool:
    """On the billing journey: a Customer ID is assigned at signup and never removed."""
    return org is not None and org.customer_id is not None


def member_cap_reached(db: Session, resource: Resource) -> bool:
    """True when the endpoint's creator is a member with a spend allocation they have used up. Members with
    no allocation (and admins/owners) are not capped here — they are bounded only by the org balance."""
    creator = db.get(User, resource.created_by) if resource.created_by else None
    if creator is None or creator.allocation_paisa is None:
        return False
    return ledger.member_spend_paisa(db, creator.id) >= creator.allocation_paisa


def balance_exhausted(db: Session, resource: Resource) -> bool:
    """True when the endpoint may not serve: a prepaid customer whose org balance is at or below the buffer,
    or whose creating member has spent their allocation."""
    org = _org(db, resource)
    if not is_prepaid(org):
        return False
    settings = app_settings.get_settings_row(db)
    if ledger.balance_paisa(db, org) <= settings.zero_balance_buffer_paisa:
        return True
    return member_cap_reached(db, resource)


def exhausted_by_id(sessions: sessionmaker[Session], resource_id: str) -> bool:
    """Open a fresh session to answer the balance check from the API-key surfaces, where the resource was
    loaded in and detached from another session."""
    with sessions() as db:
        resource = db.get(Resource, resource_id)
        return resource is not None and balance_exhausted(db, resource)


def _rates_paisa_per_1m(resource: Resource) -> tuple[int, int]:
    prices = resource.spec.get("price_per_million") or {}
    return round(float(prices.get("input", 0)) * 100), round(float(prices.get("output", 0)) * 100)


def charge(db: Session, resource: Resource, input_tokens: int, output_tokens: int) -> None:
    """Deduct the cost of one metered call from a prepaid customer's balance. A no-op for internal endpoints
    and for a zero-cost call. Reads only loaded attributes of `resource`, so a detached instance is fine."""
    org = _org(db, resource)
    if not is_prepaid(org):
        return
    in_rate, out_rate = _rates_paisa_per_1m(resource)
    cost = money.token_cost_paisa(input_tokens, in_rate) + money.token_cost_paisa(output_tokens, out_rate)
    if cost:
        ledger.record_usage(db, org, amount_paisa=cost, model_id=resource.spec.get("model"),
                            api_key_id=resource.id, tokens_in=input_tokens, tokens_out=output_tokens)
