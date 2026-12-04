"""TAP control plane: a versioned REST API under /v1. The Kubernetes API is never exposed to tenants."""

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import app_settings
from app.api import (
    accounts,
    admin_billing,
    admin_payments,
    auth,
    billing,
    catalog,
    chat,
    embeddings,
    invitations,
    notifications,
    operations,
    public,
    requests,
    resources,
    signup,
)
from app.billing_jobs import run_billing_jobs
from app.catalog import load_catalog
from app.config import Settings, get_settings
from app.db import make_engine, make_sessionmaker
from app.metering import run_sampler
from app.model_backend import BackendError, ModelBackend, build_model_backend
from app.orchestrator import build_orchestrator
from app.orchestrator.base import Orchestrator, OrchestratorError
from app.security import KeyBox, LoginThrottle, RateLimiter
from app.services import Platform

log = logging.getLogger("tap")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}


def create_app(
    settings: Settings | None = None,
    orchestrator: Orchestrator | None = None,
    backend: ModelBackend | None = None,
    run_metering: bool = True,
) -> FastAPI:
    settings = settings or get_settings()
    engine = make_engine(settings.database_url)
    sessions = make_sessionmaker(engine)
    platform = Platform(
        settings=settings,
        catalog=load_catalog(settings.catalog_path),
        orchestrator=orchestrator or build_orchestrator(settings),
        backend=backend or build_model_backend(settings.model_backend),
        keybox=KeyBox(settings.secret_key),
    )

    @contextlib.asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if settings.seed_standard_packages:
            with sessions() as db:
                added = app_settings.seed_default_packages(db)
                if added:
                    log.info("seeded %d default standard packages", added)
        tasks: list[asyncio.Task] = []
        if run_metering:
            tasks.append(asyncio.create_task(run_sampler(sessions, platform, settings.metering_interval_seconds)))
            tasks.append(asyncio.create_task(
                run_billing_jobs(sessions, settings.billing_jobs_interval_seconds)))
        yield
        for task in tasks:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        await platform.backend.aclose()
        engine.dispose()

    app = FastAPI(title="TAP API", version="1", lifespan=lifespan, docs_url="/v1/docs",
                  openapi_url="/v1/openapi.json", redoc_url=None)
    app.state.settings = settings
    app.state.sessions = sessions
    app.state.platform = platform
    app.state.throttle = LoginThrottle()
    app.state.key_limiter = RateLimiter(settings.api_key_requests_per_minute)
    app.state.signup_limiter = RateLimiter(settings.signup_attempts_per_hour, window=3600)

    if settings.allowed_origins:
        app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins, allow_credentials=False,
                           allow_methods=["*"], allow_headers=["Authorization", "Content-Type"])

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        for key, value in SECURITY_HEADERS.items():
            response.headers.setdefault(key, value)
        return response

    @app.exception_handler(OrchestratorError)
    async def orchestrator_failed(request: Request, exc: OrchestratorError) -> JSONResponse:
        log.warning("orchestrator error on %s %s: %s", request.method, request.url.path, exc)
        return JSONResponse({"detail": str(exc)}, status_code=502)

    @app.exception_handler(BackendError)
    async def backend_failed(request: Request, exc: BackendError) -> JSONResponse:
        return JSONResponse({"detail": str(exc)}, status_code=502)

    @app.get("/healthz", include_in_schema=False)
    def healthz() -> dict:
        return {"ok": True}

    for module in (auth, signup, public, invitations, accounts, catalog, resources, operations, chat,
                   embeddings, requests, notifications, billing, admin_payments, admin_billing):
        app.include_router(module.router, prefix="/v1")
    return app
