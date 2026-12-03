from app.config import Settings
from app.orchestrator.base import Orchestrator


def build_orchestrator(settings: Settings) -> Orchestrator:
    if settings.orchestrator == "fake":
        from app.orchestrator.fake import FakeOrchestrator

        return FakeOrchestrator(boot_seconds=8, address=settings.node_public_address or "127.0.0.1")
    if settings.orchestrator == "kubernetes":
        from app.orchestrator.kubernetes import KubernetesOrchestrator

        return KubernetesOrchestrator(settings.kubeconfig, settings.node_public_address)
    raise ValueError(f"Unknown orchestrator {settings.orchestrator!r}")
