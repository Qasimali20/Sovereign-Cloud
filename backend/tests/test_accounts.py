from tests.conftest import PASSWORD, login


def sign_in(client, email, password):
    r = client.post("/v1/auth/login", json={"email": email, "password": password})
    return r


def test_org_admin_manages_users(client, tmc):
    headers, _ = tmc
    r = client.post("/v1/org/users", headers=headers, json={"email": "Dev.One", "name": "Dev One"})
    assert r.status_code == 201, r.text
    new = r.json()
    assert new["email"] == "dev.one" and new["role"] == "member"

    first = sign_in(client, "dev.one", new["temporary_password"]).json()
    assert first["user"]["must_change_password"] is True
    dev = {"Authorization": f"Bearer {first['access_token']}"}

    # A member cannot manage users.
    assert client.get("/v1/org/users", headers=dev).status_code == 403

    # Changing the password clears the flag, returns a fresh token, and invalidates the old one.
    r = client.post("/v1/me/password", headers=dev,
                    json={"current_password": new["temporary_password"], "new_password": "a-new-password"})
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is False
    fresh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/v1/me", headers=fresh).status_code == 200

    # Reset by the admin: a new temporary password, and every session of that user ends.
    r = client.post(f"/v1/org/users/{new['id']}/reset-password", headers=headers)
    assert sign_in(client, "dev.one", r.json()["temporary_password"]).status_code == 200
    assert sign_in(client, "dev.one", "a-new-password").status_code == 401

    assert client.patch(f"/v1/org/users/{new['id']}", headers=headers, json={"role": "admin"}).json()["role"] == "admin"
    assert client.delete(f"/v1/org/users/{new['id']}", headers=headers).status_code == 204
    assert len(client.get("/v1/org/users", headers=headers).json()) == 1


def test_password_change_signs_out_other_sessions(client):
    old_token, _ = login(client, "admin@tmc.test")
    r = client.post("/v1/me/password", headers=old_token,
                    json={"current_password": PASSWORD, "new_password": "another-password"})
    new_token = {"Authorization": f"Bearer {r.json()['access_token']}"}
    import time
    time.sleep(1.01)  # tokens carry whole-second issue times
    r = client.post("/v1/me/password", headers=new_token,
                    json={"current_password": "another-password", "new_password": "third-password"})
    assert client.get("/v1/me", headers=new_token).status_code == 401


def test_user_validation(client, tmc):
    headers, _ = tmc
    assert client.post("/v1/org/users", headers=headers, json={"email": "x", "name": "X"}).status_code == 400
    assert client.post("/v1/org/users", headers=headers,
                       json={"email": "admin@tmc.test", "name": "Dup"}).status_code == 409
    assert client.post("/v1/me/password", headers=headers,
                       json={"current_password": PASSWORD, "new_password": "short"}).status_code == 400
    assert client.post("/v1/me/password", headers=headers,
                       json={"current_password": "wrong", "new_password": "long-enough"}).status_code == 400


def test_last_admin_and_self_protection(client, tmc):
    headers, _ = tmc
    me = client.get("/v1/me", headers=headers).json()
    assert client.patch(f"/v1/org/users/{me['id']}", headers=headers, json={"role": "member"}).status_code == 409
    assert client.delete(f"/v1/org/users/{me['id']}", headers=headers).status_code == 409


def test_admins_cannot_touch_other_organisations(client, tmc, globex):
    g_user = client.get("/v1/org/users", headers=globex[0]).json()[0]
    assert client.delete(f"/v1/org/users/{g_user['id']}", headers=tmc[0]).status_code == 404
    assert client.post(f"/v1/org/users/{g_user['id']}/reset-password", headers=tmc[0]).status_code == 404


def test_projects(client, tmc, globex):
    headers, first = tmc
    r = client.post("/v1/projects", headers=headers, json={"name": "staging"})
    assert r.status_code == 201
    assert client.post("/v1/projects", headers=headers, json={"name": "staging"}).status_code == 409
    assert client.post("/v1/projects", headers=headers, json={"name": "Bad Name"}).status_code == 400
    assert [p["name"] for p in client.get("/v1/projects", headers=headers).json()] == ["tmc-prod", "staging"]
    assert client.delete(f"/v1/projects/{r.json()['id']}", headers=globex[0]).status_code == 404
    assert client.delete(f"/v1/projects/{r.json()['id']}", headers=headers).status_code == 204
    assert client.delete(f"/v1/projects/{first}", headers=headers).status_code == 409  # last project


def test_platform_admin_creates_customers(client, tmc, globex):
    headers, _ = tmc
    assert client.get("/v1/admin/organizations", headers=globex[0]).status_code == 403
    r = client.post("/v1/admin/organizations", headers=headers, json={
        "name": "Initech", "slug": "initech", "admin_email": "boss@initech.test",
        "admin_name": "Bill", "project": "initech-prod"})
    assert r.status_code == 201, r.text
    created = r.json()
    assert client.post("/v1/admin/organizations", headers=headers, json={
        "name": "Initech 2", "slug": "initech", "admin_email": "x@initech.test",
        "admin_name": "X", "project": "p"}).status_code == 409
    orgs = {o["slug"]: o for o in client.get("/v1/admin/organizations", headers=headers).json()}
    assert orgs["initech"]["users"] == 1 and orgs["initech"]["projects"] == 1

    boss = sign_in(client, "boss@initech.test", created["admin"]["temporary_password"]).json()
    boss_headers = {"Authorization": f"Bearer {boss['access_token']}"}
    assert boss["user"]["role"] == "admin" and not boss["user"]["is_platform_admin"]
    assert [p["name"] for p in client.get("/v1/projects", headers=boss_headers).json()] == ["initech-prod"]
