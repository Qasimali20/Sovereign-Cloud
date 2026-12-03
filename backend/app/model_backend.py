"""The ModelBackend: one chat contract over whatever serves the models.

Every serving runtime TAP targets (vLLM on DGX Spark, vLLM-Ascend or MindIE on Huawei Ascend) speaks the
OpenAI chat-completions protocol, so a single HTTP client covers them all; the catalogue says where each
model lives. Replicas are tried in order until one accepts the request (failover, not load balancing).
"""

import hashlib
import json
import math
from collections.abc import AsyncIterator
from typing import Any, Protocol

import httpx

from app.catalog import Model


class BackendError(Exception):
    """No replica could serve the request. The message is safe to show to the tenant."""


class ModelBackend(Protocol):
    async def health(self, model: Model) -> bool: ...
    async def chat(self, model: Model, body: dict[str, Any]) -> dict[str, Any]: ...
    def chat_stream(self, model: Model, body: dict[str, Any]) -> AsyncIterator[dict[str, Any]]: ...
    async def embeddings(self, model: Model, inputs: list[str]) -> dict[str, Any]: ...
    async def aclose(self) -> None: ...


def auth_headers(model: Model) -> dict[str, str]:
    """Bearer auth for the serving runtime. Each model carries its own key, so the header is built per
    request (one HTTP client serves every model, and different model servers use different keys)."""
    key = model.upstream.api_key
    return {"Authorization": f"Bearer {key}"} if key else {}


def upstream_body(model: Model, body: dict[str, Any], stream: bool) -> dict[str, Any]:
    """The tenant's request, addressed to the upstream model. Catalogue defaults fill gaps but never override
    what the tenant asked for, and output is capped at the catalogue's limit."""
    out = {**model.upstream.extra, **body, "model": model.upstream.model, "stream": stream}
    cap = model.upstream.max_tokens
    for key in ("max_tokens", "max_completion_tokens"):
        if key in out:
            out[key] = min(int(out[key]), cap)
    if "max_tokens" not in out and "max_completion_tokens" not in out:
        out["max_tokens"] = cap
    if stream:
        out["stream_options"] = {"include_usage": True}  # the final chunk carries token counts for metering
    return out


class OpenAICompatBackend:
    def __init__(self, timeout: float = 300) -> None:
        self._http = httpx.AsyncClient(
            timeout=httpx.Timeout(timeout, connect=3), limits=httpx.Limits(max_connections=200)
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def health(self, model: Model) -> bool:
        for base in model.upstream.replicas:
            try:
                r = await self._http.get(f"{base}/models", headers=auth_headers(model), timeout=5)
                if r.status_code == 200 and any(m.get("id") == model.upstream.model for m in r.json().get("data", [])):
                    return True
            except (httpx.HTTPError, ValueError):
                continue
        return False

    async def chat(self, model: Model, body: dict[str, Any]) -> dict[str, Any]:
        return await self._post(model, "/chat/completions", upstream_body(model, body, stream=False))

    async def embeddings(self, model: Model, inputs: list[str]) -> dict[str, Any]:
        return await self._post(model, "/embeddings", {"model": model.upstream.model, "input": inputs})

    async def _post(self, model: Model, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        """POST to the first replica that answers; a 5xx or connection failure moves on to the next."""
        last = "no replica configured"
        for base in model.upstream.replicas:
            try:
                r = await self._http.post(f"{base}{path}", json=payload, headers=auth_headers(model))
            except httpx.HTTPError as exc:
                last = f"{type(exc).__name__}"
                continue
            if r.status_code >= 500:
                last = f"HTTP {r.status_code}"
                continue
            if r.status_code >= 400:
                raise BackendError(_error_message(r.text, r.status_code))
            return r.json()
        raise BackendError(f"The model is unavailable ({last}).")

    async def chat_stream(self, model: Model, body: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        payload = upstream_body(model, body, stream=True)
        last = "no replica configured"
        for base in model.upstream.replicas:
            started = False
            try:
                async with self._http.stream("POST", f"{base}/chat/completions", json=payload,
                                             headers=auth_headers(model)) as r:
                    if r.status_code >= 500:
                        last = f"HTTP {r.status_code}"
                        continue
                    if r.status_code >= 400:
                        raise BackendError(_error_message((await r.aread()).decode(errors="replace"), r.status_code))
                    async for line in r.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            return
                        try:
                            chunk = json.loads(data)
                        except ValueError:
                            continue
                        started = True
                        yield chunk
                    return
            except httpx.HTTPError as exc:
                if started:  # mid-stream failure: the tenant has part of an answer, so do not replay on another replica
                    raise BackendError("The model stopped responding mid-answer.") from exc
                last = type(exc).__name__
        raise BackendError(f"The model is unavailable ({last}).")


def _error_message(text: str, status: int) -> str:
    try:
        detail = json.loads(text)
        message = detail.get("error", {}).get("message") or detail.get("message") or detail.get("detail")
        if message:
            return str(message)[:500]
    except (ValueError, AttributeError):
        pass
    return f"The model rejected the request (HTTP {status})."


class FakeBackend:
    """Answers locally, with realistic token counts. For tests and demos without model servers."""

    REPLY = "This is a test reply from TAP's fake model backend."

    async def aclose(self) -> None:
        pass

    async def health(self, model: Model) -> bool:
        return True

    @staticmethod
    def _usage(body: dict[str, Any]) -> dict[str, int]:
        prompt = sum(len(str(m.get("content", "")).split()) for m in body.get("messages", [])) + 8
        completion = len(FakeBackend.REPLY.split())
        return {"prompt_tokens": prompt, "completion_tokens": completion, "total_tokens": prompt + completion}

    async def chat(self, model: Model, body: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": "chatcmpl-fake",
            "object": "chat.completion",
            "model": model.upstream.model,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": self.REPLY}, "finish_reason": "stop"}],
            "usage": self._usage(body),
        }

    async def embeddings(self, model: Model, inputs: list[str]) -> dict[str, Any]:
        """Deterministic unit vectors derived from each input, so equal texts embed equally."""
        size = model.dimensions or 8
        data = []
        for i, text in enumerate(inputs):
            raw = [b - 127.5 for b in hashlib.sha256(text.encode()).digest() * (size // 32 + 1)][:size]
            norm = math.sqrt(sum(x * x for x in raw)) or 1.0
            data.append({"object": "embedding", "index": i, "embedding": [x / norm for x in raw]})
        tokens = sum(len(t.split()) + 1 for t in inputs)
        return {"object": "list", "data": data, "model": model.upstream.model,
                "usage": {"prompt_tokens": tokens, "total_tokens": tokens}}

    async def chat_stream(self, model: Model, body: dict[str, Any]) -> AsyncIterator[dict[str, Any]]:
        for word in self.REPLY.split(" "):
            yield {"id": "chatcmpl-fake", "object": "chat.completion.chunk", "model": model.upstream.model,
                   "choices": [{"index": 0, "delta": {"content": word + " "}, "finish_reason": None}]}
        yield {"id": "chatcmpl-fake", "object": "chat.completion.chunk", "model": model.upstream.model,
               "choices": [], "usage": self._usage(body)}


def build_model_backend(kind: str) -> ModelBackend:
    if kind == "fake":
        return FakeBackend()
    if kind == "openai":
        return OpenAICompatBackend()
    raise ValueError(f"Unknown model backend {kind!r}")
