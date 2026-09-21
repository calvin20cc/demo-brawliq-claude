# Story 4.4: Implement /v1/predict and /v1/calibration Endpoints

Status: ready-for-dev

## Story

As a **web developer**,
I want **stable HTTP endpoints to fetch predictions and calibration data**,
So that **the web layer can render prediction UI without depending on model internals**.

## Acceptance Criteria

[Source: epics.md#Story-4.4]

1. **Given** the FastAPI service and trained model exist (Stories 4.1, 4.3),
   **When** a caller sends `GET /v1/predict?fight_id=<uuid>` with a valid API key in
   the `Authorization: Bearer <key>` header,
   **Then** the response is `200 OK` with a JSON body containing `fightId`,
   `probFighterA`, `confidenceBand` (`{low, high}`), `confident`, `oneLine` (the
   "why" derived from the top SHAP contribution), `modelVersion`, `generatedAt`, and
   `calibrationBucket`.

2. **And** `POST /v1/predict` with body `{ "fightId": "<uuid>" }` re-generates and
   stores the prediction (calling `predict()` from Story 4.3.d), then UPSERTs a row
   to the `predictions` table, and returns `201 Created` with the same shape.

3. **And** `GET /v1/calibration?weight_class=<str>&gender=<str>` returns `200 OK`
   with a list of calibration buckets — one row per probability bin — drawn from the
   `model_calibration` table for the current active model version.

4. **And** errors follow RFC 7807 format: `{ "type", "title", "status", "detail" }`;
   specifically:
   - `404` when `GET /v1/predict` finds no stored prediction for that fight
   - `422` when `POST /v1/predict` raises `InsufficientHistoryError` (fighter has <3
     prior fights)
   - `400` when the `fight_id` UUID is malformed
   - `401` when no valid API key is supplied

5. **And** all responses include the `X-Request-ID` header (already provided by
   `RequestIdMiddleware`).

6. **And** JSON field names over the wire are **camelCase** (AR15); DB columns remain
   snake_case; translation happens via Pydantic's `alias_generator=to_camel`.

7. **And** the `predictions` table has two new columns — `confident boolean NOT NULL
   DEFAULT true` and `one_line text` — added via a new Drizzle migration, and the
   Drizzle schema (`app/lib/db/schema.ts`) is updated to match.

8. **And** unit + integration tests cover:
   - `GET /v1/predict` happy path (reads from DB; no ML call)
   - `GET /v1/predict` 404 when fight not found
   - `POST /v1/predict` 201 stores + returns prediction
   - `POST /v1/predict` 422 on `InsufficientHistoryError`
   - `GET /v1/calibration` 200 with bucket list
   - 401 rejection when API key is missing or wrong

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `supabase/migrations/0010_predictions_add_confident_one_line.sql` — NEW: ALTER TABLE
- `app/lib/db/schema.ts` — UPDATE: add `confident`, `oneLine` columns to `predictions`
- `packages/ml-service/ml_service/routers/__init__.py` — NEW (empty)
- `packages/ml-service/ml_service/routers/predict.py` — NEW: GET + POST /v1/predict
- `packages/ml-service/ml_service/routers/calibration.py` — NEW: GET /v1/calibration
- `packages/ml-service/ml_service/schemas/__init__.py` — UPDATE: add response + error models
- `packages/ml-service/ml_service/api.py` — UPDATE: register routers + RFC 7807 exception handlers
- `packages/ml-service/ml_service/config.py` — UPDATE: add `ml_service_api_key`
- `packages/ml-service/tests/test_endpoints.py` — NEW: endpoint tests

**Out of scope for 4.4:**
- Rate limiting (`slowapi`) — Story 4.5+
- Webhook listener — Story 4.5
- Frontend components — Story 4.6+
- `InsufficientHistoryError` is **raised** by story 4.3.d's `predict()`; this story only **catches and converts** it to RFC 7807
- No new ML inference logic; use the already-loaded `app.state.model` and `app.state.model_metadata`

## Tasks / Subtasks

- [ ] **Task 1: DB migration and schema** (AC: 7)
  - [ ] 1.1 Create `supabase/migrations/0010_predictions_add_confident_one_line.sql`:
    ```sql
    ALTER TABLE "predictions" ADD COLUMN "confident" boolean NOT NULL DEFAULT true;
    ALTER TABLE "predictions" ADD COLUMN "one_line" text;
    ```
  - [ ] 1.2 Update `supabase/migrations/meta/_journal.json` — add entry for `0010`.
  - [ ] 1.3 In `app/lib/db/schema.ts`, add to the `predictions` table definition:
    ```ts
    confident: boolean("confident").notNull().default(true),
    oneLine: text("one_line"),
    ```

- [ ] **Task 2: Config — API key setting** (AC: 4)
  - [ ] 2.1 Add to `class Settings` in `config.py`:
    ```python
    ml_service_api_key: str | None = None
    """Internal API key checked on /v1/* routes.
    If None (local dev), auth check is skipped."""
    ```

- [ ] **Task 3: Response schemas** (AC: 1, 3, 6)
  - [ ] 3.1 In `ml_service/schemas/__init__.py`, add:
    ```python
    from pydantic import ConfigDict
    from pydantic.alias_generators import to_camel

    class CamelModel(BaseModel):
        model_config = ConfigDict(
            alias_generator=to_camel,
            populate_by_name=True,
        )

    class ConfidenceBandOut(CamelModel):
        low: float
        high: float

    class PredictionResponse(CamelModel):
        fight_id: UUID
        prob_fighter_a: float
        confidence_band: ConfidenceBandOut
        confident: bool
        one_line: str | None
        model_version: str
        generated_at: datetime
        calibration_bucket: str

    class CalibrationBucket(CamelModel):
        bin_min: float
        bin_max: float
        predicted_mean: float
        realized_rate: float
        sample_size: int

    class CalibrationResponse(CamelModel):
        weight_class: str
        gender: str
        model_version: str
        buckets: list[CalibrationBucket]

    class ProblemDetail(BaseModel):
        """RFC 7807 error shape."""
        type: str
        title: str
        status: int
        detail: str
    ```
  - [ ] 3.2 Add all new names to `__all__` in schemas/__init__.py.

- [ ] **Task 4: Auth dependency** (AC: 4)
  - [ ] 4.1 Create `ml_service/routers/__init__.py` (empty).
  - [ ] 4.2 In `ml_service/routers/predict.py`, define the dependency:
    ```python
    from fastapi import Depends, HTTPException, Security
    from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

    _bearer = HTTPBearer(auto_error=False)

    def require_api_key(
        credentials: HTTPAuthorizationCredentials | None = Security(_bearer),
    ) -> None:
        settings = get_settings()
        if settings.ml_service_api_key is None:
            return  # local dev: no key required
        if credentials is None or credentials.credentials != settings.ml_service_api_key:
            raise HTTPException(status_code=401, detail="Invalid or missing API key")
    ```
  - [ ] 4.3 Apply `Depends(require_api_key)` to all `/v1/*` routes.

- [ ] **Task 5: `GET /v1/predict`** (AC: 1, 4, 5)
  - [ ] 5.1 In `ml_service/routers/predict.py`:
    ```python
    @router.get(
        "/v1/predict",
        response_model=PredictionResponse,
        response_model_by_alias=True,
        status_code=200,
        tags=["predictions"],
    )
    def get_prediction(
        fight_id: UUID,
        request: Request,
        _: None = Depends(require_api_key),
    ) -> PredictionResponse:
        db = get_db()
        result = (
            db.table("predictions")
            .select("*")
            .eq("fight_id", str(fight_id))
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            raise HTTPException(
                status_code=404,
                detail=f"No prediction found for fight {fight_id}",
            )
        row = rows[0]
        band_json = json.loads(row["confidence_band"])
        return PredictionResponse(
            fight_id=fight_id,
            prob_fighter_a=row["prob_fighter_a"],
            confidence_band=ConfidenceBandOut(
                low=band_json["low"], high=band_json["high"]
            ),
            confident=row["confident"],
            one_line=row.get("one_line"),
            model_version=row["model_version"],
            generated_at=datetime.fromisoformat(row["generated_at"]),
            calibration_bucket=row["calibration_bucket"],
        )
    ```

- [ ] **Task 6: `POST /v1/predict`** (AC: 2, 4)
  - [ ] 6.1 In `ml_service/routers/predict.py`, add request body model:
    ```python
    class PostPredictRequest(BaseModel):
        fight_id: UUID = Field(alias="fightId")
        model_config = ConfigDict(populate_by_name=True)
    ```
  - [ ] 6.2 Implement the endpoint:
    ```python
    @router.post(
        "/v1/predict",
        response_model=PredictionResponse,
        response_model_by_alias=True,
        status_code=201,
        tags=["predictions"],
    )
    def post_prediction(
        body: PostPredictRequest,
        request: Request,
        _: None = Depends(require_api_key),
    ) -> PredictionResponse:
        result = predict(
            body.fight_id,
            model=request.app.state.model,
            metadata=request.app.state.model_metadata,
        )
        # Derive one_line from top SHAP contribution
        one_line = _make_one_line(result.top_contributions)
        # Derive calibration_bucket string from fight metadata
        fight_row = _fetch_fight_row_for_bucket(body.fight_id)
        weight_class = str(fight_row.get("weight_class") or "")
        gender = "women" if "Women's" in weight_class else "men"
        from ml_service.models.predictor import _compute_bin_min
        bin_min = _compute_bin_min(min(result.raw_probability, 0.9))
        calibration_bucket = f"{weight_class}:{gender}:{bin_min:.1f}"
        band = {"low": result.confidence_band.low, "high": result.confidence_band.high}
        db = get_db()
        db.table("predictions").upsert(
            {
                "fight_id": str(body.fight_id),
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
        return PredictionResponse(
            fight_id=body.fight_id,
            prob_fighter_a=result.calibrated_probability,
            confidence_band=ConfidenceBandOut(low=band["low"], high=band["high"]),
            confident=result.confident,
            one_line=one_line,
            model_version=result.model_version,
            generated_at=result.generated_at,
            calibration_bucket=calibration_bucket,
        )
    ```
  - [ ] 6.3 Implement helpers:
    ```python
    def _make_one_line(contributions: list[FeatureContribution]) -> str | None:
        if not contributions:
            return None
        top = contributions[0]
        direction = "Edge" if top.signed_contribution > 0 else "Deficit"
        readable = (
            top.feature_name
            .replace("fighter_a_minus_fighter_b_", "")
            .replace("_", " ")
        )
        return f"{direction} in {readable}"

    def _fetch_fight_row_for_bucket(fight_id: UUID) -> dict[str, Any]:
        """Minimal fight fetch — only needs weight_class for calibration_bucket."""
        db = get_db()
        result = (
            db.table("fights")
            .select("weight_class")
            .eq("id", str(fight_id))
            .maybe_single()
            .execute()
        )
        data = result.data if result else None  # type: ignore[union-attr]
        return cast(dict[str, Any], data or {})
    ```

- [ ] **Task 7: `GET /v1/calibration`** (AC: 3)
  - [ ] 7.1 Create `ml_service/routers/calibration.py`:
    ```python
    @router.get(
        "/v1/calibration",
        response_model=CalibrationResponse,
        response_model_by_alias=True,
        tags=["calibration"],
    )
    def get_calibration(
        weight_class: str,
        gender: str,
        request: Request,
        _: None = Depends(require_api_key),
    ) -> CalibrationResponse:
        model_version: str = request.app.state.model_metadata.get(
            "model_version", "unknown"
        )
        db = get_db()
        result = (
            db.table("model_calibration")
            .select(
                "bin_min, bin_max, predicted_mean, realized_rate, sample_size"
            )
            .eq("model_version", model_version)
            .eq("weight_class", weight_class)
            .eq("gender", gender)
            .order("bin_min")
            .execute()
        )
        rows = cast(list[dict[str, Any]], result.data or [])
        buckets = [
            CalibrationBucket(
                bin_min=r["bin_min"],
                bin_max=r["bin_max"],
                predicted_mean=r["predicted_mean"],
                realized_rate=r["realized_rate"],
                sample_size=r["sample_size"],
            )
            for r in rows
        ]
        return CalibrationResponse(
            weight_class=weight_class,
            gender=gender,
            model_version=model_version,
            buckets=buckets,
        )
    ```

- [ ] **Task 8: Register routers + RFC 7807 exception handlers in `api.py`** (AC: 4, 5)
  - [ ] 8.1 Import and include routers:
    ```python
    from ml_service.routers.predict import router as predict_router
    from ml_service.routers.calibration import router as calibration_router
    app.include_router(predict_router)
    app.include_router(calibration_router)
    ```
  - [ ] 8.2 Add exception handlers **before** `app.add_middleware(...)`:
    ```python
    from fastapi.responses import JSONResponse
    from ml_service.models import InsufficientHistoryError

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

    @app.exception_handler(ValueError)
    async def value_error_handler(
        request: Request, exc: ValueError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=404,
            content={
                "type": "https://brawliq.com/errors/not-found",
                "title": "Not Found",
                "status": 404,
                "detail": str(exc),
            },
        )
    ```
  - [ ] 8.3 Override the default 404 handler to emit RFC 7807 format:
    ```python
    from fastapi.exceptions import RequestValidationError
    from starlette.exceptions import HTTPException as StarletteHTTPException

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
    ```

- [ ] **Task 9: Tests** (AC: 8)
  - [ ] 9.1 Create `tests/test_endpoints.py`. The `client` fixture from `conftest.py`
    patches `_load_model` and sets env vars — use it directly.
  - [ ] 9.2 Test `GET /v1/predict`:
    - Mock `get_db()` to return a mock client with a prediction row
    - Assert 200 and camelCase fields (`fightId`, `probFighterA`, etc.)
    - Mock no rows → assert 404 with RFC 7807 body
  - [ ] 9.3 Test `POST /v1/predict`:
    - Patch `ml_service.routers.predict.predict` to return a mock PredictionResult
    - Patch `ml_service.routers.predict._fetch_fight_row_for_bucket` to return a row
    - Patch `get_db()` to capture the UPSERT
    - Assert 201 and response body
    - Patch predict to raise `InsufficientHistoryError` → assert 422 RFC 7807
  - [ ] 9.4 Test `GET /v1/calibration`:
    - Mock DB to return calibration rows
    - Assert 200 and `buckets` list shape
  - [ ] 9.5 Test auth:
    - Set `ml_service_api_key` to a test key via `monkeypatch.setenv`
    - Send requests without header → 401
    - Send with wrong key → 401
    - Send with correct key → 200 (still mock DB)
  - [ ] 9.6 Run `ruff check .`, `black --check .`, `mypy ml_service tests`, `pytest` — all must pass

## Dev Notes

### Existing Code State

**`packages/ml-service/ml_service/api.py`** (current):
- Imports: `io`, `json`, `uuid`, `joblib`, `sentry_sdk`, `structlog`, `fastapi`,
  `starlette.middleware`
- Has `_load_model(settings)`, `lifespan` (loads model into `app.state`),
  `RequestIdMiddleware`, `GET /health`
- `app.state.model` and `app.state.model_metadata` are set at startup
- **Add**: router imports (`include_router`), RFC 7807 exception handlers
- **Preserve**: `RequestIdMiddleware`, lifespan, health endpoint

**`packages/ml-service/ml_service/schemas/__init__.py`** (current):
```python
class HealthResponse(BaseModel):
    status: str
    service: str = "ml-service"
```
- **Add**: `PredictionResponse`, `ConfidenceBandOut`, `CalibrationResponse`,
  `CalibrationBucket`, `ProblemDetail`, `PostPredictRequest`, `CamelModel`
- **Add imports**: `UUID`, `datetime`, `ConfigDict`, `alias_generators.to_camel`,
  `Field`

**`packages/ml-service/ml_service/config.py`** (current):
- Already has: `active_model_path`, `confidence_threshold_low/high`, `variance_threshold`
- **Add**: `ml_service_api_key: str | None = None`

**`packages/ml-service/ml_service/models/__init__.py`** (current):
- Exports: `ConfidenceBand`, `FeatureContribution`, `InsufficientHistoryError`,
  `PredictionResult`, `predict`
- No changes needed in 4.4

**`tests/conftest.py`** (current):
- `_test_env` autouse fixture sets `BRAWLIQ_ENV`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`
- `client` fixture patches `_load_model` and returns `TestClient(app)`
- All new endpoint tests should use the existing `client` fixture

### Architecture Rules to Follow

- **camelCase wire** (AR15): Use `alias_generator=to_camel` and `populate_by_name=True`
  on all response models. FastAPI serializes with aliases by default when
  `response_model_by_alias=True` is set on the route. [Source: architecture.md#Format-Patterns]
- **RFC 7807** (AR14): `{ type, title, status, detail }` on all error responses.
  The `type` URI is a stable URL pattern — use `https://brawliq.com/errors/<slug>`.
  [Source: architecture.md#Format-Patterns]
- **x-request-id** (AR16): Already added by `RequestIdMiddleware` — no extra work needed.
- **Versioned URLs** (AR17): All ML endpoints under `/v1/`. Already followed.
- **Internal API key** auth: `Authorization: Bearer <key>` header.
  Key stored in `ML_SERVICE_API_KEY` env var. Skip check if `None` (local dev).
  [Source: architecture.md#API-Boundaries → Web ↔ ML service row]
- **No `*` CORS** — tight origin allowlist is a deploy-time concern; not wired in this story.

### `predictions` Table Schema (after migration)

```
predictions:
  id                uuid PK
  created_at        timestamptz
  updated_at        timestamptz
  fight_id          uuid FK→fights.id
  prob_fighter_a    float8          ← calibrated_probability (not raw)
  confidence_band   text            ← JSON: '{"low": 0.55, "high": 0.75}'
  confident         boolean         ← NEW (DEFAULT true)
  one_line          text            ← NEW nullable
  model_version     text
  generated_at      timestamptz
  calibration_bucket text           ← e.g. "Welterweight:men:0.6"
  UNIQUE(fight_id, model_version)
```

### `calibration_bucket` String Format

Store as `"{weight_class}:{gender}:{bin_min:.1f}"`. Example: `"Welterweight:men:0.6"`.
Bin_min is capped at 0.9 (same as `_compute_bin_min(min(prob, 0.9))`).

### `one_line` Generation Rule

```python
def _make_one_line(contributions: list[FeatureContribution]) -> str | None:
    if not contributions:
        return None
    top = contributions[0]
    direction = "Edge" if top.signed_contribution > 0 else "Deficit"
    readable = (
        top.feature_name
        .replace("fighter_a_minus_fighter_b_", "")
        .replace("_", " ")
    )
    return f"{direction} in {readable}"
```

### `POST /v1/predict` DB UPSERT Pattern

Use supabase-py `.upsert(..., on_conflict="fight_id,model_version")` to prevent
duplicate rows when the same fight is re-predicted with the same model version.
This replaces the row rather than inserting a duplicate.

### Router File Layout

```
packages/ml-service/ml_service/
  routers/
    __init__.py          ← empty
    predict.py           ← GET + POST /v1/predict, require_api_key dependency
    calibration.py       ← GET /v1/calibration
```

Each router file creates its own `APIRouter()` instance and imports are
registered in `api.py` via `app.include_router(...)`.

### Exception Handler Registration Order

FastAPI exception handlers must be registered **before** middleware to ensure
they fire correctly. Add them immediately after `app = FastAPI(...)`.
The `RequestIdMiddleware` line (`app.add_middleware(...)`) comes after.

### mypy Notes

- `result.data` from supabase returns `list[JSON] | JSON | None`; use `cast(list[dict[str, Any]], result.data or [])` pattern (same as predictor.py)
- `result.data` from `.maybe_single()` returns `SingleAPIResponse | None`; use
  `# type: ignore[union-attr]` on `.data` access (same pattern as predictor.py)
- `from __future__ import annotations` in all new files

### Tests — Key Patterns

The `client` fixture in `conftest.py` already:
1. Sets `BRAWLIQ_ENV`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` via monkeypatch
2. Patches `_load_model` to return a `(MagicMock(), {"model_version": "test-v0", "feature_list": []})`
3. Returns a `TestClient(app)` with `app.state.model` and `app.state.model_metadata` set

For endpoint tests, additionally mock `get_db()`:
```python
with patch("ml_service.routers.predict.get_db") as mock_get_db:
    mock_db = MagicMock()
    mock_get_db.return_value = mock_db
    # Configure mock_db chain...
    response = client.get("/v1/predict?fight_id=...")
```

For auth tests, use `monkeypatch.setenv("ML_SERVICE_API_KEY", "test-key")` inside the
test (the `_clear_settings_cache` autouse fixture will clear the lru_cache between tests).

### `from __future__ import annotations` is Required

All new `.py` files must start with `from __future__ import annotations` (mypy strict
mode, matches all existing files in this package).

### Project Structure Notes

- Router package follows `ml_service/routers/` convention as implied by the architecture
  directory structure (`packages/ml-service/ml_service/...`). Not yet in the tree; created here.
- Migration file numbering: `0010_*` (0009 was the calibration table added in 4.3.c).
- Drizzle schema lives in `app/lib/db/schema.ts` (Next.js app, not the ml-service).
  This is a cross-package change — the Drizzle schema must be updated so the Next.js
  web layer can query the new columns.

### References

- [Source: epics.md#Story-4.4] Story AC
- [Source: architecture.md#Format-Patterns] camelCase, RFC 7807
- [Source: architecture.md#API-Boundaries] API key auth pattern
- [Source: architecture.md#Authentication-Security] CORS, rate limiting
- [Source: supabase/migrations/0007_last_grandmaster.sql] `predictions` table schema
- [Source: packages/ml-service/ml_service/api.py] Existing app structure to extend
- [Source: packages/ml-service/ml_service/models/predictor.py] `predict()`, `PredictionResult`, `FeatureContribution`, `InsufficientHistoryError`
- [Source: packages/ml-service/tests/conftest.py] Test fixture patterns

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.6 (claude-sonnet-4-6)

### Debug Log References

### Completion Notes List

### File List
