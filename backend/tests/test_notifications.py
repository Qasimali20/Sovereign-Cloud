from app.orchestrator.base import Status
from tests.conftest import SSH_KEY


def bell(client, headers):
    return client.get("/v1/notifications", headers=headers).json()


def test_creator_is_told_when_a_resource_is_ready(client, tmc, globex):
    headers, project = tmc
    r = client.post(f"/v1/projects/{project}/vms", headers=headers,
                    json={"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}).json()
    client.get(f"/v1/operations/{r['operation']['id']}", headers=headers)  # the poll that sees it running
    box = bell(client, headers)
    assert box["unread"] == 1
    note = box["items"][0]
    assert note["title"] == "VM web-1 is ready" and note["level"] == "success"
    assert note["link"] == f"/vms/{r['resource']['id']}"
    assert bell(client, globex[0])["unread"] == 0  # nobody else is told

    # Polling again does not notify twice.
    client.get(f"/v1/projects/{project}/vms/{r['resource']['id']}", headers=headers)
    assert bell(client, headers)["unread"] == 1


def test_creator_is_told_when_a_resource_fails(client, app, tmc, orchestrator, monkeypatch):
    headers, project = tmc
    monkeypatch.setattr(orchestrator, "database_status", lambda ns, name: Status("error", "ErrorUnschedulable"))
    r = client.post(f"/v1/projects/{project}/databases", headers=headers, json={"name": "orders", "plan": "dev"}).json()
    client.get(f"/v1/operations/{r['operation']['id']}", headers=headers)
    note = bell(client, headers)["items"][0]
    assert note["title"] == "Database orders failed to start" and note["level"] == "error"
    assert "ErrorUnschedulable" in note["body"]


def test_mark_read(client, tmc, globex):
    headers, project = tmc
    for name in ("a", "b"):
        r = client.post(f"/v1/projects/{project}/llm", headers=headers, json={"name": name, "model": "qwen3.6-35b"})
        client.get(f"/v1/operations/{r.json()['operation']['id']}", headers=headers)
    items = bell(client, headers)["items"]
    assert client.post(f"/v1/notifications/{items[0]['id']}:read", headers=globex[0]).status_code == 404
    assert client.post(f"/v1/notifications/{items[0]['id']}:read", headers=headers).json()["read"] is True
    assert bell(client, headers)["unread"] == 1
    assert client.post("/v1/notifications:read-all", headers=headers).json() == {"marked": 1}
    assert bell(client, headers)["unread"] == 0


def test_access_requests_notify_operators_and_then_the_requester(client, tmc, globex):
    g_headers, _ = globex
    client.post("/v1/access-requests", headers=g_headers, json={"service": "vector-database"})
    note = bell(client, tmc[0])["items"][0]  # the TMC admin is a platform operator
    assert note["title"] == "Access request: vector-database" and "Globex" in note["body"]
    queue = client.get("/v1/admin/access-requests", headers=tmc[0]).json()
    client.post(f"/v1/admin/access-requests/{queue[0]['id']}:handle", headers=tmc[0])
    assert bell(client, g_headers)["items"][0]["title"] == "Your request for vector-database was handled"
