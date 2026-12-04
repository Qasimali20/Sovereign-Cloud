import json

import pytest

from app.metering import sample_once, usage
from app.models import UsageSample
from tests.conftest import SSH_KEY


def create(client, auth, path, body):
    headers, project = auth
    return client.post(f"/v1/projects/{project}/{path}", json=body, headers=headers)


def poll(client, auth, operation_id):
    return client.get(f"/v1/operations/{operation_id}", headers=auth[0]).json()


# Authentication

def test_login_rejects_wrong_password_and_unknown_email(client):
    assert client.post("/v1/auth/login", json={"email": "admin@tmc.test", "password": "nope"}).status_code == 401
    assert client.post("/v1/auth/login", json={"email": "who@x.test", "password": "nope"}).status_code == 401


def test_login_is_throttled_after_repeated_failures(client):
    for _ in range(5):
        client.post("/v1/auth/login", json={"email": "admin@tmc.test", "password": "wrong"})
    r = client.post("/v1/auth/login", json={"email": "admin@tmc.test", "password": "correct horse battery"})
    assert r.status_code == 429


def test_api_requires_a_valid_token(client):
    assert client.get("/v1/me").status_code == 401
    assert client.get("/v1/me", headers={"Authorization": "Bearer forged"}).status_code == 401


def test_me_and_catalog(client, tmc):
    assert client.get("/v1/me", headers=tmc[0]).json()["organization"]["slug"] == "tmc"
    catalog = client.get("/v1/catalog", headers=tmc[0]).json()
    assert {f["id"] for f in catalog["flavours"]} == {"small", "medium", "large"}
    assert all("upstream" not in m for m in catalog["models"])  # serving details stay private


# Virtual machines

def test_vm_lifecycle(client, tmc, orchestrator):
    r = create(client, tmc, "vms", {"name": "web-1", "flavour": "medium", "ssh_public_key": SSH_KEY})
    assert r.status_code == 202, r.text
    op = r.json()["operation"]
    done = poll(client, tmc, op["id"])
    assert done["status"] == "succeeded"
    vm = done["resource"]
    assert vm["status"] == "running"
    assert vm["connection"]["ssh_command"].endswith("ubuntu@10.0.0.5")
    assert vm["spec"]["vcpu"] == 2 and vm["spec"]["prices"]["vcpu_hour"] == 5.6

    headers, project = tmc
    base = f"/v1/projects/{project}/vms/{vm['id']}"
    assert client.post(base + ":stop", headers=headers).json()["status"] in ("stopping", "stopped")
    assert client.get(base, headers=headers).json()["status"] == "stopped"
    client.post(base + ":start", headers=headers)
    assert client.get(base, headers=headers).json()["status"] == "running"
    assert client.delete(base, headers=headers).status_code == 204
    assert client.get(base, headers=headers).status_code == 404
    assert orchestrator._items == {}


@pytest.mark.parametrize(("body", "status"), [
    ({"name": "Web 1", "flavour": "small", "ssh_public_key": SSH_KEY}, 400),
    ({"name": "web-1", "flavour": "huge", "ssh_public_key": SSH_KEY}, 400),
    ({"name": "web-1", "flavour": "small", "ssh_public_key": "not a key"}, 400),
])
def test_vm_validation(client, tmc, body, status):
    assert create(client, tmc, "vms", body).status_code == status


def test_vm_quota_and_duplicate_names(client, tmc):
    body = {"flavour": "small", "ssh_public_key": SSH_KEY}
    assert create(client, tmc, "vms", {**body, "name": "a"}).status_code == 202
    assert create(client, tmc, "vms", {**body, "name": "a"}).status_code == 409
    assert create(client, tmc, "vms", {**body, "name": "b"}).status_code == 202
    assert create(client, tmc, "vms", {**body, "name": "c"}).status_code == 409  # cap is 2 in tests


