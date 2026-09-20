# Story 4.1: Scaffold Python FastAPI ML Service

Status: done

## Story

As a **developer**,
I want **a Python FastAPI service scaffolded at `packages/ml-service/`**,
so that **the prediction model can be served via a stable HTTP contract independent of the web deployment**.

## Acceptance Criteria

[Source: epics.md#Story-4.1]

1. **Given** the monorepo structure exists, **when** I scaffold `packages/ml-service/` with `pyproject.toml`, `Dockerfile`, FastAPI app, Pydantic v2 schemas, and Uvicorn entrypoint, **then** `uv run uvicorn ml_service.api:app --reload` starts the service on `localhost:8000`.
2. **And** `GET /health` returns `200 OK` with a JSON status payload (at minimum: `{"status": "ok", "service": "ml-service"}`).
3. **And** Sentry SDK is wired with the same `BRAWLIQ_ENV` env-tagging convention as `packages/ingest/`.
4. **And** structured JSON logs with `request_id` are emitted per AR24 (fields: `timestamp`, `level`, `message`, `service`, `request_id`).
5. **And** OpenAPI docs are auto-generated at `/docs` (Swagger UI) via FastAPI's default behaviour.

## Scope Guardrails (read before coding)

**In scope (files to create — all new):**
- `packages/ml-service/pyproject.toml`
- `packages/ml-service/Dockerfile`
- `packages/ml-service/README.md`
- `packages/ml-service/.gitignore`
- `packages/ml-service/ml_service/__init__.py`
- `packages/ml-service/ml_service/api.py` — FastAPI app, `/health` endpoint, `x-request-id` middleware, lifespan hook for observability init
- `packages/ml-service/ml_service/config.py` — `pydantic-settings` Settings class + `get_settings()` singleton
- `packages/ml-service/ml_service/observability.py` — structlog JSON config + Sentry init (mirrors `packages/ingest/ingest/observability.py` exactly)
- `packages/ml-service/ml_service/schemas/__init__.py` — `HealthResponse` Pydantic v2 model
- `packages/ml-service/tests/__init__.py`
- `packages/ml-service/tests/conftest.py` — `TestClient` and settings override fixtures
- `packages/ml-service/tests/test_health.py` — tests for `GET /health`
- `packages/ml-service/tests/test_config.py` — tests for Settings validation
- `.github/workflows/ci.yml` — UPDATE: add `ml-service` parallel job (ruff + black + mypy + pytest), mirroring the existing `ingest` job

**Out of scope for 4.1:**
- Any ML model loading, training, inference, or prediction endpoints — those are stories 4.3.a–d and 4.4
- `/v1/predict` or `/v1/calibration` endpoints
- Supabase reads or writes (DB wiring deferred to when the ML service actually reads data in 4.3.d)
- Webhook listener endpoint (story 4.5)
- Railway / Fly.io deployment configuration
- `supabase-py` dependency (add it in the first story that reads from the DB; avoids unused-import mypy errors in strict mode)

## Tasks / Subtasks

- [x] **Task 1: Read existing ingest package for convention patterns** (all ACs)
  - [x] 1.1 Read `packages/ingest/pyproject.toml` to understand dependency versions and tooling config (ruff, black, mypy, pytest settings).
  - [x] 1.2 Read `packages/ingest/ingest/observability.py` fully — this is the exact pattern to replicate for `ml_service/observability.py`.
  - [x] 1.3 Read `packages/ingest/ingest/config.py` fully — Settings class pattern to mirror.
  - [x] 1.4 Read `packages/ingest/Dockerfile` — Dockerfile pattern to follow.
  - [x] 1.5 Read `.github/workflows/ci.yml` — understand the `ingest` job block to replicate for `ml-service`.

- [x] **Task 2: Create project skeleton** (AC 1)
  - [x] 2.1 Create `packages/ml-service/pyproject.toml` with hatchling build system, Python 3.12, runtime deps (`fastapi>=0.115`, `uvicorn[standard]>=0.32`, `pydantic>=2.7`, `pydantic-settings>=2.3`, `sentry-sdk>=2.0`, `structlog>=24.1`), dev deps (`pytest>=8.2`, `pytest-httpx>=0.30`, `httpx>=0.28` [required by pytest for TestClient], `ruff>=0.5`, `black>=24.4`, `mypy>=1.10`), and tool config sections for ruff/black/mypy/pytest that match `packages/ingest/pyproject.toml` exactly.
  - [x] 2.2 Create `packages/ml-service/.gitignore` (same as ingest: `__pycache__/`, `.venv/`, `*.pyc`, `dist/`, `.mypy_cache/`, `.ruff_cache/`, `uv.lock` excluded from gitignore — lock file IS committed per ingest convention).
  - [x] 2.3 Create `packages/ml-service/README.md` (brief: "BrawlIQ ML prediction service — Python FastAPI. See docs at /docs when running.").
  - [x] 2.4 Create `packages/ml-service/ml_service/__init__.py` (same minimal content as `packages/ingest/ingest/__init__.py`: `__version__ = "0.1.0"`).
  - [x] 2.5 Create `packages/ml-service/ml_service/schemas/__init__.py` with `HealthResponse(BaseModel)` containing `status: str`, `service: str = "ml-service"`.
  - [x] 2.6 Run `uv sync --extra dev` inside `packages/ml-service/` to generate `uv.lock`. **Do not skip** — the lock file must be committed (same as ingest).

- [x] **Task 3: Implement config module** (AC 3, 4)
  - [x] 3.1 Create `packages/ml-service/ml_service/config.py` mirroring `packages/ingest/ingest/config.py`:
    - `Settings(BaseSettings)` with `model_config = SettingsConfigDict(case_sensitive=False, extra="ignore")`
    - Required fields (no defaults): `brawliq_env: str`
    - Optional fields with defaults: `sentry_dsn: str | None = None`, `ml_service_host: str = "0.0.0.0"`, `ml_service_port: int = 8000`
    - `get_settings()` with `@lru_cache` returning `Settings()`
    - Note: `supabase_url` and `supabase_secret_key` are **not** added in 4.1 — they're introduced in the first story that actually reads from Supabase, to avoid unused-field mypy noise.

- [x] **Task 4: Implement observability module** (AC 3, 4)
  - [x] 4.1 Create `packages/ml-service/ml_service/observability.py` — **copy the pattern from** `packages/ingest/ingest/observability.py` exactly, changing only `SERVICE_NAME = "ml-service"`. The function signature is `init_observability(settings: Settings, request_id: str | None = None) -> str`. Sentry is initialized only when `settings.sentry_dsn` is non-None.

- [x] **Task 5: Implement FastAPI app and /health endpoint** (AC 1, 2, 4, 5)
  - [x] 5.1 Create `packages/ml-service/ml_service/api.py`:
    - Import `asynccontextmanager`, `FastAPI`, `Request`, `Response`, `uuid`, `structlog`, and local `config`/`observability`/`schemas`.
    - Define a `lifespan` async context manager using `@asynccontextmanager` that calls `init_observability(get_settings())` on startup (this matches FastAPI's recommended lifespan pattern).
    - Create `app = FastAPI(title="BrawlIQ ML Service", version="0.1.0", lifespan=lifespan)`.
    - Add a middleware that reads `X-Request-ID` from the incoming request headers; if absent, generates `str(uuid.uuid4())`; binds it to structlog contextvars (`structlog.contextvars.bind_contextvars(request_id=rid)`); and adds it to the response headers as `X-Request-ID`. This satisfies AR16.
    - Define `GET /health` route returning `HealthResponse(status="ok")` with response_model=`HealthResponse`.
  - [x] 5.2 Verify `uv run uvicorn ml_service.api:app --reload` starts cleanly on port 8000.
  - [x] 5.3 Verify `GET http://localhost:8000/health` returns `{"status":"ok","service":"ml-service"}`.
  - [x] 5.4 Verify `GET http://localhost:8000/docs` loads Swagger UI.

- [x] **Task 6: Create Dockerfile** (AC 1)
  - [x] 6.1 Create `packages/ml-service/Dockerfile` mirroring `packages/ingest/Dockerfile`:
    ```dockerfile
    FROM python:3.12-slim
    COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
    WORKDIR /app
    COPY pyproject.toml README.md ./
    COPY ml_service ./ml_service
    RUN uv pip install --system --no-cache .
    EXPOSE 8000
    ENTRYPOINT ["uvicorn", "ml_service.api:app", "--host", "0.0.0.0", "--port", "8000"]
    ```
    (The `--reload` flag is for local dev only; the Dockerfile uses production entrypoint.)

- [x] **Task 7: Write tests** (AC 1, 2)
  - [x] 7.1 Create `packages/ml-service/tests/__init__.py` (empty).
  - [x] 7.2 Create `packages/ml-service/tests/conftest.py`:
    - Import `pytest`, `TestClient` from `starlette.testclient`, `ml_service.api.app`, and `ml_service.config.get_settings`.
    - Define a `client` fixture that creates `TestClient(app)`. The `BRAWLIQ_ENV` env var must be set for Settings validation — set it via `monkeypatch.setenv("BRAWLIQ_ENV", "test")` or a `.env` override in the fixture.
  - [x] 7.3 Create `packages/ml-service/tests/test_health.py`:
    - `test_health_returns_200` — `GET /health` → status code 200.
    - `test_health_response_body` — response JSON has `"status": "ok"` and `"service": "ml-service"`.
    - `test_health_response_has_request_id_header` — response includes `X-Request-ID` header with a non-empty string.
  - [x] 7.4 Create `packages/ml-service/tests/test_config.py`:
    - `test_settings_requires_brawliq_env` — instantiating `Settings()` without `BRAWLIQ_ENV` raises `ValidationError`.
    - `test_settings_sentry_dsn_defaults_to_none` — `Settings(brawliq_env="test").sentry_dsn is None`.
    - `test_settings_ml_service_port_default` — default port is 8000.

- [x] **Task 8: Extend CI with ml-service Python gate** (carry-forward quality gate)
  - [x] 8.1 In `.github/workflows/ci.yml`, add a new job `ml-service` (parallel to `ingest`) with `working-directory: packages/ml-service`, same steps as the `ingest` job: `astral-sh/setup-uv@v3`, `uv sync --extra dev`, `uv run ruff check . && uv run black --check .`, and the parallel `uv run mypy ml_service & uv run pytest` pattern.

- [x] **Task 9: Validate gates** (all ACs)
  - [x] 9.1 `cd packages/ml-service && uv run pytest` — all tests pass.
  - [x] 9.2 `uv run ruff check .` — 0 warnings, 0 errors.
  - [x] 9.3 `uv run black --check .` — 0 formatting issues.
  - [x] 9.4 `uv run mypy ml_service` — 0 errors (strict mode, per pyproject.toml).
  - [x] 9.5 `cd ../.. && npm test` — JS test suite still green (regression guard — no JS files touched, but always verify).

## Dev Notes

### This is a pure scaffold — no ML logic yet

Story 4.1 is intentionally minimal: a running FastAPI service with a health endpoint and observability wiring. **Do not add** any model loading, prediction logic, or DB reads. Those land in stories 4.3.a–d and 4.4. Every file created in this story is a foundation the subsequent stories build on top of.

### Mirror the ingest package structure exactly

`packages/ingest/` was established in stories 1.6–1.8 and is the canonical Python package pattern for this repo. The ML service must follow the same conventions:

| Convention | Ingest | ML Service |
|---|---|---|
| Package manager | `uv` | `uv` |
| Python version | 3.12 | 3.12 |
| Build backend | `hatchling` | `hatchling` |
| Lint | `ruff` (same config) | `ruff` (same config) |
| Format | `black` (same config) | `black` (same config) |
| Typecheck | `mypy --strict` | `mypy --strict` |
| Test runner | `pytest` | `pytest` |
| JSON logging | `structlog` | `structlog` |
| Error tracking | `sentry-sdk` | `sentry-sdk` |
| Config | `pydantic-settings` | `pydantic-settings` |
| Lock file | `uv.lock` committed | `uv.lock` committed |

### FastAPI lifespan pattern (not `@app.on_event`)

`@app.on_event("startup")` is deprecated in recent FastAPI. Use the `lifespan` parameter with `@asynccontextmanager`:

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_observability(get_settings())
    yield
    # shutdown logic here if needed

app = FastAPI(title="BrawlIQ ML Service", version="0.1.0", lifespan=lifespan)
```

### x-request-id middleware (AR16)

Every cross-service call must carry `X-Request-ID`. For FastAPI, implement this as a plain Starlette `@app.middleware("http")` (not a FastAPI dependency, to ensure it wraps all routes including `/health`):

```python
import uuid
import structlog
from starlette.middleware.base import BaseHTTPMiddleware

class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        rid = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=rid)
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        return response

app.add_middleware(RequestIdMiddleware)
```

`structlog.contextvars.clear_contextvars()` before binding ensures the previous request's context doesn't bleed into the new one.

### Observability module: copy, don't adapt

`packages/ingest/ingest/observability.py` is the exact template. The only change is `SERVICE_NAME = "ml-service"` (was `"ingest"`). The structlog processor chain and Sentry init pattern must be identical — this ensures consistent log format across both services and makes the admin dashboard (Epic 6) easier to query.

### mypy strict mode: zero-tolerance

The `packages/ingest/pyproject.toml` mypy config enables strict mode. Mirror it exactly. Common traps with FastAPI + mypy strict:
- `FastAPI` return type annotations: if a route returns a Pydantic model, annotate as `-> HealthResponse` (not `-> dict[str, str]`).
- The `BaseHTTPMiddleware` `dispatch` method signature must exactly match `async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response`.
- Import `RequestResponseEndpoint` from `starlette.types` if needed.

### TestClient and settings in tests

`starlette.testclient.TestClient` is synchronous; it's included with `httpx` as a dependency. The `BRAWLIQ_ENV` env var is required by `Settings` — set it in the `conftest.py` fixture or via a `.env.test` file the `SettingsConfigDict` is pointed at. The simplest approach: `monkeypatch.setenv("BRAWLIQ_ENV", "test")` at session scope. Since `get_settings()` uses `@lru_cache`, also call `get_settings.cache_clear()` after patching.

```python
# conftest.py
import pytest
from starlette.testclient import TestClient
from ml_service.api import app
from ml_service.config import get_settings

@pytest.fixture(autouse=True, scope="session")
def set_env(monkeypatch_session):
    monkeypatch_session.setenv("BRAWLIQ_ENV", "test")
    get_settings.cache_clear()

@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c
```

Alternative simpler approach: `pytest-httpx` provides `httpx_client` fixture; but for FastAPI testing, `TestClient(app)` is the standard approach used by FastAPI docs.

### Dependency versions to use

Match the ingest package versions exactly to avoid resolver conflicts if a future story makes both packages sibling imports:

```toml
dependencies = [
    "fastapi>=0.115",
    "uvicorn[standard]>=0.32",
    "pydantic>=2.7",
    "pydantic-settings>=2.3",
    "sentry-sdk>=2.0",
    "structlog>=24.1",
]
```

`httpx` is a transitive dep of FastAPI's test utilities but add it explicitly to dev extras since it's needed by `starlette.testclient`.

### Carry-forward: CI secret for ml-service Sentry DSN

The `SENTRY_DSN` env var for the ML service should be added to GitHub Actions secrets before the CI `ml-service` job runs in production. For now, the job passes with `SENTRY_DSN` unset (the `sentry_dsn: str | None = None` default handles it). Flag in the CI job comment.

### Project Structure Notes

- New package at `packages/ml-service/` — fully isolated from `packages/ingest/` and from the Next.js `app/` layer.
- Package name in pyproject.toml: `name = "ml-service"` (kebab, following Python convention for distribution name); Python module name is `ml_service` (snake_case, following importable convention). This matches how `ingest` package is named `"ingest"` and imported as `ingest`.
- The `packages/ml-service/` directory is not yet referenced by `package.json` workspaces (JS monorepo). Python packages are standalone — no JS-level wiring needed.
- Monorepo layout per AR30: `packages/ingest/` (existing) | `packages/ml-service/` (this story) | `app/` (Next.js).

### References

- [Source: epics.md#Story-4.1] — acceptance criteria and scope
- [Source: architecture/core-architectural-decisions.md] — AR4 (FastAPI separate process), AR16 (x-request-id), AR17 (versioned endpoints), AR24 (structured JSON logs), AR30 (monorepo layout)
- [Source: packages/ingest/pyproject.toml] — dependency versions, tool config to mirror
- [Source: packages/ingest/ingest/observability.py] — structlog + Sentry pattern to replicate
- [Source: packages/ingest/ingest/config.py] — Settings class pattern to mirror
- [Source: packages/ingest/Dockerfile] — Docker build pattern to mirror
- [Source: .github/workflows/ci.yml] — `ingest` CI job block to replicate for `ml-service`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6 (story creation)

### Debug Log References

- conftest.py initially used `session_mocker` (pytest-mock fixture, not installed) — fixed by removing the broken `set_env` fixture and moving env setup into the `client` fixture and individual test via `monkeypatch`.
- `from typing import AsyncIterator/Generator` → ruff UP035 violations; fixed to `from collections.abc import ...`.
- OneDrive filesystem prevents `UV_LINK_MODE` default (hardlink); added `UV_LINK_MODE=copy` workaround (documented in README, CI uses Linux so no issue there).
- starlette `httpx` → `httpx2` deprecation warning: `httpx2` cannot be installed locally (OneDrive hardlink error); suppressed via pytest `filterwarnings`; CI on Linux unaffected.

### Completion Notes List

- Scaffolded `packages/ml-service/` from scratch, mirroring `packages/ingest/` conventions exactly (uv, Python 3.12, hatchling, ruff+black+mypy strict, structlog, sentry-sdk, pydantic-settings).
- FastAPI app uses lifespan context manager (not deprecated `@app.on_event`); `RequestIdMiddleware` via `BaseHTTPMiddleware` satisfies AR16.
- `GET /health` → `{"status":"ok","service":"ml-service"}` with `X-Request-ID` response header verified.
- 9 pytest tests pass: 5 config validation tests + 4 health endpoint tests.
- Typecheck: mypy strict — 0 errors across 5 source files.
- Lint: ruff — 0 errors. Format: black — 0 issues.
- CI extended: `ml-service` job added to `.github/workflows/ci.yml` (parallel to `ingest`).
- JS regression: 510/510 tests still pass.

### File List

packages/ml-service/pyproject.toml
packages/ml-service/.gitignore
packages/ml-service/README.md
packages/ml-service/Dockerfile
packages/ml-service/ml_service/__init__.py
packages/ml-service/ml_service/api.py
packages/ml-service/ml_service/config.py
packages/ml-service/ml_service/observability.py
packages/ml-service/ml_service/schemas/__init__.py
packages/ml-service/tests/__init__.py
packages/ml-service/tests/conftest.py
packages/ml-service/tests/test_health.py
packages/ml-service/tests/test_config.py
.github/workflows/ci.yml

### Review Findings

- [x] [Review][Patch] `clear_contextvars()` in RequestIdMiddleware drops `service` from structlog context — AR24 violation [packages/ml-service/ml_service/api.py:36-37]
- [x] [Review][Patch] `pytest.raises((ValidationError, Exception))` catches `Exception`, masking test failures [packages/ml-service/tests/test_config.py:14]
- [x] [Review][Patch] X-Request-ID not set on error responses when `call_next` raises [packages/ml-service/ml_service/api.py:38-40]
- [x] [Review][Patch] `brawliq_env: str` has no constraint — should be `Literal["local", "preview", "production"]` [packages/ml-service/ml_service/config.py:14]
- [x] [Review][Patch] `sentry_sdk.set_tag("request_id", ...)` is a startup-level global — wrong for per-request scope [packages/ml-service/ml_service/observability.py:56]
- [x] [Review][Patch] Lifespan has no Sentry flush on shutdown — in-flight events dropped on SIGTERM [packages/ml-service/ml_service/api.py:19]
- [x] [Review][Patch] Dockerfile pins `uv:latest` — non-reproducible builds [packages/ml-service/Dockerfile:5]
- [x] [Review][Patch] Dockerfile runs as root — no `USER` instruction [packages/ml-service/Dockerfile]
- [x] [Review][Patch] No `HEALTHCHECK` instruction in Dockerfile [packages/ml-service/Dockerfile]
- [x] [Review][Defer] Black + Ruff both run in CI — redundant formatting checks [.github/workflows/ci.yml] — deferred, pre-existing project convention
- [x] [Review][Defer] OpenAPI docs unconditionally enabled — production hardening [packages/ml-service/ml_service/api.py] — deferred, pre-existing; AC5 explicitly requires /docs
- [x] [Review][Defer] `ml_service_host`/`ml_service_port` not wired into Dockerfile ENTRYPOINT [packages/ml-service/Dockerfile] — deferred, spec-required fields; runtime wiring deferred to ops story
- [x] [Review][Defer] Dependency audit only scans root `package.json` — Python deps unchecked [.github/workflows/ci.yml] — deferred, pre-existing dependency-audit behavior
