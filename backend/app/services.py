"""Resource lifecycle: validate, check quota, apply through the Orchestrator, record, and read status back.

Status is read on demand (each poll asks the substrate), persisted on the resource, and used to advance
the resource's create operation. Nothing is held in memory between requests.
"""

import re
import secrets
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import kinds, notifications
from app.catalog import Catalog
from app.config import Settings
from app.db import now
from app.model_backend import ModelBackend
from app.models import Operation, Project, Resource
from app.orchestrator.base import DatabaseSpec, Orchestrator, OrchestratorError, Status, VMSpec
from app.security import KeyBox, api_key_digest, new_api_key

NAME = re.compile(r"^[a-z]([-a-z0-9]{0,38}[a-z0-9])?$")
SSH_KEY = re.compile(
    r"^(ssh-(ed25519|rsa)|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com)"
    r" [A-Za-z0-9+/=]{40,}( [^\n\r]{0,200})?$"
)
OPERATION_TIMEOUT = 15 * 60


@dataclass
class Platform:
    """Everything the lifecycle needs, created once at startup."""

    settings: Settings
    catalog: Catalog
    orchestrator: Orchestrator
    backend: ModelBackend
    keybox: KeyBox


def validate_name(name: str) -> str:
    if not NAME.match(name):
        raise HTTPException(400, "Use 1–40 lowercase letters, numbers and dashes, starting with a letter.")
    return name


def k8s_name(display: str) -> str:
    """Display name plus a random suffix, so two tenants can both own a resource called web-1."""
    return f"{display}-{secrets.token_hex(3)}"


def _check_quota_and_name(db: Session, platform: Platform, project: Project, kind: str, name: str) -> None:
    live = select(func.count()).select_from(Resource).where(
        Resource.project_id == project.id, Resource.kind == kind, Resource.deleted_at.is_(None)
    )
    cap = {
        "vm": platform.settings.max_vms_per_project,
        "database": platform.settings.max_databases_per_project,
        "vectordb": platform.settings.max_vector_databases_per_project,
        "llm": platform.settings.max_llm_endpoints_per_project,
    }[kind]
    if db.scalar(live) >= cap:
        noun = kinds.PLURAL[kind]
        raise HTTPException(409, f"This project already has the maximum of {cap} {noun}.")
    if db.scalar(live.where(Resource.name == name)):
        raise HTTPException(409, f"A resource named {name} already exists in this project.")


def committed(db: Session) -> dict[str, float]:
    """What TAP has handed out across every tenant. vCPU and memory count only resources meant to run;
    storage counts every live disk, running or not."""
    totals = {"vcpu": 0.0, "memory_gb": 0.0, "storage_gb": 0.0}
    live = db.scalars(select(Resource).where(Resource.kind.in_(kinds.SUBSTRATE_KINDS), Resource.deleted_at.is_(None)))
    for r in live:
        n = r.spec.get("instances", 1)
        if r.spec.get("desired", "running") == "running":
            totals["vcpu"] += r.spec["vcpu"] * n
            totals["memory_gb"] += r.spec["memory_gb"] * n
        totals["storage_gb"] += r.spec.get("storage_gb", 0) * n
    return totals


def capacity(db: Session, platform: Platform) -> dict[str, dict[str, float]]:
    s = platform.settings
    limits = {"vcpu": s.capacity_vcpu, "memory_gb": s.capacity_memory_gb, "storage_gb": s.capacity_storage_gb}
    used = committed(db)
    return {"limits": limits, "used": used, "free": {k: max(0.0, limits[k] - used[k]) for k in limits}}


def _check_capacity(db: Session, platform: Platform, vcpu: float, memory_gb: float, storage_gb: float) -> None:
    """Refuse work the platform cannot host. The message says what is free, never who is using the rest."""
    free = capacity(db, platform)["free"]
    short = [label for label, need, have in (
        ("vCPU", vcpu, free["vcpu"]), ("GB of memory", memory_gb, free["memory_gb"]),
        ("GB of storage", storage_gb, free["storage_gb"])) if need > have]
    if short:
        available = (f"{free['vcpu']:g} vCPU, {free['memory_gb']:g} GB of memory and "
                     f"{free['storage_gb']:g} GB of storage are available")
        raise HTTPException(409, f"Not enough capacity on TAP right now ({', '.join(short)}): {available}. "
                                 "Choose a smaller size, stop something you are not using, or contact support.")


