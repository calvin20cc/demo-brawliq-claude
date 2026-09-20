"""FastAPI application entrypoint for the BrawlIQ ML service.

Start locally:
    uv run uvicorn ml_service.api:app --reload
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import sentry_sdk
import structlog
from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from .config import get_settings
from .observability import SERVICE_NAME, init_observability
from .schemas import HealthResponse


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Initialize observability on startup."""
    init_observability(get_settings())
    yield
    sentry_sdk.flush(timeout=2)


app = FastAPI(
    title="BrawlIQ ML Service",
    description="Fight outcome prediction service for the BrawlIQ platform.",
    version="0.1.0",
    lifespan=lifespan,
)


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
            response = Response(status_code=500)
        response.headers["X-Request-ID"] = rid
        return response


app.add_middleware(RequestIdMiddleware)


@app.get("/health", response_model=HealthResponse, tags=["ops"])
async def health() -> HealthResponse:
    """Service health check. Returns 200 OK when the service is running."""
    return HealthResponse(status="ok")
