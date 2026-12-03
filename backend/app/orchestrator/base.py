"""The Orchestrator: the only part of the control plane that knows how infrastructure is provisioned.

Everything above it (API, tenancy, metering, console) is independent of the substrate. The Kubernetes
implementation drives KubeVirt and CloudNativePG; another implementation could drive a cloud's own
VM and database APIs without touching the rest of the platform.

All methods are synchronous and may block on the network; callers run them in a worker thread.
"""

from dataclasses import dataclass, field
from typing import Any, Protocol


class OrchestratorError(Exception):
    """The substrate refused or failed an action. The message is safe to show to the tenant."""


@dataclass(frozen=True)
class VMSpec:
    vcpu: int
    memory_gb: int
    disk_gb: int
    ssh_public_key: str
    image_source: str  # namespace/name of the golden image the root disk is cloned from


ALLOWED_EXTENSIONS = frozenset({"vector"})


@dataclass(frozen=True)
class DatabaseSpec:
    vcpu: int
    memory_gb: int
    storage_gb: int
    instances: int
    extensions: tuple[str, ...] = ()  # created in the application database at bootstrap

    def __post_init__(self) -> None:
        if not set(self.extensions) <= ALLOWED_EXTENSIONS:
            raise ValueError(f"extensions not allowed: {sorted(set(self.extensions) - ALLOWED_EXTENSIONS)}")


@dataclass(frozen=True)
class Status:
    state: str  # provisioning | running | stopped | error | missing
    detail: str = ""
    connection: dict[str, Any] | None = None


@dataclass(frozen=True)
class Node:
    name: str
    address: str
    ready: bool
    cpu: float
    memory_gb: float
    allocatable_cpu: float
    allocatable_memory_gb: float
    labels: dict[str, str] = field(default_factory=dict)


class Orchestrator(Protocol):
    def ensure_namespace(self, namespace: str) -> None: ...
    def list_nodes(self) -> list[Node]: ...

    def create_vm(self, namespace: str, name: str, spec: VMSpec) -> None: ...
    def vm_status(self, namespace: str, name: str) -> Status: ...
    def start_vm(self, namespace: str, name: str) -> None: ...
    def stop_vm(self, namespace: str, name: str) -> None: ...
    def delete_vm(self, namespace: str, name: str) -> None: ...

    def create_database(self, namespace: str, name: str, spec: DatabaseSpec) -> None: ...
    def database_status(self, namespace: str, name: str) -> Status: ...
    def start_database(self, namespace: str, name: str) -> None: ...
    def stop_database(self, namespace: str, name: str) -> None: ...
    def delete_database(self, namespace: str, name: str) -> None: ...
