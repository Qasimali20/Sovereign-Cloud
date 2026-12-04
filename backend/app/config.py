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
    # Golden guest image (namespace/name of the DataVolume made by deploy/substrate/50-prepare-images.sh).
    vm_image_source: str = "tap-images/ubuntu-2404"
    # Address tenants use to reach NodePort services. Empty: the node's InternalIP.
    node_public_address: str = ""

    # "openai" forwards to the model servers named in the catalogue; "fake" answers locally.
    model_backend: str = "openai"
    public_base_url: str = "http://localhost:5171"

    # Ceiling on everything TAP runs, across all tenants. The node also serves models, so these are what TAP
    # may take, not what the hardware has. Stopped VMs and hibernated databases release vCPU and memory but
    # keep their disks.
    capacity_vcpu: int = 12
    capacity_memory_gb: int = 24
    capacity_storage_gb: int = 500

    max_vms_per_project: int = 5
    max_databases_per_project: int = 3
    max_vector_databases_per_project: int = 3
    max_llm_endpoints_per_project: int = 5
    metering_interval_seconds: int = 60
    # How often the billing housekeeping loop runs: lapse unpaid orders, escalate slow reviews, expire trials.
    billing_jobs_interval_seconds: int = 300

    # Incoming webhook (Slack, Teams, Google Chat) told about new access requests. Empty: none.
    notify_webhook: str = ""

    allowed_origins: list[str] = []
    login_attempts_per_minute: int = 10
    api_key_requests_per_minute: int = 60

    # Self-service signup. "stub" logs the email-verification link (dev, no mail server) and returns it in
    # the signup response; a real provider emails it and returns nothing. Signups are rate-limited per hour
    # by client address and by email.
    email_provider: str = "stub"
    signup_attempts_per_hour: int = 10
    # How long a colleague invitation link stays valid.
    invitation_ttl_days: int = 14
    # Seed a default set of standard top-up packages on startup when none exist yet, so a fresh deployment
    # has something to buy. Idempotent (skipped once any package exists); off in tests, which seed their own.
    seed_standard_packages: bool = True

    # Where customer uploads (payment proofs, WHT certificates) are kept. "local" writes under storage_dir;
    # the interface is small so an object-store provider can replace it without touching the billing code.
    storage_provider: str = "local"
    storage_dir: Path = BACKEND_DIR / "var" / "uploads"
    max_upload_bytes: int = 10 * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
