import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.db import Base
from app.main import create_app
from app.model_backend import FakeBackend
from app.models import Organization, Project, User
from app.orchestrator.fake import FakeOrchestrator
from app.security import hash_password

PASSWORD = "correct horse battery"
SSH_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJ0dGVzdGtleWZvcnRhcHRlc3RzMDEyMzQ1Njc4OTAxMjM0 test@tap"


@pytest.fixture
def orchestrator() -> FakeOrchestrator:
    return FakeOrchestrator(boot_seconds=0, address="10.0.0.5")


@pytest.fixture
def app(orchestrator, tmp_path):
    # _env_file=None keeps tests hermetic: they must not pick up a developer's backend/.env (catalogue path,
    # database URL, keys), which would otherwise bleed in through pydantic-settings and break the suite.
    # storage_dir is a per-test temp directory so uploads never touch the repo's working tree.
    settings = Settings(_env_file=None, database_url="sqlite://", orchestrator="fake", model_backend="fake",
                        public_base_url="https://tap.example.com", max_vms_per_project=2,
                        api_key_requests_per_minute=5, storage_dir=tmp_path / "uploads",
                        seed_standard_packages=False)  # tests seed their own packages, stay hermetic
    app = create_app(settings, orchestrator=orchestrator, backend=FakeBackend(), run_metering=False)
    engine = app.state.sessions.kw["bind"]
    Base.metadata.create_all(engine)
    with app.state.sessions() as db:
        for slug, name, email in (("tmc", "TMC", "admin@tmc.test"), ("globex", "Globex", "ops@globex.test")):
            org = Organization(name=name, slug=slug)
            db.add(org)
            db.flush()
            db.add(User(organization_id=org.id, email=email, name=name + " Admin", email_verified=True,
                        password_hash=hash_password(PASSWORD), role="admin", is_platform_admin=slug == "tmc",
                        is_payment_reviewer=slug == "tmc"))  # TMC admin is also on the finance team in tests
            db.add(Project(organization_id=org.id, name=f"{slug}-prod", namespace=f"tap-{slug}-prod-abc123"))
        db.commit()
    return app


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


def login(client: TestClient, email: str) -> tuple[dict, str]:
    r = client.post("/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    project = client.get("/v1/projects", headers=headers).json()[0]["id"]
    return headers, project


@pytest.fixture
def tmc(client):
    return login(client, "admin@tmc.test")


@pytest.fixture
def globex(client):
    return login(client, "ops@globex.test")
