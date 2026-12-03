"""Embeddings: OpenAI-compatible /v1/embeddings keyed by an endpoint's API key, and a console tester."""

from typing import Any

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app import inference_billing
from app.api.chat import _endpoint_for_key, _openai_error, _record_usage
from app.api.resources import PlatformDep
from app.deps import DB, OwnedProject, owned_resource
from app.embeddings import EmbeddingError, check_dimensions, cosine, encode, parse_inputs, shorten
from app.metering import token_cost
from app.model_backend import BackendError

router = APIRouter(tags=["embeddings"])


async def _embed(platform, resource, inputs: list[str], dimensions: int) -> tuple[list[list[float]], int]:
    model = platform.catalog.model(resource.spec["model"])
    reply = await platform.backend.embeddings(model, inputs)
    vectors = [shorten(item["embedding"], dimensions) for item in sorted(reply["data"], key=lambda d: d["index"])]
    return vectors, int((reply.get("usage") or {}).get("prompt_tokens") or 0)


@router.post("/embeddings")
async def create_embeddings(request: Request, platform: PlatformDep):
    resource = await run_in_threadpool(_endpoint_for_key, request)
    if resource is None:
        return _openai_error(401, "Invalid API key.", "authentication_error", "invalid_api_key")
    retry_after = request.app.state.key_limiter.retry_after(resource.id)
    if retry_after:
        response = _openai_error(429, f"Rate limit reached. Retry in {retry_after} s.", "rate_limit_error",
                                 "rate_limit_exceeded")
        response.headers["Retry-After"] = str(retry_after)
        return response
    if resource.status != "running":
        return _openai_error(409, "This endpoint is not running. Start it in the console.", code="endpoint_stopped")
    if await run_in_threadpool(inference_billing.exhausted_by_id, request.app.state.sessions, resource.id):
        return _openai_error(402, "Your prepaid balance is exhausted. Add credit in the console to continue.",
                             "insufficient_quota", "insufficient_quota")
    model = platform.catalog.model(resource.spec["model"])
    if model is None or model.kind != "embedding":
        return _openai_error(400, f"`{resource.spec['model']}` is a chat model. Use /v1/chat/completions.",
                             code="not_an_embedding_model")
    try:
        body: Any = await request.json()
    except ValueError:
        return _openai_error(400, "The request body must be JSON.")
    if not isinstance(body, dict):
        return _openai_error(400, "The request body must be a JSON object.")
    if body.get("model") and body["model"] != resource.spec["model"]:
        return _openai_error(404, f"This key serves `{resource.spec['model']}`, not `{body['model']}`.",
                             code="model_not_found")
    encoding_format = body.get("encoding_format", "float")
    if encoding_format not in ("float", "base64"):
        return _openai_error(400, "`encoding_format` must be 'float' or 'base64'.")
    try:
        inputs = parse_inputs(body.get("input"))
        dimensions = check_dimensions(body.get("dimensions"), model.dimensions or 0)
    except EmbeddingError as exc:
        return _openai_error(400, str(exc))
    try:
        vectors, tokens = await _embed(platform, resource, inputs, dimensions)
    except BackendError as exc:
        return _openai_error(502, str(exc), "server_error", "upstream_unavailable")
    await run_in_threadpool(_record_usage, request, resource, tokens, 0, "api")
    return {
        "object": "list",
        "model": resource.spec["model"],
        "data": [{"object": "embedding", "index": i, "embedding": encode(v, encoding_format)}
                 for i, v in enumerate(vectors)],
        "usage": {"prompt_tokens": tokens, "total_tokens": tokens},
    }


class EmbedTest(BaseModel):
    inputs: list[str] = Field(min_length=1, max_length=8)
    dimensions: int | None = None


@router.post("/projects/{project}/llm/{resource_id}/embed")
async def try_embeddings(project: OwnedProject, resource_id: str, body: EmbedTest, request: Request,
                         platform: PlatformDep, db: DB):
    """The console's tester: embed a few texts and see how similar they are. Metered like the API."""
    resource = await run_in_threadpool(owned_resource, db, project, resource_id, "llm")
    model = platform.catalog.model(resource.spec["model"])
    if resource.status != "running" or model is None:
        return JSONResponse({"detail": "The endpoint is not running."}, status_code=409)
    if await run_in_threadpool(inference_billing.balance_exhausted, db, resource):
        return JSONResponse({"detail": "Your prepaid balance is exhausted. Add credit to continue."},
                            status_code=402)
    if model.kind != "embedding":
        return JSONResponse({"detail": "This endpoint serves a chat model; use the Playground."}, status_code=400)
    try:
        inputs = parse_inputs(body.inputs)
        dimensions = check_dimensions(body.dimensions, model.dimensions or 0)
        vectors, tokens = await _embed(platform, resource, inputs, dimensions)
    except EmbeddingError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    except BackendError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=502)
    await run_in_threadpool(_record_usage, request, resource, tokens, 0, "playground")
    return {
        "dimensions": dimensions,
        "preview": [[round(x, 5) for x in v[:8]] for v in vectors],
        "similarity": [[round(cosine(a, b), 4) for b in vectors] for a in vectors],
        "input_tokens": tokens,
        "cost": token_cost(resource.spec, tokens, 0),
    }