def _record(db: Session, project: Project, kind: str, name: str, k8s: str, spec: dict[str, Any],
            **extra: Any) -> tuple[Resource, Operation]:
    resource = Resource(project_id=project.id, kind=kind, name=name, k8s_name=k8s,
                        namespace=project.namespace, spec=spec, **extra)
    db.add(resource)
    db.flush()
    operation = Operation(resource_id=resource.id, action="create")
    db.add(operation)
    db.commit()
    return resource, operation


def create_vm(db: Session, platform: Platform, project: Project, name: str, flavour_id: str,
              ssh_public_key: str) -> tuple[Resource, Operation]:
    validate_name(name)
    flavour = platform.catalog.flavour(flavour_id)
    if flavour is None:
        raise HTTPException(400, f"Unknown machine type {flavour_id!r}.")
    ssh_public_key = ssh_public_key.strip()
    if not SSH_KEY.match(ssh_public_key):
        raise HTTPException(400, "Paste an OpenSSH public key (for example the contents of ~/.ssh/id_ed25519.pub).")
    _check_quota_and_name(db, platform, project, "vm", name)
    _check_capacity(db, platform, flavour.vcpu, flavour.memory_gb, flavour.disk_gb)

    k8s = k8s_name(name)
    prices = platform.catalog.price_book["vm"]
    spec = {
        "flavour": flavour.id, "vcpu": flavour.vcpu, "memory_gb": flavour.memory_gb, "storage_gb": flavour.disk_gb,
        "instances": 1, "image": "Ubuntu 24.04 LTS", "prices": prices.model_dump(), "desired": "running",
    }
    orch = platform.orchestrator
    orch.ensure_namespace(project.namespace)
    orch.create_vm(project.namespace, k8s, VMSpec(flavour.vcpu, flavour.memory_gb, flavour.disk_gb,
                                                  ssh_public_key, platform.settings.vm_image_source))
    try:
        return _record(db, project, "vm", name, k8s, spec)
    except Exception:
        orch.delete_vm(project.namespace, k8s)  # do not leave an untracked VM running
        raise


def create_database(db: Session, platform: Platform, project: Project, name: str, plan_id: str,
                    kind: str = "database") -> tuple[Resource, Operation]:
    """A managed PostgreSQL cluster; kind "vectordb" is the same with pgvector enabled and vector plans."""
    validate_name(name)
    plan = platform.catalog.plan(plan_id, kind)
    if plan is None:
        raise HTTPException(400, f"Unknown {kinds.LABEL[kind].lower()} plan {plan_id!r}.")
    _check_quota_and_name(db, platform, project, kind, name)
    n = plan.instances
    _check_capacity(db, platform, plan.vcpu * n, plan.memory_gb * n, plan.storage_gb * n)

    k8s = k8s_name(name)
    prices = platform.catalog.price_book.get(kind) or platform.catalog.price_book["database"]
    extensions = kinds.EXTENSIONS[kind]
    spec = {
        "plan": plan.id, "vcpu": plan.vcpu, "memory_gb": plan.memory_gb, "storage_gb": plan.storage_gb,
        "instances": plan.instances, "engine": "PostgreSQL + pgvector" if extensions else "PostgreSQL",
        "extensions": list(extensions), "prices": prices.model_dump(), "desired": "running",
    }
    orch = platform.orchestrator
    orch.ensure_namespace(project.namespace)
    orch.create_database(project.namespace, k8s,
                         DatabaseSpec(plan.vcpu, plan.memory_gb, plan.storage_gb, plan.instances, extensions))
    try:
        return _record(db, project, kind, name, k8s, spec)
    except Exception:
        orch.delete_database(project.namespace, k8s)
        raise


def create_llm(db: Session, platform: Platform, project: Project, name: str,
               model_id: str) -> tuple[Resource, Operation]:
    validate_name(name)
    model = platform.catalog.model(model_id)
    if model is None:
        raise HTTPException(400, f"Unknown model {model_id!r}.")
    _check_quota_and_name(db, platform, project, "llm", name)

    key = new_api_key()
    spec = {
        "model": model.id, "model_name": model.name, "params": model.params, "context": model.context,
        "model_kind": model.kind, "dimensions": model.dimensions,
        "price_per_million": model.price_per_million.model_dump(), "desired": "running",
    }
    return _record(db, project, "llm", name, k8s_name(name), spec,
                   api_key_hash=api_key_digest(key), api_key_encrypted=platform.keybox.seal(key))


