"""The OpenAI-compatible backend must send each model's own Bearer key to its upstream server.

The Ascend production servers require an API key (the DGX Spark dev cluster did not), and different model
servers use different keys, so the header is built per model, per request.
"""

import asyncio

import httpx

from app.catalog import Model, TokenPrices, Upstream
from app.model_backend import OpenAICompatBackend, auth_headers


def _model(api_key: str | None = None, kind: str = "chat") -> Model:
    return Model(
        id="m", name="M", params="1B", context=1024, kind=kind,
        price_per_million=TokenPrices(input=1, output=1),
        upstream=Upstream(model="srv", replicas=["http://srv/v1"], api_key=api_key),
    )


def test_auth_headers_present_and_absent() -> None:
    assert auth_headers(_model(api_key="sk-abc")) == {"Authorization": "Bearer sk-abc"}
    assert auth_headers(_model()) == {}  # no key configured -> no header


def _capturing_backend(seen: list[str | None]) -> OpenAICompatBackend:
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers.get("authorization"))
        return httpx.Response(200, json={"id": "x", "choices": [], "data": [], "usage": {}})

    backend = OpenAICompatBackend()
    backend._http = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return backend


def test_chat_sends_the_models_bearer_token() -> None:
    seen: list[str | None] = []
    backend = _capturing_backend(seen)

    async def run() -> None:
        await backend.chat(_model(api_key="sk-chat"), {"messages": []})
        await backend.aclose()

    asyncio.run(run())
    assert seen == ["Bearer sk-chat"]


def test_embeddings_send_a_key_when_set_and_none_when_not() -> None:
    seen: list[str | None] = []
    backend = _capturing_backend(seen)

    async def run() -> None:
        await backend.embeddings(_model(api_key="sk-embed", kind="embedding"), ["hi"])
        await backend.embeddings(_model(kind="embedding"), ["hi"])
        await backend.aclose()

    asyncio.run(run())
    assert seen == ["Bearer sk-embed", None]
