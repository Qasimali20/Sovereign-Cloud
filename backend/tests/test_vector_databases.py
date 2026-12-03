import pytest

from app.metering import sample_once
from app.models import UsageSample
from app.orchestrator.base import DatabaseSpec


def create(client, auth, body):
    headers, project = auth
    return client.post(f"/v1/projects/{project}/vector-databases", headers=headers, json=body)


def test_vector_database_lifecycle(client, tmc):
    headers, project = tmc
    r = create(client, tmc, {"name": "embeddings", "plan": "vector-dev"})
    assert r.status_code == 202, r.text
    done = client.get(f"/v1/operations/{r.json()['operation']['id']}", headers=headers).json()
    vdb = done["resource"]
    assert done["status"] == "succeeded" and vdb["kind"] == "vectordb"
    assert vdb["spec"]["engine"] == "PostgreSQL + pgvector" and vdb["spec"]["extensions"] == ["vector"]
    assert vdb["connection"]["uri"].startswith("postgresql://")
    # Listed with vector databases only, and found only under its own kind.
    listed = client.get(f"/v1/projects/{project}/vector-databases", headers=headers).json()
    assert [x["name"] for x in listed] == ["embeddings"]
    assert client.get(f"/v1/projects/{project}/databases", headers=headers).json() == []
    assert client.get(f"/v1/projects/{project}/databases/{vdb['id']}", headers=headers).status_code == 404
    assert client.delete(f"/v1/projects/{project}/vector-databases/{vdb['id']}", headers=headers).status_code == 204


def test_plans_belong_to_their_kind(client, tmc):
    headers, project = tmc
    assert create(client, tmc, {"name": "x", "plan": "dev"}).status_code == 400
    r = client.post(f"/v1/projects/{project}/databases", headers=headers, json={"name": "x", "plan": "vector-dev"})
    assert r.status_code == 400


def test_vector_databases_are_metered_and_count_against_capacity(client, app, tmc):
    create(client, tmc, {"name": "embeddings", "plan": "vector-dev"})  # 1 vCPU, 4 GB, 20 GB x 3 instances
    with app.state.sessions() as db:
        assert sample_once(db, app.state.platform, seconds=3600) == 1
        sample = db.query(UsageSample).one()
        assert (sample.vcpu, sample.memory_gb, sample.storage_gb) == (3, 12, 60)
    cap = client.get("/v1/admin/capacity", headers=tmc[0]).json()
    assert cap["used"] == {"vcpu": 3, "memory_gb": 12, "storage_gb": 60}


def test_cluster_manifest_enables_pgvector_only_for_vector_databases():
    from pathlib import Path

    import yaml
    from jinja2 import Environment, FileSystemLoader, StrictUndefined

    env = Environment(loader=FileSystemLoader(Path("app/orchestrator/templates")), undefined=StrictUndefined)
    def render(extensions):
        return yaml.safe_load(env.get_template("database.yaml.j2").render(
            namespace="ns", name="db", instances=3, vcpu=1, memory_gb=4, storage_gb=20, extensions=extensions))
    vector = render(["vector"])["spec"]["bootstrap"]["initdb"]
    assert vector["postInitApplicationSQL"] == ["CREATE EXTENSION IF NOT EXISTS vector"]
    assert "postInitApplicationSQL" not in render([])["spec"]["bootstrap"]["initdb"]


def test_only_allowlisted_extensions():
    with pytest.raises(ValueError):
        DatabaseSpec(1, 2, 10, 3, extensions=("vector; DROP DATABASE app",))
