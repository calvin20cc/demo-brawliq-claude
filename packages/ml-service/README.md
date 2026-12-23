# BrawlIQ ML Service

Python FastAPI service that serves fight outcome predictions via a stable HTTP contract.

## Running locally

```bash
cd packages/ml-service
uv sync --extra dev
uv run uvicorn ml_service.api:app --reload
```

API docs available at http://localhost:8000/docs

## Quality gates

```bash
uv run pytest
uv run ruff check .
uv run black --check .
uv run mypy ml_service
```

## Failure alerting

Exceptions captured via `sentry_sdk.capture_exception` (API startup/request handling, training,
dataset building) are sent to **Sentry**, tagged `service: ml-service`. Routing those Sentry events
to the `#brawliq-alerts` Slack channel (and rate-limiting them) is Sentry-dashboard configuration,
not service code — see [`docs/alerting.md`](../../docs/alerting.md) for what's actually configured.
