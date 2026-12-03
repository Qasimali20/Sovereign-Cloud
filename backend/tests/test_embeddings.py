import base64
import math
import struct

import pytest

from app.embeddings import shorten


def endpoint(client, auth, model, name):
    headers, project = auth
    r = client.post(f"/v1/projects/{project}/llm", headers=headers, json={"name": name, "model": model}).json()
    client.get(f"/v1/operations/{r['operation']['id']}", headers=headers)
    return client.get(f"/v1/projects/{project}/llm/{r['resource']['id']}", headers=headers).json()


@pytest.fixture
def embedder(client, tmc):
    ep = endpoint(client, tmc, "qwen3-embedding-4b", "search")
    return ep, {"Authorization": f"Bearer {ep['api_key']}"}


def test_openai_compatible_embeddings_are_metered(client, tmc, embedder):
    ep, key = embedder
    r = client.post("/v1/embeddings", headers=key, json={"model": "qwen3-embedding-4b", "input": ["a", "b c"]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [d["index"] for d in body["data"]] == [0, 1] and len(body["data"][0]["embedding"]) == 2560
    assert body["usage"]["prompt_tokens"] > 0
    headers, project = tmc
    usage = client.get(f"/v1/projects/{project}/llm/{ep['id']}", headers=headers).json()["token_usage"]
    assert usage["input"] == body["usage"]["prompt_tokens"] and usage["output"] == 0 and usage["cost"] > 0


def test_shorter_vectors_are_unit_length_prefixes(client, embedder):
    _, key = embedder
    full = client.post("/v1/embeddings", headers=key, json={"input": "hello"}).json()["data"][0]["embedding"]
    short = client.post("/v1/embeddings", headers=key, json={"input": "hello", "dimensions": 256}).json()
    vector = short["data"][0]["embedding"]
    assert len(vector) == 256 and math.isclose(math.fsum(x * x for x in vector), 1.0, rel_tol=1e-9)
    assert vector == pytest.approx(shorten(full, 256))


def test_base64_encoding_matches_floats(client, embedder):
    _, key = embedder
    floats = client.post("/v1/embeddings", headers=key, json={"input": "x", "dimensions": 64}).json()
    packed = client.post("/v1/embeddings", headers=key,
                         json={"input": "x", "dimensions": 64, "encoding_format": "base64"}).json()
    decoded = struct.unpack("<64f", base64.b64decode(packed["data"][0]["embedding"]))
    assert decoded == pytest.approx(floats["data"][0]["embedding"], rel=1e-6)


@pytest.mark.parametrize("body", [
    {"input": []}, {"input": [""]}, {"input": 5}, {"input": "x", "dimensions": 8},
    {"input": "x", "dimensions": 99999}, {"input": "x", "encoding_format": "int8"},
    {"input": ["x"] * 513}, {"input": "x" * 32_001},
])
def test_invalid_embedding_requests(client, embedder, body):
    _, key = embedder
    assert client.post("/v1/embeddings", headers=key, json=body).status_code == 400


def test_chat_and_embedding_endpoints_stay_apart(client, tmc, embedder):
    ep, key = embedder
    r = client.post("/v1/chat/completions", headers=key, json={"messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 400 and r.json()["error"]["code"] == "not_a_chat_model"
    chat = endpoint(client, tmc, "qwen3.6-35b", "chat")
    r = client.post("/v1/embeddings", headers={"Authorization": f"Bearer {chat['api_key']}"}, json={"input": "x"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "not_an_embedding_model"


def test_console_tester_reports_similarity(client, tmc, embedder):
    ep, _ = embedder
    headers, project = tmc
    r = client.post(f"/v1/projects/{project}/llm/{ep['id']}/embed", headers=headers,
                    json={"inputs": ["same text", "same text", "different"], "dimensions": 128}).json()
    assert r["dimensions"] == 128 and len(r["preview"][0]) == 8
    assert r["similarity"][0][1] == pytest.approx(1.0) and r["similarity"][0][2] < 1.0
    assert r["input_tokens"] > 0 and r["cost"] > 0
