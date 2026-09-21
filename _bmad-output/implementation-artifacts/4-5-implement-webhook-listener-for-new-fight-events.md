# Story 4.5: Implement Webhook Listener for New-Fight Events

Status: review

## Story

As a **system**,
I want **the ML service to generate predictions automatically when new fights land in the database**,
So that **users see predictions on freshly ingested fight pages without manual intervention**.

## Acceptance Criteria

[Source: epics.md#Story-4.5]

1. **Given** the ingest worker writes new fights and the ML service exists,
   **When** Supabase fires a webhook on `fights INSERT` for an upcoming fight,
   **Then** the ML service's `POST /webhooks/fights` endpoint receives the event,
   validates a shared HMAC (`Authorization: Bearer <ts>.<hex-sig>`,
   `HMAC-SHA256(WEBHOOK_SECRET, "<ts>.<raw_body>")`, 60-second window), and
   schedules prediction generation as an asyncio background task.

2. **And** the background task calls `predict(fight_id)`, UPSERTs to `predictions`
   (idempotent via `UNIQUE(fight_id, model_version)`), and POSTs to
   `POST /api/revalidate` with tags `["fights", "events"]` signed with
   `REVALIDATE_SECRET` — same HMAC scheme used by the ingest worker.

3. **And** `POST /webhooks/fights` returns `202 Accepted` immediately (the
   background task runs asynchronously). If HMAC validation fails, it returns
   `401` with an RFC 7807 body.

4. **And** when `WEBHOOK_SECRET` is `None` (local dev), the HMAC check is
   **skipped** so the endpoint is exercisable without credentials.

5. **And** a **poll fallback** asyncio task starts at service startup and runs
   every 5 minutes: it queries `fights` with `status = 'scheduled'` whose
   `created_at > last_processed_at` (cursor in memory, initialised to service-
   start time), attempts `predict()` + upsert for each, and calls revalidate.
   The cursor advances only after each fight is successfully processed.

6. **And** `InsufficientHistoryError` raised during prediction is caught silently
   (logged at `warning` level, not an error) — some scheduled fights genuinely
   lack fighter history; this is expected and must not stop the poll loop.

7. **And** all revalidation calls use a per-request `Idempotency-Key` header
   (`fight_id:model_version`) to prevent duplicate cache invalidations.

8. **And** unit + integration tests cover:
   - `POST /webhooks/fights` 202 when HMAC is valid (fires background task mock)
   - `POST /webhooks/fights` 401 when HMAC is missing or wrong
   - `POST /webhooks/fights` 202 in local dev (no secret set)
   - `revalidate_predictions()` service call: signs request, POSTs to correct URL
   - `revalidate_predictions()` skips silently when `web_base_url` or
     `revalidate_secret` is unset
   - Poll task processes a batch of fights, advances cursor, skips
     `InsufficientHistoryError`

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `packages/ml-service/pyproject.toml` — add `httpx>=0.28` to `[project.dependencies]`
- `packages/ml-service/ml_service/config.py` — add `webhook_secret`, `revalidate_secret`, `web_base_url`
- `packages/ml-service/ml_service/services/__init__.py` — NEW (empty)
- `packages/ml-service/ml_service/services/revalidator.py` — NEW: sign + POST `/api/revalidate`
- `packages/ml-service/ml_service/routers/webhooks.py` — NEW: `POST /webhooks/fights`
- `packages/ml-service/ml_service/poll.py` — NEW: poll-loop coroutine
- `packages/ml-service/ml_service/api.py` — register webhook router; start poll task in lifespan
- `packages/ml-service/tests/test_webhook.py` — NEW: tests for AC 8

**Out of scope for 4.5:**
- Rate limiting on `/webhooks/fights`
- Persistent cursor storage (in-memory cursor is acceptable; resets on restart)
- A real task queue (Redis, Celery) — asyncio background tasks are sufficient
- Frontend components — Story 4.6+
- Supabase webhook configuration in the dashboard (ops task, not code)

## Tasks / Subtasks

- [x] **Task 1: Add httpx to production deps and add config settings** (AC: 1, 2, 4, 5)
  - [x] 1.1 In `pyproject.toml`, add `"httpx>=0.28"` to `[project.dependencies]`.
  - [x] 1.2 In `config.py`, add to `class Settings`:
    ```python
    webhook_secret: str | None = None
    """HMAC secret for validating incoming Supabase /webhooks/fights requests.
    If None (local dev), HMAC check is skipped."""

    revalidate_secret: str | None = None
    """HMAC secret for signing outgoing /api/revalidate calls.
    If None, revalidation is skipped."""

    web_base_url: str | None = None
    """Base URL of the Next.js app (e.g. 'https://brawliq.com').
    If None, revalidation is skipped."""
    ```

- [x] **Task 2: Build the revalidator service** (AC: 2, 7)
  - [x] 2.1 Create `ml_service/services/__init__.py` (empty).
  - [x] 2.2 Create `ml_service/services/revalidator.py`:
    ```python
    """Sign and POST cache-invalidation requests to /api/revalidate (AR13).

    Mirrors packages/ingest/ingest/revalidate.py — same HMAC scheme so the
    Next.js route handler's single verifyHmac() covers both callers.
    """

    from __future__ import annotations

    import hashlib
    import hmac
    import json
    import time

    import httpx
    import structlog

    from ml_service.config import get_settings

    log = structlog.get_logger(__name__)


    def revalidate_predictions(
        fight_id: str,
        model_version: str,
    ) -> None:
        """POST tags=['fights','events'] to /api/revalidate.

        Skips silently when web_base_url or revalidate_secret is unset.
        Never raises — a revalidation failure must not abort prediction storage.
        """
        settings = get_settings()
        if not settings.web_base_url or not settings.revalidate_secret:
            log.debug("revalidate_skipped", reason="web_base_url or revalidate_secret not set")
            return

        body = json.dumps(
            {"paths": [], "tags": ["fights", "events"]},
            separators=(",", ":"),
        )
        ts = int(time.time())
        sig = hmac.new(
            settings.revalidate_secret.encode(),
            f"{ts}.{body}".encode(),
            hashlib.sha256,
        ).hexdigest()

        url = settings.web_base_url.rstrip("/") + "/api/revalidate"
        idempotency_key = f"{fight_id}:{model_version}"
        headers = {
            "Authorization": f"Bearer {ts}.{sig}",
            "Content-Type": "application/json",
            "Idempotency-Key": idempotency_key,
        }

        try:
            response = httpx.post(url, content=body, headers=headers, timeout=10.0)
            if response.is_success:
                log.info("revalidate_ok", fight_id=fight_id, status=response.status_code)
            else:
                log.warning(
                    "revalidate_non2xx",
                    fight_id=fight_id,
                    status=response.status_code,
                    body=response.text[:200],
                )
        except Exception as exc:
            log.warning("revalidate_error", fight_id=fight_id, error=repr(exc))
    ```

- [x] **Task 3: Build the webhook router** (AC: 1, 3, 4)
  - [x] 3.1 Create `ml_service/routers/webhooks.py`:
    ```python
    """POST /webhooks/fights — Supabase fights INSERT webhook listener."""

    from __future__ import annotations

    import hashlib
    import hmac
    import math
    import secrets
    import time
    from typing import Any
    from uuid import UUID

    import structlog
    from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
    from fastapi.responses import JSONResponse
    from pydantic import BaseModel

    from ml_service.config import get_settings

    log = structlog.get_logger(__name__)
    router = APIRouter()


    class FightsWebhookPayload(BaseModel):
        """Supabase database webhook payload shape for INSERT events."""
        type: str
        table: str
        record: dict[str, Any]
        schema: str = "public"
        old_record: dict[str, Any] | None = None


    def _verify_hmac(raw_body: str, auth_header: str | None, secret: str) -> bool:
        if not auth_header:
            return False
        match_result = auth_header.split()
        if len(match_result) != 2 or match_result[0].lower() != "bearer":
            return False
        token = match_result[1]
        parts = token.split(".", 1)
        if len(parts) != 2:
            return False
        ts_str, sig = parts
        try:
            ts = int(ts_str)
        except ValueError:
            return False
        if abs(time.time() - ts) > 60:
            return False
        expected = hmac.new(
            secret.encode(),
            f"{ts_str}.{raw_body}".encode(),
            hashlib.sha256,
        ).hexdigest()
        try:
            return secrets.compare_digest(sig, expected)
        except Exception:
            return False


    @router.post(
        "/webhooks/fights",
        status_code=202,
        tags=["webhooks"],
    )
    async def fights_webhook(
        request: Request,
        background_tasks: BackgroundTasks,
    ) -> JSONResponse:
        raw_body = (await request.body()).decode()
        settings = get_settings()

        if settings.webhook_secret is not None:
            auth = request.headers.get("Authorization")
            if not _verify_hmac(raw_body, auth, settings.webhook_secret):
                return JSONResponse(
                    status_code=401,
                    content={
                        "type": "https://brawliq.com/errors/http-401",
                        "title": "Unauthorized",
                        "status": 401,
                        "detail": "Invalid or expired webhook signature.",
                    },
                )

        try:
            payload = FightsWebhookPayload.model_validate_json(raw_body)
        except Exception as exc:
            return JSONResponse(
                status_code=400,
                content={
                    "type": "https://brawliq.com/errors/validation",
                    "title": "Bad Request",
                    "status": 400,
                    "detail": f"Invalid webhook payload: {exc}",
                },
            )

        if payload.type != "INSERT" or payload.table != "fights":
            return JSONResponse(status_code=202, content={"queued": False, "reason": "not_an_insert"})

        fight_id_str = payload.record.get("id")
        if not fight_id_str:
            return JSONResponse(status_code=202, content={"queued": False, "reason": "no_fight_id"})

        try:
            fight_id = UUID(str(fight_id_str))
        except ValueError:
            return JSONResponse(status_code=202, content={"queued": False, "reason": "invalid_uuid"})

        background_tasks.add_task(
            _generate_and_store_prediction,
            fight_id=fight_id,
            model=request.app.state.model,
            metadata=request.app.state.model_metadata,
        )

        log.info("webhook_fight_queued", fight_id=str(fight_id))
        return JSONResponse(status_code=202, content={"queued": True, "fightId": str(fight_id)})
    ```
  - [x] 3.2 Add the shared `_generate_and_store_prediction` helper to `webhooks.py`
    (used by both webhook handler and poll loop via import from `poll.py`):
    ```python
    # In ml_service/routers/webhooks.py  — also imported by poll.py

    import json
    from ml_service.db import get_db
    from ml_service.models import InsufficientHistoryError, compute_bin_min, predict
    from ml_service.schemas import ConfidenceBandOut
    from ml_service.services.revalidator import revalidate_predictions


    def _generate_and_store_prediction(
        fight_id: UUID,
        model: Any,
        metadata: dict[str, Any],
    ) -> None:
        """Predict, upsert, and revalidate. Safe to call multiple times (idempotent)."""
        log_ctx = log.bind(fight_id=str(fight_id))
        try:
            result = predict(fight_id, model=model, metadata=metadata)
        except InsufficientHistoryError as exc:
            log_ctx.warning("prediction_skipped_insufficient_history", reason=str(exc))
            return
        except Exception as exc:
            log_ctx.error("prediction_failed", error=repr(exc))
            return

        # Derive calibration_bucket
        db = get_db()
        fight_row_result = (
            db.table("fights")
            .select("weight_class")
            .eq("id", str(fight_id))
            .maybe_single()
            .execute()
        )
        fight_data = fight_row_result.data if fight_row_result else None  # type: ignore[union-attr]
        weight_class = str((fight_data or {}).get("weight_class") or "")
        gender = "women" if "Women's" in weight_class else "men"
        bin_min = compute_bin_min(min(result.raw_probability, 0.9))
        calibration_bucket = f"{weight_class}:{gender}:{bin_min:.1f}"

        band = {"low": result.confidence_band.low, "high": result.confidence_band.high}

        # Derive one_line from top SHAP contribution
        one_line: str | None = None
        if result.top_contributions:
            top = result.top_contributions[0]
            direction = "Edge" if top.signed_contribution > 0 else "Deficit"
            readable = (
                top.feature_name
                .replace("fighter_a_minus_fighter_b_", "")
                .replace("_", " ")
            )
            one_line = f"{direction} in {readable}"

        db.table("predictions").upsert(
            {
                "fight_id": str(fight_id),
                "prob_fighter_a": result.calibrated_probability,
                "confidence_band": json.dumps(band),
                "confident": result.confident,
                "one_line": one_line,
                "model_version": result.model_version,
                "generated_at": result.generated_at.isoformat(),
                "calibration_bucket": calibration_bucket,
            },
            on_conflict="fight_id,model_version",
        ).execute()

        log_ctx.info("prediction_stored", model_version=result.model_version)
        revalidate_predictions(str(fight_id), result.model_version)
    ```

- [x] **Task 4: Build the poll-loop coroutine** (AC: 5, 6)
  - [x] 4.1 Create `ml_service/poll.py`:
    ```python
    """Background poll loop: generate predictions for unpredicted scheduled fights.

    Runs every 5 minutes. Uses an in-memory cursor (last_processed_at) that
    resets on restart — acceptable because upsert is idempotent and a brief
    re-prediction on restart is harmless.
    """

    from __future__ import annotations

    import asyncio
    from datetime import UTC, datetime
    from typing import Any
    from uuid import UUID

    import structlog

    from ml_service.db import get_db
    from ml_service.models import InsufficientHistoryError
    from ml_service.routers.webhooks import _generate_and_store_prediction

    log = structlog.get_logger(__name__)

    POLL_INTERVAL_SECONDS = 300  # 5 minutes
    POLL_BATCH_SIZE = 50


    async def run_prediction_poll(
        model: Any,
        metadata: dict[str, Any],
    ) -> None:
        """Coroutine that polls for unpredicted fights on a fixed interval."""
        last_processed_at: datetime = datetime.now(UTC)
        log.info("poll_started", interval_seconds=POLL_INTERVAL_SECONDS)

        while True:
            await asyncio.sleep(POLL_INTERVAL_SECONDS)
            last_processed_at = await _poll_batch(model, metadata, last_processed_at)


    async def _poll_batch(
        model: Any,
        metadata: dict[str, Any],
        last_processed_at: datetime,
    ) -> datetime:
        """Run one poll cycle. Returns the updated cursor timestamp."""
        try:
            db = get_db()
            result = (
                db.table("fights")
                .select("id, created_at")
                .eq("status", "scheduled")
                .gt("created_at", last_processed_at.isoformat())
                .order("created_at", desc=False)
                .limit(POLL_BATCH_SIZE)
                .execute()
            )
            rows: list[dict[str, Any]] = result.data or []
        except Exception as exc:
            log.warning("poll_db_error", error=repr(exc))
            return last_processed_at

        if not rows:
            log.debug("poll_no_new_fights")
            return last_processed_at

        new_cursor = last_processed_at
        for row in rows:
            fight_id_str = str(row.get("id", ""))
            try:
                fight_id = UUID(fight_id_str)
            except ValueError:
                log.warning("poll_invalid_uuid", id=fight_id_str)
                continue

            await asyncio.to_thread(
                _generate_and_store_prediction,
                fight_id=fight_id,
                model=model,
                metadata=metadata,
            )

            # Advance cursor to this fight's created_at
            created_at_str = str(row.get("created_at", ""))
            try:
                new_cursor = datetime.fromisoformat(created_at_str)
            except ValueError:
                pass

        log.info("poll_batch_complete", count=len(rows))
        return new_cursor
    ```

- [x] **Task 5: Wire webhook router and poll task into api.py** (AC: 1, 5)
  - [x] 5.1 Add import at top of `api.py`:
    ```python
    from .poll import run_prediction_poll
    from .routers.webhooks import router as webhooks_router
    ```
  - [x] 5.2 Include the router after `app.include_router(calibration_router)`:
    ```python
    app.include_router(webhooks_router)
    ```
  - [x] 5.3 In the `lifespan` coroutine, start the poll task **after** model load
    and cancel it on shutdown:
    ```python
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        settings = get_settings()
        init_observability(settings)

        try:
            model, metadata = _load_model(settings)
        except Exception as exc:
            log.error("model_load_failed_fatal", error=repr(exc))
            raise SystemExit(1) from exc

        app.state.model = model
        app.state.model_metadata = metadata

        poll_task = asyncio.create_task(
            run_prediction_poll(model=model, metadata=metadata)
        )

        yield

        poll_task.cancel()
        try:
            await poll_task
        except asyncio.CancelledError:
            pass

        sentry_sdk.flush(timeout=2)
    ```

- [x] **Task 6: Tests** (AC: 8)
  - [x] 6.1 Create `tests/test_webhook.py` covering:
    - `POST /webhooks/fights` with valid HMAC → 202, background task queued
    - `POST /webhooks/fights` missing HMAC when secret is set → 401 RFC 7807
    - `POST /webhooks/fights` wrong HMAC → 401
    - `POST /webhooks/fights` no secret set (local dev) → 202 without credential check
    - `POST /webhooks/fights` non-INSERT event → 202, queued=False
    - `revalidate_predictions()` calls httpx.post with correct URL and signed header
    - `revalidate_predictions()` skips when web_base_url is None
    - `_poll_batch()` processes fights, calls `_generate_and_store_prediction` per fight
    - `_poll_batch()` advances cursor to last processed fight's created_at
  - [x] 6.2 Run `ruff check .`, `black --check .`, `pytest` — all must pass.

## Dev Notes

### Existing Code State

**`packages/ml-service/ml_service/api.py`** (current):
- Already imports: `asyncio` is NOT imported — add it
- `lifespan` uses `@asynccontextmanager` and `yield` pattern — extend it
- Routers registered via `app.include_router(...)` after exception handlers
- `app.state.model` and `app.state.model_metadata` set at startup — pass both
  directly to `run_prediction_poll` so the poll closure holds a stable reference

**`packages/ml-service/ml_service/routers/predict.py`** (current):
- `_generate_and_store_prediction` logic is duplicated in `predict.py`'s
  `post_prediction`. For 4.5, do **NOT** refactor `predict.py` — instead
  implement `_generate_and_store_prediction` in `webhooks.py` as the canonical
  shared helper and import it from `poll.py`. The two code paths differ slightly
  (endpoint vs background), and deduplicating `predict.py` is deferred.

### HMAC Scheme (incoming webhooks)

Identical format to the ingest → `/api/revalidate` HMAC:

```
Authorization: Bearer <unix_ts>.<hex_sig>
sig = HMAC-SHA256(WEBHOOK_SECRET, "<unix_ts>.<raw_body>")
```

60-second timestamp window. When `WEBHOOK_SECRET` is `None`, skip validation.

### HMAC Scheme (outgoing /api/revalidate)

Same as `packages/ingest/ingest/revalidate.py`:

```python
ts = int(time.time())
sig = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
Authorization: Bearer {ts}.{sig}
```

### Supabase Webhook Payload Shape

```json
{
  "type": "INSERT",
  "table": "fights",
  "schema": "public",
  "record": { "id": "<uuid>", "status": "scheduled", ... },
  "old_record": null
}
```

Only process payloads where `type == "INSERT"` and `table == "fights"`.

### Idempotency

The `UNIQUE(fight_id, model_version)` constraint on `predictions` + supabase-py
`.upsert(..., on_conflict="fight_id,model_version")` makes every call safe to
retry. No separate idempotency store needed.

### Poll Cursor

- Initialised to `datetime.now(UTC)` at startup — only fights created **after**
  the service starts are polled. Fights created before startup were already
  processed (or should have been) during the previous service run.
- Advances per-fight, not per-batch, so a crash mid-batch doesn't re-skip
  already-processed fights (cursor left at last successful fight's `created_at`).

### asyncio.to_thread for Blocking Calls

`_generate_and_store_prediction` calls supabase-py (synchronous) and httpx
(synchronous). Wrap with `asyncio.to_thread()` in the poll loop so the event
loop isn't blocked. In the webhook handler, use `BackgroundTasks.add_task()`
which FastAPI runs in a thread pool automatically.

### Test Patterns

For webhook tests with HMAC:
```python
import hashlib, hmac, json, time

def _sign(secret: str, body: str) -> str:
    ts = int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
    return f"Bearer {ts}.{sig}"
```

For `revalidate_predictions` tests — mock `httpx.post`:
```python
with patch("ml_service.services.revalidator.httpx.post") as mock_post:
    mock_post.return_value = MagicMock(is_success=True, status_code=200)
    revalidate_predictions("fight-uuid", "test-v0")
    mock_post.assert_called_once()
    call_kwargs = mock_post.call_args
    assert "/api/revalidate" in call_kwargs[0][0]
```

For poll tests — mock `get_db()` and `_generate_and_store_prediction`:
```python
with (
    patch("ml_service.poll.get_db") as mock_db,
    patch("ml_service.poll._generate_and_store_prediction") as mock_gen,
):
    mock_db.return_value.table.return_value...execute.return_value.data = [row]
    result = asyncio.run(_poll_batch(MagicMock(), {}, datetime.now(UTC)))
    mock_gen.assert_called_once()
```

### `from __future__ import annotations` is Required

All new `.py` files must start with `from __future__ import annotations`.

### References

- [Source: epics.md#Story-4.5] Story AC
- [Source: packages/ingest/ingest/revalidate.py] Existing HMAC signing pattern
- [Source: app/api/revalidate/route.ts] verifyHmac() implementation — the server-side mirror
- [Source: packages/ml-service/ml_service/api.py] Existing lifespan + router patterns
- [Source: packages/ml-service/ml_service/routers/predict.py] `post_prediction` logic to mirror in `_generate_and_store_prediction`
- [Source: packages/ml-service/ml_service/models/predictor.py] `predict()`, `compute_bin_min`

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.6 (claude-sonnet-4-6)

### Debug Log References

- Fixed two test_webhook.py failures: `now = datetime.now(UTC)` resolved to 2026-09-21 while fight_row `created_at` was 2026-09-20T10:00 — changed to fixed `datetime(2026, 9, 20, 9, 0, 0, tzinfo=UTC)` so cursor-advance assertion holds.
- Fixed `FightsWebhookPayload` Pydantic conflict: `schema` is reserved as a classmethod; used `schema_` with `populate_by_name=True`.
- Fixed ruff SIM105 in poll.py (try/except ValueError → contextlib.suppress).

### Completion Notes List

- All 6 tasks complete; 11 new tests cover all ACs; 117/117 suite passes.
- `_generate_and_store_prediction` lives in `webhooks.py` and is imported by `poll.py` — single authoritative implementation.
- Poll loop uses in-memory cursor (acceptable per spec); revalidation uses per-request Idempotency-Key.
- HMAC check skipped when `WEBHOOK_SECRET` is None (local dev AC).

### File List

- `packages/ml-service/pyproject.toml` (modified — httpx to prod deps)
- `packages/ml-service/ml_service/config.py` (modified — webhook_secret, revalidate_secret, web_base_url)
- `packages/ml-service/ml_service/services/__init__.py` (new)
- `packages/ml-service/ml_service/services/revalidator.py` (new)
- `packages/ml-service/ml_service/routers/webhooks.py` (new)
- `packages/ml-service/ml_service/poll.py` (new)
- `packages/ml-service/ml_service/api.py` (modified — webhook router + poll task in lifespan)
- `packages/ml-service/tests/test_webhook.py` (new)

### Change Log

- 2026-09-21: Story 4.5 implemented (Claude Sonnet 4.6)
