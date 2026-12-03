from dataclasses import asdict

from fastapi import APIRouter, Request

from app.deps import CurrentUser

router = APIRouter(tags=["catalog"])


@router.get("/catalog")
def catalog(request: Request, user: CurrentUser) -> dict:
    """VM flavours, database plans, LLM models and the price book."""
    return request.app.state.platform.catalog.public()


@router.get("/cluster/nodes")
def nodes(request: Request, user: CurrentUser) -> list[dict]:
    """Substrate capacity. Addresses are omitted: tenants have no business with node internals."""
    return [
        {k: v for k, v in asdict(n).items() if k not in ("address", "labels")}
        | {"arch": n.labels.get("kubernetes.io/arch", "")}
        for n in request.app.state.platform.orchestrator.list_nodes()
    ]
