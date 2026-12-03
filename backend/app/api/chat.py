"""Two ways to talk to a model endpoint, both metered per token.

* Playground: POST /v1/projects/{p}/llm/{id}/chat with the user's JWT; server-sent events carrying
  content deltas, then a final event with input tokens, output tokens and cost.
* OpenAI-compatible: POST /v1/chat/completions with the endpoint's `sk-tmc-…` key, JSON or `stream: true`,
  so existing SDKs and tools work unchanged.

Usage is written when the reply ends, from the runtime's own token counts. If the client disconnects
first, the tokens already generated are estimated and still recorded: an abandoned request is not free.
"""

import json
import time
from collections.abc import AsyncIterator
from typing import Any, Literal

import anyio
from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app import inference_billing
from app.api.resources import PlatformDep
from app.catalog import Model
from app.deps import DB, OwnedProject, bearer, owned_resource
from app.metering import token_cost
from app.model_backend import BackendError
from app.models import Resource, TokenUsage
from app.multimodal import MessageError, inspect
from app.security import api_key_digest

router = APIRouter(tags=["llm"])
SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


class TextPart(BaseModel):
    type: Literal["text"]
    text: str = Field(max_length=200_000)


class ImageURL(BaseModel):
    url: str = Field(max_length=12_000_000)  # an 8 MB image as base64, checked precisely by app.multimodal


class ImagePart(BaseModel):
    type: Literal["image_url"]
    image_url: ImageURL


class Message(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str | list[TextPart | ImagePart] = Field(max_length=200_000)


class PlaygroundRequest(BaseModel):
    messages: list[Message] = Field(min_length=1, max_length=200)
    max_tokens: int | None = Field(None, ge=1, le=32768)
    temperature: float | None = Field(None, ge=0, le=2)


def _estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4) if text else 0


def _record_usage(request: Request, resource: Resource, input_tokens: int, output_tokens: int, source: str) -> None:
    with request.app.state.sessions() as db:
        db.add(TokenUsage(project_id=resource.project_id, resource_id=resource.id,
                          input_tokens=input_tokens, output_tokens=output_tokens, source=source))
        inference_billing.charge(db, resource, input_tokens, output_tokens)  # deduct from a prepaid balance
        db.commit()


def _model_for(platform, resource: Resource) -> Model | None:
    return platform.catalog.model(resource.spec["model"])


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/projects/{project}/llm/{resource_id}/chat")
async def playground(project: OwnedProject, resource_id: str, body: PlaygroundRequest, request: Request,
                     platform: PlatformDep, db: DB) -> StreamingResponse:
    resource = await run_in_threadpool(owned_resource, db, project, resource_id, "llm")
    model = _model_for(platform, resource)
    if resource.status != "running" or model is None:
        return JSONResponse({"detail": "The endpoint is not running."}, status_code=409)
    if await run_in_threadpool(inference_billing.balance_exhausted, db, resource):
        return JSONResponse({"detail": "Your prepaid balance is exhausted. Add credit to continue."},
                            status_code=402)
    if model.kind != "chat":
        return JSONResponse({"detail": "This endpoint serves embeddings; use the embeddings tester."}, status_code=400)

    messages = [m.model_dump() for m in body.messages]
    try:
        checked = inspect(messages)
    except MessageError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    if checked.images and not model.vision:
        return JSONResponse({"detail": f"{model.name} does not accept images. Use a vision model."}, status_code=400)
    upstream: dict[str, Any] = {"messages": messages}
    if body.max_tokens:
        upstream["max_tokens"] = body.max_tokens
    if body.temperature is not None:
        upstream["temperature"] = body.temperature

    async def events() -> AsyncIterator[str]:
        text, usage, started = [], None, time.monotonic()
        try:
            async for chunk in platform.backend.chat_stream(model, upstream):
                if chunk.get("usage"):
                    usage = chunk["usage"]
                for choice in chunk.get("choices", []):
                    delta = choice.get("delta", {}).get("content")
                    if delta:
                        text.append(delta)
                        yield _sse({"type": "delta", "content": delta})
        except BackendError as exc:
            yield _sse({"type": "error", "message": str(exc)})
        finally:
            input_tokens = (usage or {}).get("prompt_tokens") or checked.estimated_tokens()
            output_tokens = (usage or {}).get("completion_tokens") or _estimate_tokens("".join(text))
            with anyio.CancelScope(shield=True):  # record even when the client has gone
                await run_in_threadpool(_record_usage, request, resource, input_tokens, output_tokens, "playground")
        yield _sse({
            "type": "done", "input_tokens": input_tokens, "output_tokens": output_tokens,
            "cost": token_cost(resource.spec, input_tokens, output_tokens),
            "seconds": round(time.monotonic() - started, 2),
        })

    return StreamingResponse(events(), media_type="text/event-stream", headers=SSE_HEADERS)


