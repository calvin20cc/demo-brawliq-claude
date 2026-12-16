"""FastAPI application entrypoint for the BrawlIQ ML service.

Start locally:
    uv run uvicorn ml_service.api:app --reload
"""

from __future__ import annotations

import asyncio
import contextlib
import io
import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import joblib
import sentry_sdk
import structlog
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from .config import Settings, get_settings
from .db import get_db
from .models import InsufficientHistoryError
from .observability import SERVICE_NAME, init_observability
from .poll import run_prediction_poll
from .routers.calibration import router as calibration_router
from .routers.predict import router as predict_router
from .routers.webhooks import router as webhooks_router
from .schemas import HealthResponse

log = structlog.get_logger(__name__)


# ── Model loader ──────────────────────────────────────────────────────────────


def _load_model(settings: Settings) -> tuple[Any, dict[str, Any]]:
    """Download the active model artifact from Supabase Storage and load it.

    If ACTIVE_MODEL_PATH is set, that specific artifact is loaded.
    Otherwise, the most recently created .joblib file in the bucket is used.

    Raises RuntimeError if no artifact is found or loading fails.
    """
    db = get_db()
    bucket = settings.ml_model_storage_bucket

    if settings.active_model_path:
        artifact_name = settings.active_model_path
    else:
        files: list[dict[str, Any]] = db.storage.from_(bucket).list() or []
        joblib_files = [f for f in files if str(f.get("name", "")).endswith(".joblib")]
        if not joblib_files:
            raise RuntimeError(
                f"No .joblib artifacts found in Storage bucket '{bucket}'. "
                "Run 'make train-and-publish' first or set ACTIVE_MODEL_PATH."
            )
        # Sort by created_at desc; fall back to name sort for determinism
        joblib_files.sort(
            key=lambda f: (f.get("created_at") or f.get("name", "")),
            reverse=True,
        )
        artifact_name = str(joblib_files[0]["name"])

    log.info("loading_model_artifact", name=artifact_name, bucket=bucket)

    artifact_bytes: bytes = db.storage.from_(bucket).download(artifact_name)
    if isinstance(artifact_bytes, str):
        artifact_bytes = artifact_bytes.encode("latin-1")
    model: Any = joblib.load(io.BytesIO(artifact_bytes))

    # Load companion metadata JSON (same stem + .metadata.json)
    stem = artifact_name.removesuffix(".joblib")
    metadata_name = f"{stem}.metadata.json"
    try:
        metadata_bytes: bytes = db.storage.from_(bucket).download(metadata_name)
        if isinstance(metadata_bytes, str):
            metadata_bytes = metadata_bytes.encode("latin-1")
        metadata: dict[str, Any] = json.loads(metadata_bytes)
    except Exception:
        log.warning("metadata_not_found_using_fallback", name=metadata_name)
        metadata = {"model_version": stem, "feature_list": []}

    log.info("model_loaded", version=metadata.get("model_version", stem))
    return model, metadata


# ── Lifespan ──────────────────────────────────────────────────────────────────


def assert_production_secrets(settings: Settings) -> None:
    """Refuse to serve in production with unauthenticated endpoints.

    With ML_SERVICE_API_KEY unset the /v1/* routes skip auth, and with WEBHOOK_SECRET
    unset the fights webhook skips its HMAC check. That is convenient locally but
    would expose both on a public URL, so production must set them.
    """
    if settings.brawliq_env != "production":
        return
    missing = [
        name
        for name, value in (
            ("ML_SERVICE_API_KEY", settings.ml_service_api_key),
            ("WEBHOOK_SECRET", settings.webhook_secret),
        )
        if not value
    ]
    if missing:
        raise RuntimeError(
            "Refusing to start in production without: "
            + ", ".join(missing)
            + ". These guard the public /v1/* and /webhooks/fights endpoints."
        )


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    init_observability(settings)

    try:
        assert_production_secrets(settings)
    except RuntimeError as exc:
        log.error("insecure_production_config", error=str(exc))
        raise SystemExit(1) from exc

    try:
        model, metadata = _load_model(settings)
    except Exception as exc:
        log.error("model_load_failed_fatal", error=repr(exc))
        raise SystemExit(1) from exc

    app.state.model = model
    app.state.model_metadata = metadata

    poll_task = asyncio.create_task(run_prediction_poll(model=model, metadata=metadata))

    yield

    poll_task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await poll_task

    sentry_sdk.flush(timeout=2)


# ── App ───────────────────────────────────────────────────────────────────────


app = FastAPI(
    title="BrawlIQ ML Service",
    description="Fight outcome prediction service for the BrawlIQ platform.",
    version="0.1.0",
    lifespan=lifespan,
)


# ── RFC 7807 exception handlers (must be registered before middleware) ─────────


@app.exception_handler(InsufficientHistoryError)
async def insufficient_history_handler(
    request: Request, exc: InsufficientHistoryError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "type": "https://brawliq.com/errors/insufficient-history",
            "title": "Insufficient Fighter History",
            "status": 422,
            "detail": str(exc),
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "type": f"https://brawliq.com/errors/http-{exc.status_code}",
            "title": exc.detail,
            "status": exc.status_code,
            "detail": exc.detail,
        },
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "type": "https://brawliq.com/errors/validation",
            "title": "Validation Error",
            "status": 422,
            "detail": str(exc.errors()),
        },
    )


@app.exception_handler(ValueError)
async def value_error_handler(request: Request, exc: ValueError) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={
            "type": "https://brawliq.com/errors/not-found",
            "title": "Not Found",
            "status": 404,
            "detail": str(exc),
        },
    )


# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(predict_router)
app.include_router(calibration_router)
app.include_router(webhooks_router)


class RequestIdMiddleware(BaseHTTPMiddleware):
    """Reads or generates X-Request-ID per AR16; binds it to structlog context."""

    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        rid = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        structlog.contextvars.clear_contextvars()
        # Re-bind service + request_id so AR24 fields are present on every log line.
        structlog.contextvars.bind_contextvars(service=SERVICE_NAME, request_id=rid)
        try:
            response = await call_next(request)
        except Exception:
            response = JSONResponse(
                status_code=500,
                content={
                    "type": "https://brawliq.com/errors/http-500",
                    "title": "Internal Server Error",
                    "status": 500,
                    "detail": "An unexpected error occurred.",
                },
            )
        response.headers["X-Request-ID"] = rid
        return response


app.add_middleware(RequestIdMiddleware)


@app.get("/health", response_model=HealthResponse, tags=["ops"])
async def health() -> HealthResponse:
    """Service health check. Returns 200 OK when the service is running."""
    return HealthResponse(status="ok")
