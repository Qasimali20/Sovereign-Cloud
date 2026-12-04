import pytest
from fastapi import HTTPException

from app import passwords
from tests.conftest import PASSWORD, SSH_KEY


@pytest.mark.parametrize("weak", [
    "admin1234", "short1!", "Password123!", "1234567890", "aaaaaaaaaaaa", "abcabcabcabc", "qwerty2024!!",
    "TmcCloud#2026",  # contains the organisation name
    "zainab-was-here",  # contains the login
])
def test_weak_passwords_are_refused(weak):
    with pytest.raises(HTTPException):
        passwords.check(weak, login="zainab@acme.test", organization="TMC")


@pytest.mark.parametrize("strong", ["correct horse battery", "Monsoon-Kettle-47", "my blue bicycle runs fast"])
def test_reasonable_passwords_are_accepted(strong):
    passwords.check(strong, login="zainab@acme.test", organization="TMC")


def test_password_change_enforces_the_policy(client, tmc):
    headers, _ = tmc
    body = {"current_password": PASSWORD, "new_password": "admin1234"}
    r = client.post("/v1/me/password", headers=headers, json=body)
    assert r.status_code == 400 and "characters" in r.json()["detail"]


def test_audit_trail_records_actions_per_organisation(client, tmc, globex):
    client.post("/v1/auth/login", json={"email": "admin@tmc.test", "password": "wrong-password"})
    headers, project = tmc
    client.post("/v1/org/users", headers=headers, json={"email": "dev@tmc.test", "name": "Dev"})
    vm = client.post(f"/v1/projects/{project}/vms", headers=headers,
                     json={"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}).json()["resource"]
    client.post(f"/v1/projects/{project}/vms/{vm['id']}:stop", headers=headers)
    client.delete(f"/v1/projects/{project}/vms/{vm['id']}", headers=headers)

    events = client.get("/v1/org/audit", headers=headers).json()
    actions = [e["action"] for e in events]
    assert actions[:4] == ["vm.delete", "vm.stop", "vm.create", "user.create"]
    assert {"auth.login", "auth.login_failed"} <= set(actions)
    assert events[0]["target"] == "tmc-prod/web-1" and events[0]["actor"] == "admin@tmc.test"
    assert all(e["actor"] != "ops@globex.test" for e in events)  # only this organisation's events

    # Paging, members, and the platform view.
    older = client.get(f"/v1/org/audit?before={events[1]['id']}&limit=1", headers=headers).json()
    assert len(older) == 1 and older[0]["id"] < events[1]["id"]
    g_actions = [e["action"] for e in client.get("/v1/org/audit", headers=globex[0]).json()]
    assert "vm.create" not in g_actions
    assert client.get("/v1/admin/audit", headers=globex[0]).status_code == 403
    assert len(client.get("/v1/admin/audit", headers=headers).json()) >= len(events)


def test_audit_filters_and_csv_export(client, tmc):
    headers, project = tmc
    client.post("/v1/org/users", headers=headers, json={"email": "dev@tmc.test", "name": "Dev"})
    client.post("/v1/auth/login", json={"email": "admin@tmc.test", "password": "wrong-password"})

    # Prefix filter: "user" catches user.create but not auth.*
    user_events = client.get("/v1/org/audit?action=user", headers=headers).json()
    assert user_events and all(e["action"].startswith("user") for e in user_events)
    auth_events = client.get("/v1/org/audit?action=auth", headers=headers).json()
    assert all(e["action"].startswith("auth") for e in auth_events)

    # Actor substring filter.
    mine = client.get("/v1/org/audit?actor=admin@tmc", headers=headers).json()
    assert mine and all("admin@tmc" in e["actor"] for e in mine)
    assert client.get("/v1/org/audit?actor=nobody@example", headers=headers).json() == []

    # CSV export honours the same filters and comes back as a download.
    resp = client.get("/v1/org/audit.csv?action=user", headers=headers)
    assert resp.status_code == 200 and resp.headers["content-type"].startswith("text/csv")
    assert "attachment; filename=audit.csv" in resp.headers["content-disposition"]
    rows = [r for r in resp.text.splitlines() if r]
    assert rows[0].startswith("at_utc,actor,action")
    assert any("user.create" in r for r in rows[1:]) and not any("auth.login" in r for r in rows[1:])


def test_access_requests(client, tmc, globex):
    g_headers, _ = globex
    r = client.post("/v1/access-requests", headers=g_headers, json={"service": "vector-database", "message": "For RAG"})
    assert r.status_code == 201
    assert client.post("/v1/access-requests", headers=g_headers, json={"service": "vector-database"}).status_code == 409
    assert client.post("/v1/access-requests", headers=g_headers, json={"service": "Bad Name"}).status_code == 422
    assert [x["service"] for x in client.get("/v1/access-requests", headers=g_headers).json()] == ["vector-database"]
    assert client.get("/v1/access-requests", headers=tmc[0]).json() == []  # other organisations do not see it

    assert client.get("/v1/admin/access-requests", headers=g_headers).status_code == 403
    queue = client.get("/v1/admin/access-requests?status=open", headers=tmc[0]).json()
    assert queue[0]["organization"] == "Globex" and queue[0]["message"] == "For RAG"
    done = client.post(f"/v1/admin/access-requests/{queue[0]['id']}:handle", headers=tmc[0]).json()
    assert done["status"] == "handled"
    # Once handled, the organisation may ask again.
    assert client.post("/v1/access-requests", headers=g_headers, json={"service": "vector-database"}).status_code == 201
