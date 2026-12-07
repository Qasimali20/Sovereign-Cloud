"""Public, unauthenticated marketing surface for the landing page's pricing preview: the active top-up
packages and the per-million-token price of each model, so a visitor can compare prices and pick a package
before signing up. No tenant data and no auth — only what the landing page shows to everyone.
"""

from fastapi import APIRouter, Request
from sqlalchemy import select

from app import money
from app.deps import DB
from app.models import Package

router = APIRouter(tags=["public"])


def _package_view(p: Package) -> dict:
    return {"id": p.id, "name": p.name, "price_paisa": p.price_paisa,
            "price": money.format_rupees_whole(p.price_paisa),
            "credit": money.format_rupees_whole(p.credit_paisa + p.bonus_credit_paisa),
            "bonus_credit_paisa": p.bonus_credit_paisa, "validity_days": p.validity_days}


@router.get("/pricing")
def pricing(request: Request, db: DB) -> dict:
    """What the landing page shows before signup: live top-up packages and each model's token prices."""
    packages = db.scalars(
        select(Package).where(Package.is_active.is_(True)).order_by(Package.sort_order, Package.created_at))
    catalog = request.app.state.platform.catalog
    models = [
        {"id": m.id, "name": m.name, "params": m.params, "kind": m.kind,
         "input_per_million": m.price_per_million.input, "output_per_million": m.price_per_million.output}
        for m in catalog.enabled_models
    ]
    return {"packages": [_package_view(p) for p in packages], "models": models}
