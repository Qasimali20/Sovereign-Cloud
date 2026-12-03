"""Kubernetes substrate: KubeVirt virtual machines and CloudNativePG clusters in a namespace per project.

Manifests are rendered from Jinja templates (every value passes through `tojson`, so tenant input cannot
change their structure) and applied with the official client. Status is read on demand, never watched.
"""

import base64
import contextlib
import hashlib
from pathlib import Path
from typing import Any

import yaml
from jinja2 import Environment, FileSystemLoader, StrictUndefined
from kubernetes import client, config
from kubernetes.client.exceptions import ApiException

from app.orchestrator.base import DatabaseSpec, Node, OrchestratorError, Status, VMSpec

KUBEVIRT = ("kubevirt.io", "v1", "virtualmachines")
CNPG = ("postgresql.cnpg.io", "v1", "clusters")
HIBERNATION = "cnpg.io/hibernation"

# KubeVirt printableStatus values that will not resolve on their own.
VM_ERRORS = {
    "CrashLoopBackOff", "ErrorUnschedulable", "ErrImagePull", "ImagePullBackOff",
    "ErrorPvcNotFound", "DataVolumeError", "ErrorDataVolumeNotFound", "Unknown",
}
VM_STOPPED = {"Stopped", "Paused"}


def _gib(quantity: str) -> float:
    """Kubernetes memory quantity ('131072Ki', '128Gi', '137438953472') → GiB."""
    units = {"Ki": 2**10, "Mi": 2**20, "Gi": 2**30, "Ti": 2**40, "K": 1e3, "M": 1e6, "G": 1e9, "T": 1e12}
    for suffix in sorted(units, key=len, reverse=True):
        if quantity.endswith(suffix):
            return float(quantity[: -len(suffix)]) * units[suffix] / 2**30
    return float(quantity) / 2**30


def stable_mac(namespace: str, name: str) -> str:
    """A fixed, locally administered MAC for a VM. Ubuntu's first boot binds its network configuration to
    the MAC it sees, and KubeVirt otherwise picks a new random one on every start, which would leave a
    restarted VM without a network."""
    digest = hashlib.sha256(f"{namespace}/{name}".encode()).digest()
    return ":".join(f"{b:02x}" for b in (0x02, *digest[:5]))


def _cpu(quantity: str) -> float:
    return float(quantity[:-1]) / 1000 if quantity.endswith("m") else float(quantity)


