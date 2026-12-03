"""Settings come from environment variables (prefix TAP_), so one build runs on any host.

The catalogue (flavours, database plans, models, prices) lives in a YAML file per platform: the DGX Spark
development fleet and the production Ascend hardware serve different models at different precisions,
and nothing else in the control plane needs to know which one it is running on.
"""

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="TAP_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://tap:tap@127.0.0.1:5436/tap"
    secret_key: str = Field(min_length=32, default="dev-only-secret-key-change-me-in-production-0000")
    jwt_lifetime_minutes: int = 12 * 60
    catalog_path: Path = BACKEND_DIR / "catalog" / "example.yaml"

    # "kubernetes" talks to a real cluster; "fake" simulates one (tests, demos without a substrate).
    orchestrator: str = "kubernetes"
    kubeconfig: str | None = None
    namespace_prefix: str = "tap-"
    vm_image: str = "quay.io/containerdisks/ubuntu:24.04"
    # Address tenants use to reach NodePort services. Empty: the node's InternalIP.
    node_public_address: str = ""

    # "openai" forwards to the model servers named in the catalogue; "fake" answers locally.
    model_backend: str = "openai"
    public_base_url: str = "http://localhost:8400"

    max_vms_per_project: int = 5
    max_databases_per_project: int = 3
    max_llm_endpoints_per_project: int = 5
    metering_interval_seconds: int = 60

    allowed_origins: list[str] = []
    login_attempts_per_minute: int = 10
    api_key_requests_per_minute: int = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