def _substrate_status(platform: Platform, resource: Resource, llm_healthy: bool | None) -> Status:
    orch = platform.orchestrator
    if resource.kind == "vm":
        return orch.vm_status(resource.namespace, resource.k8s_name)
    if resource.kind in kinds.DATABASE_KINDS:
        return orch.database_status(resource.namespace, resource.k8s_name)
    if resource.spec.get("desired") == "stopped":
        return Status("stopped")
    if not llm_healthy:
        return Status("provisioning", "waiting for the model to answer")
    return Status("running", connection={
        "base_url": platform.settings.public_base_url.rstrip("/") + "/v1",
        "model": resource.spec["model"],
    })


def refresh(db: Session, platform: Platform, resource: Resource, llm_healthy: bool | None = None) -> Resource:
    """Read live status from the substrate, persist it, and advance the create operation."""
    if resource.deleted_at:
        return resource
    try:
        status = _substrate_status(platform, resource, llm_healthy)
    except OrchestratorError as exc:
        status = Status(resource.status, str(exc))  # keep the last known state; show why it is stale

    desired = resource.spec.get("desired", "running")
    state = status.state
    if state == "missing":
        state, detail = "error", "The resource no longer exists in the cluster."
    else:
        detail = status.detail
    if desired == "running" and state == "stopped":
        state = "provisioning"  # a new VM briefly reports Stopped before it boots
    elif desired == "stopped" and state in ("running", "provisioning"):
        state = "stopping"

    resource.status = state
    resource.status_detail = detail[:500]
    if status.connection is not None:
        resource.connection = status.connection

    operation = db.scalar(select(Operation).where(Operation.resource_id == resource.id, Operation.status == "running"))
    if operation is not None:
        if state == "running":
            operation.status, operation.finished_at = "succeeded", now()
            notifications.resource_finished(db, resource, succeeded=True)
        elif state == "error":
            operation.status, operation.error, operation.finished_at = "failed", detail[:500], now()
            notifications.resource_finished(db, resource, succeeded=False, detail=detail)
        elif now() - operation.created_at > OPERATION_TIMEOUT:
            operation.status, operation.finished_at = "failed", now()
            operation.error = f"Still not running after {OPERATION_TIMEOUT // 60} minutes: {detail}"[:500]
            notifications.resource_finished(db, resource, succeeded=False, detail=operation.error)
    db.commit()
    return resource


def set_running(db: Session, platform: Platform, resource: Resource, running: bool) -> Resource:
    orch = platform.orchestrator
    ns, name = resource.namespace, resource.k8s_name
    already_running = resource.spec.get("desired", "running") == "running"
    if running and not already_running and resource.kind in kinds.SUBSTRATE_KINDS:
        n = resource.spec.get("instances", 1)
        _check_capacity(db, platform, resource.spec["vcpu"] * n, resource.spec["memory_gb"] * n, 0)
    if resource.kind == "vm":
        (orch.start_vm if running else orch.stop_vm)(ns, name)
    elif resource.kind in kinds.DATABASE_KINDS:
        (orch.start_database if running else orch.stop_database)(ns, name)
    resource.spec = {**resource.spec, "desired": "running" if running else "stopped"}
    resource.status = "provisioning" if running else ("stopped" if resource.kind == "llm" else "stopping")
    db.commit()
    return resource


def rotate_api_key(db: Session, platform: Platform, resource: Resource) -> str:
    """Issue a fresh API key for a model endpoint. The previous key stops working immediately (it is looked
    up by hash, and the hash is replaced). Returns the new key so the caller can show it once; it also stays
    re-viewable on the endpoint's detail, like the original. LLM endpoints only."""
    if resource.kind != "llm":
        raise HTTPException(400, "Only model endpoints have an API key.")
    key = new_api_key()
    resource.api_key_hash = api_key_digest(key)
    resource.api_key_encrypted = platform.keybox.seal(key)
    db.commit()
    return key


def delete(db: Session, platform: Platform, resource: Resource) -> None:
    orch = platform.orchestrator
    if resource.kind == "vm":
        orch.delete_vm(resource.namespace, resource.k8s_name)
    elif resource.kind in kinds.DATABASE_KINDS:
        orch.delete_database(resource.namespace, resource.k8s_name)
    resource.deleted_at = now()
    resource.status = "deleted"
    resource.api_key_hash = None  # the key stops working at once
    resource.api_key_encrypted = None
    for op in db.scalars(select(Operation).where(Operation.resource_id == resource.id, Operation.status == "running")):
        op.status, op.error, op.finished_at = "failed", "Deleted before it finished.", now()
    db.commit()