class KubernetesOrchestrator:
    def __init__(self, kubeconfig: str | None, public_address: str = "", quota: dict[str, int] | None = None):
        try:
            if kubeconfig:
                config.load_kube_config(config_file=kubeconfig)
            else:
                try:
                    config.load_incluster_config()
                except config.ConfigException:
                    config.load_kube_config()
        except (config.ConfigException, FileNotFoundError) as exc:
            raise RuntimeError(f"Cannot load Kubernetes configuration: {exc}") from exc
        self.core = client.CoreV1Api()
        self.custom = client.CustomObjectsApi()
        self.public_address = public_address
        self.quota = quota or {"pods": 30, "services": 20, "pvcs": 20}
        self.templates = Environment(
            loader=FileSystemLoader(Path(__file__).parent / "templates"),
            undefined=StrictUndefined,
            autoescape=False,
        )

    # Helpers
    def _render(self, template: str, **values: Any) -> dict:
        return yaml.safe_load(self.templates.get_template(template).render(**values))

    @staticmethod
    def _fail(action: str, exc: ApiException) -> OrchestratorError:
        reason = exc.reason or "error"
        with contextlib.suppress(Exception):  # the body is best-effort detail
            reason = yaml.safe_load(exc.body).get("message", reason)
        return OrchestratorError(f"{action} failed: {reason}")

    def _create_core(self, create, namespace: str, body: dict, action: str) -> None:
        try:
            create(namespace, body)
        except ApiException as exc:
            if exc.status != 409:  # already exists: creation is idempotent
                raise self._fail(action, exc) from exc

    def _create_custom(self, crd: tuple[str, str, str], namespace: str, body: dict, action: str) -> None:
        group, version, plural = crd
        try:
            self.custom.create_namespaced_custom_object(group, version, namespace, plural, body)
        except ApiException as exc:
            if exc.status != 409:
                raise self._fail(action, exc) from exc

    def _get_custom(self, crd: tuple[str, str, str], namespace: str, name: str) -> dict | None:
        group, version, plural = crd
        try:
            return self.custom.get_namespaced_custom_object(group, version, namespace, plural, name)
        except ApiException as exc:
            if exc.status == 404:
                return None
            raise self._fail("Reading status", exc) from exc

    def _patch_custom(self, crd: tuple[str, str, str], namespace: str, name: str, patch: dict, action: str) -> None:
        group, version, plural = crd
        try:
            self.custom.patch_namespaced_custom_object(group, version, namespace, plural, name, patch)
        except ApiException as exc:
            raise self._fail(action, exc) from exc

    def _delete_custom(self, crd: tuple[str, str, str], namespace: str, name: str) -> None:
        group, version, plural = crd
        try:
            self.custom.delete_namespaced_custom_object(group, version, namespace, plural, name)
        except ApiException as exc:
            if exc.status != 404:
                raise self._fail("Delete", exc) from exc

    def _delete_service(self, namespace: str, name: str) -> None:
        try:
            self.core.delete_namespaced_service(name, namespace)
        except ApiException as exc:
            if exc.status != 404:
                raise self._fail("Delete", exc) from exc

    def _node_port(self, namespace: str, service: str) -> int | None:
        try:
            svc = self.core.read_namespaced_service(service, namespace)
        except ApiException as exc:
            if exc.status == 404:
                return None
            raise self._fail("Reading service", exc) from exc
        return svc.spec.ports[0].node_port if svc.spec.ports else None

    def _address(self) -> str:
        if self.public_address:
            return self.public_address
        nodes = [n for n in self.list_nodes() if n.ready]
        return nodes[0].address if nodes else ""

    # Namespaces and nodes
    def ensure_namespace(self, namespace: str) -> None:
        try:
            self.core.create_namespace(self._render("namespace.yaml.j2", namespace=namespace))
        except ApiException as exc:
            if exc.status != 409:
                raise self._fail("Creating the project namespace", exc) from exc
        quota = self._render("quota.yaml.j2", namespace=namespace, **self.quota)
        self._create_core(self.core.create_namespaced_resource_quota, namespace, quota, "Creating the quota")

    def list_nodes(self) -> list[Node]:
        try:
            items = self.core.list_node().items
        except ApiException as exc:
            raise self._fail("Listing nodes", exc) from exc
        nodes = []
        for n in items:
            addresses = {a.type: a.address for a in n.status.addresses or []}
            ready = any(c.type == "Ready" and c.status == "True" for c in n.status.conditions or [])
            nodes.append(Node(
                name=n.metadata.name,
                address=addresses.get("ExternalIP") or addresses.get("InternalIP", ""),
                ready=ready,
                cpu=_cpu(n.status.capacity["cpu"]),
                memory_gb=round(_gib(n.status.capacity["memory"]), 1),
                allocatable_cpu=_cpu(n.status.allocatable["cpu"]),
                allocatable_memory_gb=round(_gib(n.status.allocatable["memory"]), 1),
                labels=n.metadata.labels or {},
            ))
        return nodes

    # Virtual machines
    def create_vm(self, namespace: str, name: str, spec: VMSpec) -> None:
        user_data = "#cloud-config\n" + yaml.safe_dump({
            "users": [{
                "name": "ubuntu",
                "sudo": "ALL=(ALL) NOPASSWD:ALL",
                "shell": "/bin/bash",
                "lock_passwd": True,
                "ssh_authorized_keys": [spec.ssh_public_key],
            }],
            "ssh_pwauth": False,
            "disable_root": True,
        })
        image_namespace, _, image_name = spec.image_source.partition("/")
        vm = self._render("vm.yaml.j2", namespace=namespace, name=name, vcpu=spec.vcpu, memory_gb=spec.memory_gb,
                          disk_gb=spec.disk_gb, image_namespace=image_namespace, image_name=image_name,
                          mac=stable_mac(namespace, name), user_data=user_data)
        service = self._render("vm-ssh-service.yaml.j2", namespace=namespace, name=name)
        self._create_custom(KUBEVIRT, namespace, vm, "Creating the virtual machine")
        self._create_core(self.core.create_namespaced_service, namespace, service, "Creating the SSH service")

    def vm_status(self, namespace: str, name: str) -> Status:
        vm = self._get_custom(KUBEVIRT, namespace, name)
        if vm is None:
            return Status("missing", "not found in the cluster")
        printable = vm.get("status", {}).get("printableStatus", "Provisioning")
        if printable == "Running":
            port = self._node_port(namespace, f"{name}-ssh")
            host = self._address()
            if not port or not host:
                return Status("provisioning", "waiting for the SSH service")
            return Status("running", connection={
                "host": host,
                "port": port,
                "user": "ubuntu",
                "ssh_command": f"ssh -i ~/.ssh/id_ed25519 -p {port} ubuntu@{host}",
            })
        if printable in VM_STOPPED:
            return Status("stopped", printable)
        if printable in VM_ERRORS:
            return Status("error", printable)
        return Status("provisioning", printable)

    def start_vm(self, namespace: str, name: str) -> None:
        self._patch_custom(KUBEVIRT, namespace, name, {"spec": {"runStrategy": "Always"}}, "Start")

    def stop_vm(self, namespace: str, name: str) -> None:
        self._patch_custom(KUBEVIRT, namespace, name, {"spec": {"runStrategy": "Halted"}}, "Stop")

    def delete_vm(self, namespace: str, name: str) -> None:
        self._delete_custom(KUBEVIRT, namespace, name)
        self._delete_service(namespace, f"{name}-ssh")

    # Databases
    def create_database(self, namespace: str, name: str, spec: DatabaseSpec) -> None:
        cluster = self._render("database.yaml.j2", namespace=namespace, name=name, instances=spec.instances,
                               vcpu=spec.vcpu, memory_gb=spec.memory_gb, storage_gb=spec.storage_gb,
                               extensions=list(spec.extensions))
        service = self._render("database-service.yaml.j2", namespace=namespace, name=name)
        self._create_custom(CNPG, namespace, cluster, "Creating the database cluster")
        self._create_core(self.core.create_namespaced_service, namespace, service, "Creating the database service")

    def _credentials(self, namespace: str, name: str) -> dict[str, str] | None:
        """The operator generates `<name>-app`; the platform never authors database credentials."""
        try:
            secret = self.core.read_namespaced_secret(f"{name}-app", namespace)
        except ApiException as exc:
            if exc.status == 404:
                return None
            raise self._fail("Reading credentials", exc) from exc
        data = secret.data or {}
        return {k: base64.b64decode(data[k]).decode() for k in ("username", "password", "dbname") if k in data}

    def database_status(self, namespace: str, name: str) -> Status:
        cluster = self._get_custom(CNPG, namespace, name)
        if cluster is None:
            return Status("missing", "not found in the cluster")
        annotations = cluster.get("metadata", {}).get("annotations") or {}
        if annotations.get(HIBERNATION) == "on":
            return Status("stopped", "hibernated")
        status = cluster.get("status", {})
        phase = status.get("phase", "Setting up primary")
        ready = status.get("readyInstances", 0) >= cluster["spec"]["instances"]
        if not (ready or phase == "Cluster in healthy state"):
            return Status("provisioning", phase)
        port = self._node_port(namespace, f"{name}-ext")
        host = self._address()
        creds = self._credentials(namespace, name)
        if not (port and host and creds and len(creds) == 3):
            return Status("provisioning", "waiting for credentials and service")
        user, password, db = creds["username"], creds["password"], creds["dbname"]
        return Status("running", phase, connection={
            "host": host,
            "port": port,
            "database": db,
            "username": user,
            "password": password,
            "uri": f"postgresql://{user}:{password}@{host}:{port}/{db}?sslmode=require",
        })

    def start_database(self, namespace: str, name: str) -> None:
        patch = {"metadata": {"annotations": {HIBERNATION: "off"}}}
        self._patch_custom(CNPG, namespace, name, patch, "Start")

    def stop_database(self, namespace: str, name: str) -> None:
        patch = {"metadata": {"annotations": {HIBERNATION: "on"}}}
        self._patch_custom(CNPG, namespace, name, patch, "Stop")

    def delete_database(self, namespace: str, name: str) -> None:
        self._delete_custom(CNPG, namespace, name)
        self._delete_service(namespace, f"{name}-ext")
