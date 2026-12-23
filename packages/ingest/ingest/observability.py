"""Structured logging (AR24) and Sentry wiring for the ingest worker.

Logs are emitted as one JSON object per line with the required fields
``timestamp`` (ISO 8601), ``level``, ``message``, ``service``, and ``request_id``
plus any contextual key/values. A fresh ``request_id`` is bound per ingest run so
every line of a run is correlatable.
"""

from __future__ import annotations

import logging
import uuid
from typing import cast

import sentry_sdk
import structlog

from .config import Settings

SERVICE_NAME = "ingest"

# A bound structlog logger. structlog's own types are dynamic; alias for clarity.
Logger = structlog.stdlib.BoundLogger


def init_observability(settings: Settings, request_id: str | None = None) -> str:
    """Configure JSON logging + Sentry for one ingest run.

    Args:
        settings: loaded worker settings.
        request_id: optional correlation id; a uuid4 is generated when omitted.

    Returns:
        The request_id bound to the logging context for this run.
    """
    run_request_id = request_id or str(uuid.uuid4())

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True, key="timestamp"),
            structlog.processors.EventRenamer("message"),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=False,
    )
    structlog.contextvars.clear_contextvars()
    structlog.contextvars.bind_contextvars(
        service=SERVICE_NAME, request_id=run_request_id
    )

    if settings.sentry_dsn:
        sentry_sdk.init(dsn=settings.sentry_dsn, environment=settings.brawliq_env)
        sentry_sdk.set_tag("service", SERVICE_NAME)
        sentry_sdk.set_tag("request_id", run_request_id)

    return run_request_id


def get_logger() -> Logger:
    """Return a logger bound to the current run context."""
    return cast(Logger, structlog.get_logger())
