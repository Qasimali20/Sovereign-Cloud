"""An in-memory substrate for tests and for running the console without a cluster.

Resources report `provisioning` for `boot_seconds` after creation, then `running`, like the real thing.
"""

import secrets
import threading
import time
from dataclasses import dataclass

from app.orchestrator.base import DatabaseSpec, Node, OrchestratorError, Status, VMSpec


@dataclass
class _Item:
    kind: str
    created: float
    running: bool = True
    port: int = 0
    password: str = ""


class FakeOrchestrator:
    def __init__(self, boot_seconds: float = 0.0, address: str = "127.0.0.1") -> None:
        self.boot_seconds = boot_seconds
        self.address = address
        self.namespaces: set[str] = set()
        self._items: dict[tuple[str, str], _Item] = {}
        self._next_port = 30100
        self._lock = threading.Lock()

    def ensure_namespace(self, namespace: str) -> None:
        self.namespaces.add(namespace)

    def list_nodes(self) -> list[Node]:
        return [Node("fake-node-1", self.address, True, 20, 128, 18, 110, {"kubernetes.io/arch": "arm64"})]

    def _create(self, kind: str, namespace: str, name: str) -> _Item:
        if namespace not in self.namespaces:
            raise OrchestratorError(f"namespace {namespace} does not exist")
        with self._lock:
            if (namespace, name) in self._items:
                raise OrchestratorError(f"{name} already exists")
            item = _Item(kind, time.monotonic(), port=self._next_port, password=secrets.token_urlsafe(18))
            self._next_port += 1
            self._items[(namespace, name)] = item
        return item

    def _get(self, kind: str, namespace: str, name: str) -> _Item | None:
        item = self._items.get((namespace, name))
        return item if item and item.kind == kind else None

    def _status(self, kind: str, namespace: str, name: str, connection: dict) -> Status:
        item = self._get(kind, namespace, name)
        if item is None:
            return Status("missing", "not found in the cluster")
        if not item.running:
            return Status("stopped")
        if time.monotonic() - item.created < self.boot_seconds:
            return Status("provisioning", "starting")
        return Status("running", connection=connection)

    def _set_running(self, kind: str, namespace: str, name: str, running: bool) -> None:
        item = self._get(kind, namespace, name)
        if item is None:
            raise OrchestratorError(f"{name} not found")
        item.running = running

    def _delete(self, kind: str, namespace: str, name: str) -> None:
        if self._get(kind, namespace, name):
            del self._items[(namespace, name)]

    # Virtual machines
    def create_vm(self, namespace: str, name: str, spec: VMSpec) -> None:
        self._create("vm", namespace, name)

    def vm_status(self, namespace: str, name: str) -> Status:
        item = self._get("vm", namespace, name)
        port = item.port if item else 0
        connection = {
            "host": self.address,
            "port": port,
            "user": "ubuntu",
            "ssh_command": f"ssh -i ~/.ssh/id_ed25519 -p {port} ubuntu@{self.address}",
        }
        return self._status("vm", namespace, name, connection)

    def start_vm(self, namespace: str, name: str) -> None:
        self._set_running("vm", namespace, name, True)

    def stop_vm(self, namespace: str, name: str) -> None:
        self._set_running("vm", namespace, name, False)

    def delete_vm(self, namespace: str, name: str) -> None:
        self._delete("vm", namespace, name)

    # Databases
    def create_database(self, namespace: str, name: str, spec: DatabaseSpec) -> None:
        self._create("database", namespace, name)

    def database_status(self, namespace: str, name: str) -> Status:
        item = self._get("database", namespace, name)
        port, password = (item.port, item.password) if item else (0, "")
        connection = {
            "host": self.address,
            "port": port,
            "database": "app",
            "username": "app",
            "password": password,
            "uri": f"postgresql://app:{password}@{self.address}:{port}/app?sslmode=require",
        }
        return self._status("database", namespace, name, connection)

    def start_database(self, namespace: str, name: str) -> None:
        self._set_running("database", namespace, name, True)

    def stop_database(self, namespace: str, name: str) -> None:
        self._set_running("database", namespace, name, False)

    def delete_database(self, namespace: str, name: str) -> None:
        self._delete("database", namespace, name)