def test_two_tenants_can_use_the_same_name(client, tmc, globex):
    body = {"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}
    assert create(client, tmc, "vms", body).status_code == 202
    assert create(client, globex, "vms", body).status_code == 202


# Isolation

def test_other_tenants_resources_are_invisible(client, tmc, globex):
    r = create(client, tmc, "vms", {"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}).json()
    vm_id, op_id = r["resource"]["id"], r["operation"]["id"]
    g_headers, g_project = globex
    _, t_project = tmc
    assert client.get(f"/v1/projects/{t_project}/vms", headers=g_headers).status_code == 404
    assert client.get(f"/v1/projects/{t_project}/vms/{vm_id}", headers=g_headers).status_code == 404
    assert client.get(f"/v1/projects/{g_project}/vms/{vm_id}", headers=g_headers).status_code == 404
    assert client.delete(f"/v1/projects/{g_project}/vms/{vm_id}", headers=g_headers).status_code == 404
    assert client.get(f"/v1/operations/{op_id}", headers=g_headers).status_code == 404
    assert client.get(f"/v1/projects/{g_project}/vms", headers=g_headers).json() == []


def test_a_resource_is_only_found_under_its_own_kind(client, tmc):
    vm = create(client, tmc, "vms", {"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}).json()
    headers, project = tmc
    assert client.get(f"/v1/projects/{project}/databases/{vm['resource']['id']}", headers=headers).status_code == 404


# Databases

def test_database_lifecycle(client, tmc):
    r = create(client, tmc, "databases", {"name": "orders", "plan": "standard"})
    assert r.status_code == 202
    db = poll(client, tmc, r.json()["operation"]["id"])["resource"]
    assert db["status"] == "running"
    assert db["connection"]["uri"].startswith("postgresql://app:")
    assert db["connection"]["uri"].endswith("sslmode=require")
    assert db["spec"]["instances"] == 3
    assert create(client, tmc, "databases", {"name": "x", "plan": "nope"}).status_code == 400


# Model endpoints

def make_endpoint(client, auth):
    r = create(client, auth, "llm", {"name": "assistant", "model": "qwen3.6-35b"})
    assert r.status_code == 202, r.text
    poll(client, auth, r.json()["operation"]["id"])
    headers, project = auth
    return client.get(f"/v1/projects/{project}/llm/{r.json()['resource']['id']}", headers=headers).json()


def test_llm_endpoint_detail(client, tmc):
    ep = make_endpoint(client, tmc)
    assert ep["status"] == "running"
    assert ep["api_key"].startswith("sk-tmc-")
    assert ep["connection"] == {"base_url": "https://tap.example.com/v1", "model": "qwen3.6-35b"}
    assert create(client, tmc, "llm", {"name": "x", "model": "gpt-9"}).status_code == 400


def sse_events(text):
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ") and line[6:] != "[DONE]"]


def test_playground_streams_and_meters(client, tmc):
    ep = make_endpoint(client, tmc)
    headers, project = tmc
    r = client.post(f"/v1/projects/{project}/llm/{ep['id']}/chat", headers=headers,
                    json={"messages": [{"role": "user", "content": "What is sovereign AI?"}]})
    events = sse_events(r.text)
    assert "".join(e["content"] for e in events if e["type"] == "delta").startswith("This is a test reply")
    done = events[-1]
    assert done["type"] == "done" and done["output_tokens"] > 0 and done["cost"] > 0
    after = client.get(f"/v1/projects/{project}/llm/{ep['id']}", headers=headers).json()
    assert after["token_usage"]["output"] == done["output_tokens"]


def test_openai_compatible_api(client, tmc):
    ep = make_endpoint(client, tmc)
    key = {"Authorization": f"Bearer {ep['api_key']}"}
    body = {"model": "qwen3.6-35b", "messages": [{"role": "user", "content": "hi"}]}

    r = client.post("/v1/chat/completions", headers=key, json=body)
    assert r.status_code == 200 and r.json()["model"] == "qwen3.6-35b"

    r = client.post("/v1/chat/completions", headers=key, json={**body, "stream": True})
    assert r.text.rstrip().endswith("data: [DONE]")
    chunks = sse_events(r.text)
    assert all(c["model"] == "qwen3.6-35b" for c in chunks)
    assert not any(c.get("usage") for c in chunks)  # not requested, so not sent

    assert client.get("/v1/models", headers=key).json()["data"][0]["id"] == "qwen3.6-35b"
    assert client.post("/v1/chat/completions", headers=key, json={**body, "model": "other"}).status_code == 404
    bad_key = {"Authorization": "Bearer sk-tmc-bad"}
    assert client.post("/v1/chat/completions", headers=bad_key, json=body).status_code == 401

    headers, project = tmc
    usage_now = client.get(f"/v1/projects/{project}/usage", headers=headers).json()
    assert usage_now["tokens"]["input"] > 0 and usage_now["workloads"]["llm"] > 0


def test_rotate_api_key_replaces_the_old_one(client, tmc):
    ep = make_endpoint(client, tmc)
    headers, project = tmc
    old = ep["api_key"]
    body = {"model": "qwen3.6-35b", "messages": [{"role": "user", "content": "hi"}]}
    assert client.post("/v1/chat/completions", headers={"Authorization": f"Bearer {old}"},
                       json=body).status_code == 200

    rotated = client.post(f"/v1/projects/{project}/llm/{ep['id']}:rotate-key", headers=headers)
    assert rotated.status_code == 200, rotated.text
    new = rotated.json()["api_key"]
    assert new.startswith("sk-tmc-") and new != old

    # The old key stops working at once; the new key works and stays re-viewable on the detail.
    assert client.post("/v1/chat/completions", headers={"Authorization": f"Bearer {old}"},
                       json=body).status_code == 401
    assert client.post("/v1/chat/completions", headers={"Authorization": f"Bearer {new}"},
                       json=body).status_code == 200
    assert client.get(f"/v1/projects/{project}/llm/{ep['id']}", headers=headers).json()["api_key"] == new


def test_stopped_and_deleted_endpoints_refuse_their_key(client, tmc):
    ep = make_endpoint(client, tmc)
    headers, project = tmc
    key = {"Authorization": f"Bearer {ep['api_key']}"}
    body = {"messages": [{"role": "user", "content": "hi"}]}
    client.post(f"/v1/projects/{project}/llm/{ep['id']}:stop", headers=headers)
    assert client.post("/v1/chat/completions", headers=key, json=body).status_code == 409
    client.delete(f"/v1/projects/{project}/llm/{ep['id']}", headers=headers)
    assert client.post("/v1/chat/completions", headers=key, json=body).status_code == 401


# Metering

def test_sampler_meters_running_resources_with_instance_count(client, app, tmc):
    create(client, tmc, "vms", {"name": "web-1", "flavour": "medium", "ssh_public_key": SSH_KEY})
    create(client, tmc, "databases", {"name": "orders", "plan": "standard"})
    platform = app.state.platform
    with app.state.sessions() as db:
        assert sample_once(db, platform, seconds=3600) == 2
        samples = {s.vcpu: s for s in db.query(UsageSample)}
        assert set(samples) == {2, 6}  # VM: 2 vCPU; database: 2 vCPU × 3 instances
        result = usage(db, platform.catalog, tmc[1], 0, 1e12)
    vm, database = result["compute"]["vm"], result["compute"]["database"]
    assert vm["cost"] == pytest.approx(2 * 5.60 + 4 * 1.40 + 40 * 0.056)  # one hour of a medium VM and its disk
    assert database["cost"] == pytest.approx(6 * 8.40 + 12 * 1.68 + 60 * 0.056)
    fixed = sum(c["total"] for c in result["platform_charges"])  # none on the DGX catalogue
    assert result["total"] == pytest.approx(vm["cost"] + database["cost"] + fixed)


def test_stopped_resources_are_not_metered(client, app, tmc):
    vm = create(client, tmc, "vms", {"name": "web-1", "flavour": "small", "ssh_public_key": SSH_KEY}).json()
    headers, project = tmc
    client.post(f"/v1/projects/{project}/vms/{vm['resource']['id']}:stop", headers=headers)
    with app.state.sessions() as db:
        assert sample_once(db, app.state.platform, seconds=60) == 0


def test_api_keys_are_rate_limited(client, tmc):
    ep = make_endpoint(client, tmc)
    key = {"Authorization": f"Bearer {ep['api_key']}"}
    body = {"messages": [{"role": "user", "content": "hi"}]}
    codes = [client.post("/v1/chat/completions", headers=key, json=body).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]  # the limit is 5 per minute in tests
    r = client.post("/v1/chat/completions", headers=key, json=body)
    assert r.json()["error"]["code"] == "rate_limit_exceeded" and int(r.headers["Retry-After"]) > 0


# Capacity ceiling (across all tenants)

def test_capacity_ceiling_refuses_work_the_platform_cannot_host(client, app, tmc, globex):
    settings = app.state.platform.settings
    settings.capacity_vcpu, settings.capacity_memory_gb, settings.capacity_storage_gb = 4, 8, 200
    body = {"flavour": "medium", "ssh_public_key": SSH_KEY}  # 2 vCPU, 4 GB, 40 GB disk
    assert create(client, tmc, "vms", {**body, "name": "a"}).status_code == 202
    assert create(client, globex, "vms", {**body, "name": "b"}).status_code == 202  # ceiling is shared
    r = create(client, tmc, "vms", {"name": "c", "flavour": "small", "ssh_public_key": SSH_KEY})
    assert r.status_code == 409 and "Not enough capacity" in r.json()["detail"]
    assert "globex" not in r.json()["detail"].lower()  # never says who holds the rest

    headers, project = tmc
    vm_a = client.get(f"/v1/projects/{project}/vms", headers=headers).json()[0]
    client.post(f"/v1/projects/{project}/vms/{vm_a['id']}:stop", headers=headers)  # stopping frees CPU and memory
    assert create(client, tmc, "vms", {"name": "c", "flavour": "small", "ssh_public_key": SSH_KEY}).status_code == 202
    r = client.post(f"/v1/projects/{project}/vms/{vm_a['id']}:start", headers=headers)
    assert r.status_code == 409  # no room to start it again until something else stops

    cap = client.get("/v1/admin/capacity", headers=headers).json()
    assert cap["used"] == {"vcpu": 3, "memory_gb": 6, "storage_gb": 100}  # the stopped VM still holds its disk
    assert client.get("/v1/admin/capacity", headers=globex[0]).status_code == 403


def test_database_capacity_counts_every_instance(client, app, tmc):
    app.state.platform.settings.capacity_vcpu = 5  # a dev database needs 1 vCPU x 3 instances
    assert create(client, tmc, "databases", {"name": "one", "plan": "dev"}).status_code == 202
    assert create(client, tmc, "databases", {"name": "two", "plan": "dev"}).status_code == 409


def test_vm_mac_is_stable_and_locally_administered():
    from app.orchestrator.kubernetes import stable_mac

    mac = stable_mac("tap-acme-prod-abc123", "web-1-9f2c1e")
    assert mac == stable_mac("tap-acme-prod-abc123", "web-1-9f2c1e")  # same VM, same MAC on every start
    assert mac != stable_mac("tap-acme-prod-abc123", "web-2-1d0e7a")
    first = int(mac.split(":")[0], 16)
    assert first & 0b10 and not first & 0b1  # locally administered, unicast


# Images in chat

PIXEL = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhK"
         "mMIQAAAABJRU5ErkJggg==")


def image_message(url=PIXEL, text="What is in this image?"):
    return [{"role": "user", "content": [{"type": "text", "text": text},
                                         {"type": "image_url", "image_url": {"url": url}}]}]


def endpoint_on(client, auth, model, name):
    headers, project = auth
    r = client.post(f"/v1/projects/{project}/llm", headers=headers, json={"name": name, "model": model}).json()
    client.get(f"/v1/operations/{r['operation']['id']}", headers=headers)
    return client.get(f"/v1/projects/{project}/llm/{r['resource']['id']}", headers=headers).json()


def test_vision_models_take_images_in_both_surfaces(client, tmc):
    headers, project = tmc
    vl = endpoint_on(client, tmc, "qwen3-vl-30b", "vision")
    r = client.post(f"/v1/projects/{project}/llm/{vl['id']}/chat", headers=headers, json={"messages": image_message()})
    assert r.status_code == 200 and '"type": "done"' in r.text
    key = {"Authorization": f"Bearer {vl['api_key']}"}
    assert client.post("/v1/chat/completions", headers=key, json={"messages": image_message()}).status_code == 200
    models = client.get("/v1/catalog", headers=headers).json()["models"]
    assert any(m["id"] == "qwen3-vl-30b" and m["vision"] for m in models)


def test_text_models_refuse_images(client, tmc):
    headers, project = tmc
    text_only = endpoint_on(client, tmc, "qwen3.6-35b", "text")
    r = client.post(f"/v1/projects/{project}/llm/{text_only['id']}/chat", headers=headers,
                    json={"messages": image_message()})
    assert r.status_code == 400 and "does not accept images" in r.json()["detail"]
    key = {"Authorization": f"Bearer {text_only['api_key']}"}
    r = client.post("/v1/chat/completions", headers=key, json={"messages": image_message()})
    assert r.status_code == 400 and r.json()["error"]["code"] == "images_not_supported"


def test_image_links_and_oversized_or_too_many_images_are_refused(client, tmc):
    vl = endpoint_on(client, tmc, "qwen3-vl-30b", "vision")
    key = {"Authorization": f"Bearer {vl['api_key']}"}
    ssrf = client.post("/v1/chat/completions", headers=key,
                       json={"messages": image_message("http://169.254.169.254/latest/meta-data/")})
    assert ssrf.status_code == 400 and "not fetched" in ssrf.json()["error"]["message"]
    many = [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": PIXEL}}] * 5}]
    assert client.post("/v1/chat/completions", headers=key, json={"messages": many}).status_code == 400
    huge = "data:image/png;base64," + "A" * (12 * 1024 * 1024)
    assert client.post("/v1/chat/completions", headers=key, json={"messages": image_message(huge)}).status_code == 400
