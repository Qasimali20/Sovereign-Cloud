"""VMs, databases and model endpoints share one lifecycle: create (202 + operation), list, detail,
start, stop and delete. Only the create body and the orchestrator calls differ."""

from typing import Annotated

import anyio
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit, services
from app.deps import DB, CurrentUser, OwnedProject, owned_resource
from app.metering import token_cost
from app.models import Operation, Project, Resource, TokenUsage
from app.services import Platform

router = APIRouter(tags=["resources"])


def get_platform(request: Request) -> Platform:
    return request.app.state.platform


PlatformDep = Annotated[Platform, Depends(get_platform)]


class CreateVM(BaseModel):
    name: str = Field(max_length=40)
    flavour: str
    ssh_public_key: str = Field(max_length=4096)


class CreateDatabase(BaseModel):
    name: str = Field(max_length=40)
    plan: str


class CreateLLM(BaseModel):
    name: str = Field(max_length=40)
    model: str


def operation_view(op: Operation) -> dict:
    return {"id": op.id, "resource_id": op.resource_id, "action": op.action, "status": op.status,
            "error": op.error, "created_at": op.created_at, "finished_at": op.finished_at}


def resource_view(db: Session, platform: Platform, r: Resource, detail: bool = False) -> dict:
    view = {
        "id": r.id, "kind": r.kind, "name": r.name, "status": r.status, "status_detail": r.status_detail,
        "spec": {k: v for k, v in r.spec.items() if k != "desired"}, "created_at": r.created_at,
        "connection": r.connection if r.status in ("running", "stopped", "stopping") else None,
    }
    if r.kind == "llm" and detail:
        input_tokens, output_tokens = db.execute(
            select(func.coalesce(func.sum(TokenUsage.input_tokens), 0),
                   func.coalesce(func.sum(TokenUsage.output_tokens), 0)).where(TokenUsage.resource_id == r.id)
        ).one()
        view["api_key"] = platform.keybox.open(r.api_key_encrypted) if r.api_key_encrypted else None
        view["base_url"] = platform.settings.public_base_url.rstrip("/") + "/v1"
        view["token_usage"] = {"input": input_tokens, "output": output_tokens,
                               "cost": token_cost(r.spec, input_tokens, output_tokens)}
    if detail:
        op = db.scalar(select(Operation).where(Operation.resource_id == r.id).order_by(Operation.created_at.desc()))
        view["operation"] = operation_view(op) if op else None
    return view


def refresh(db: Session, platform: Platform, r: Resource) -> Resource:
    healthy = None
    if r.kind == "llm" and r.spec.get("desired") == "running":
        model = platform.catalog.model(r.spec["model"])
        # Sync routes run in a worker thread; the HTTP client lives on the event loop.
        healthy = bool(model) and anyio.from_thread.run(platform.backend.health, model)
    return services.refresh(db, platform, r, healthy)


def project_name(db: Session, r: Resource) -> str:
    project = db.get(Project, r.project_id)
    return project.name if project else "?"


def register(kind: str, path: str, body_model: type[BaseModel], create) -> None:
    def list_(project: OwnedProject, db: DB, platform: PlatformDep) -> list[dict]:
        rows = db.scalars(
            select(Resource)
            .where(Resource.project_id == project.id, Resource.kind == kind, Resource.deleted_at.is_(None))
            .order_by(Resource.created_at.desc())
        ).all()
        for r in rows:
            if r.status in ("provisioning", "stopping"):
                refresh(db, platform, r)
        return [resource_view(db, platform, r) for r in rows]

    def _audit(db: Session, request: Request, user: CurrentUser, verb: str, r: Resource, **detail) -> None:
        audit.record(db, request, user, f"{kind}.{verb}", f"{project_name(db, r)}/{r.name}", **detail)
        db.commit()

    def create_(project: OwnedProject, body: body_model, db: DB, platform: PlatformDep, response: Response,  # type: ignore[valid-type]
                request: Request, user: CurrentUser) -> dict:
        resource, operation = create(db, platform, project, body)
        resource.created_by = user.id  # committed with the audit record below
        _audit(db, request, user, "create", resource, **{k: v for k, v in resource.spec.items()
                                                       if k in ("flavour", "plan", "model")})
        response.status_code = 202
        return {"resource": resource_view(db, platform, resource), "operation": operation_view(operation)}

    def get_(project: OwnedProject, resource_id: str, db: DB, platform: PlatformDep) -> dict:
        r = refresh(db, platform, owned_resource(db, project, resource_id, kind))
        return resource_view(db, platform, r, detail=True)

    def delete_(project: OwnedProject, resource_id: str, db: DB, platform: PlatformDep, request: Request,
                user: CurrentUser) -> Response:
        r = owned_resource(db, project, resource_id, kind)
        services.delete(db, platform, r)
        _audit(db, request, user, "delete", r)
        return Response(status_code=204)

    def start_(project: OwnedProject, resource_id: str, db: DB, platform: PlatformDep, request: Request,
               user: CurrentUser) -> dict:
        r = services.set_running(db, platform, owned_resource(db, project, resource_id, kind), True)
        _audit(db, request, user, "start", r)
        return resource_view(db, platform, r, detail=True)

    def stop_(project: OwnedProject, resource_id: str, db: DB, platform: PlatformDep, request: Request,
              user: CurrentUser) -> dict:
        r = services.set_running(db, platform, owned_resource(db, project, resource_id, kind), False)
        _audit(db, request, user, "stop", r)
        return resource_view(db, platform, r, detail=True)

    def rotate_key_(project: OwnedProject, resource_id: str, db: DB, platform: PlatformDep, request: Request,
                    user: CurrentUser) -> dict:
        r = owned_resource(db, project, resource_id, kind)
        services.rotate_api_key(db, platform, r)
        _audit(db, request, user, "rotate_key", r)
        return resource_view(db, platform, r, detail=True)

    base = f"/projects/{{project}}/{path}"
    router.add_api_route(base, list_, methods=["GET"], name=f"list_{path}")
    router.add_api_route(base, create_, methods=["POST"], status_code=202, name=f"create_{path}")
    router.add_api_route(base + "/{resource_id}", get_, methods=["GET"], name=f"get_{path}")
    router.add_api_route(base + "/{resource_id}", delete_, methods=["DELETE"], status_code=204, name=f"delete_{path}")
    router.add_api_route(base + "/{resource_id}:start", start_, methods=["POST"], name=f"start_{path}")
    router.add_api_route(base + "/{resource_id}:stop", stop_, methods=["POST"], name=f"stop_{path}")
    if kind == "llm":
        router.add_api_route(base + "/{resource_id}:rotate-key", rotate_key_, methods=["POST"],
                             name=f"rotate_key_{path}")


register("vm", "vms", CreateVM,
         lambda db, p, project, b: services.create_vm(db, p, project, b.name, b.flavour, b.ssh_public_key))
register("database", "databases", CreateDatabase,
         lambda db, p, project, b: services.create_database(db, p, project, b.name, b.plan))
register("vectordb", "vector-databases", CreateDatabase,
         lambda db, p, project, b: services.create_database(db, p, project, b.name, b.plan, kind="vectordb"))
register("llm", "llm", CreateLLM,
         lambda db, p, project, b: services.create_llm(db, p, project, b.name, b.model))