# OpenAI-compatible surface, authenticated by the endpoint's API key.

def _openai_error(status: int, message: str, kind: str = "invalid_request_error", code: str | None = None):
    return JSONResponse({"error": {"message": message, "type": kind, "code": code}}, status_code=status)


def _endpoint_for_key(request: Request) -> Resource | None:
    key = bearer(request)
    if not key:
        return None
    with request.app.state.sessions() as db:
        return db.scalar(select(Resource).where(Resource.api_key_hash == api_key_digest(key),
                                                Resource.deleted_at.is_(None)))


@router.get("/models")
async def list_models(request: Request, platform: PlatformDep):
    resource = await run_in_threadpool(_endpoint_for_key, request)
    if resource is None:
        return _openai_error(401, "Invalid API key.", "authentication_error", "invalid_api_key")
    return {"object": "list", "data": [{"id": resource.spec["model"], "object": "model", "owned_by": "tap",
                                        "created": int(resource.created_at)}]}


@router.post("/chat/completions")
async def chat_completions(request: Request, platform: PlatformDep):
    resource = await run_in_threadpool(_endpoint_for_key, request)
    if resource is None:
        return _openai_error(401, "Invalid API key.", "authentication_error", "invalid_api_key")
    retry_after = request.app.state.key_limiter.retry_after(resource.id)
    if retry_after:
        limit = request.app.state.key_limiter.limit
        response = _openai_error(429, f"Rate limit reached: {limit} requests per minute for this key. "
                                      f"Retry in {retry_after} s.", "rate_limit_error", "rate_limit_exceeded")
        response.headers["Retry-After"] = str(retry_after)
        return response
    if resource.status != "running":
        return _openai_error(409, "This endpoint is not running. Start it in the console.", code="endpoint_stopped")
    if await run_in_threadpool(inference_billing.exhausted_by_id, request.app.state.sessions, resource.id):
        return _openai_error(402, "Your prepaid balance is exhausted. Add credit in the console to continue.",
                             "insufficient_quota", "insufficient_quota")
    model = _model_for(platform, resource)
    if model is not None and model.kind != "chat":
        return _openai_error(400, f"`{resource.spec['model']}` is an embedding model. Use /v1/embeddings.",
                             code="not_a_chat_model")
    try:
        body = await request.json()
    except ValueError:
        return _openai_error(400, "The request body must be JSON.")
    if not isinstance(body, dict) or not isinstance(body.get("messages"), list) or not body["messages"]:
        return _openai_error(400, "`messages` must be a non-empty list.")
    requested = body.get("model")
    if requested and requested != resource.spec["model"]:
        return _openai_error(404, f"This key serves `{resource.spec['model']}`, not `{requested}`.",
                             code="model_not_found")
    try:
        checked = inspect(body["messages"])
    except MessageError as exc:
        return _openai_error(400, str(exc))
    if checked.images and not model.vision:
        return _openai_error(400, f"`{resource.spec['model']}` does not accept images.", code="images_not_supported")
    public_model = resource.spec["model"]
    stream = bool(body.get("stream"))
    wants_usage = bool((body.get("stream_options") or {}).get("include_usage"))
    body = {k: v for k, v in body.items() if k not in ("model", "stream", "stream_options", "user")}

    if not stream:
        try:
            reply = await platform.backend.chat(model, body)
        except BackendError as exc:
            return _openai_error(502, str(exc), "server_error", "upstream_unavailable")
        usage = reply.get("usage") or {}
        await run_in_threadpool(_record_usage, request, resource, usage.get("prompt_tokens", 0),
                                usage.get("completion_tokens", 0), "api")
        reply["model"] = public_model
        return reply

    async def chunks() -> AsyncIterator[str]:
        text, usage = [], None
        try:
            async for chunk in platform.backend.chat_stream(model, body):
                chunk["model"] = public_model
                if chunk.get("usage"):
                    usage = chunk["usage"]
                    if not wants_usage:
                        continue
                for choice in chunk.get("choices", []):
                    text.append(choice.get("delta", {}).get("content") or "")
                yield f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n"
        except BackendError as exc:
            yield _sse({"error": {"message": str(exc), "type": "server_error", "code": "upstream_unavailable"}})
        finally:
            input_tokens = (usage or {}).get("prompt_tokens") or checked.estimated_tokens()
            output_tokens = (usage or {}).get("completion_tokens") or _estimate_tokens("".join(text))
            with anyio.CancelScope(shield=True):
                await run_in_threadpool(_record_usage, request, resource, input_tokens, output_tokens, "api")
        yield "data: [DONE]\n\n"

    return StreamingResponse(chunks(), media_type="text/event-stream", headers=SSE_HEADERS)
