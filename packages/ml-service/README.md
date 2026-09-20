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
