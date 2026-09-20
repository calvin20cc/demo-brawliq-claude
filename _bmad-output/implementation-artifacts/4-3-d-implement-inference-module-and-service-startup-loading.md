# Story 4.3.d: Implement Inference Module and Service Startup Loading

Status: done

## Story

As a **web layer (and webhook listener)**,
I want **a callable `predict(fight_id)` function loaded into the running FastAPI service that returns calibrated probability, confidence band, and top feature contributions**,
So that **Story 4.4's `/v1/predict` endpoint and Story 4.5's webhook listener have a stable inference contract to call**.

## Acceptance Criteria

[Source: epics.md#Story-4.3.d]

1. **Given** a calibrated model artifact exists in Supabase Storage (Story 4.3.c),
   **When** the FastAPI service (Story 4.1) starts,
   **Then** the service loads the active model artifact from Storage on startup; artifact location is configured via `ACTIVE_MODEL_PATH` env var (defaults to latest artifact by metadata timestamp).

2. **And** model load failure on startup is **fatal** — the service exits with a clear error log rather than serving a missing-model state.

3. **And** `packages/ml-service/ml_service/models/predictor.py` exposes `predict(fight_id: UUID) -> PredictionResult`.

4. **And** the inference path executes:
   1. Fetch both fighters' point-in-time features from the canonical DB using the same `build_features` function as Story 4.3.a (no train/serve skew)
   2. Construct the differential feature vector (same column layout as training)
   3. Run the loaded model (`predict_proba`)
   4. Apply calibration adjustment (looked up via `model_calibration` for the fight's weight class and gender)
   5. Compute confidence band from model variance proxy
   6. Extract top-3 feature contributions (XGBoost native SHAP via `booster.predict(DMatrix, pred_contribs=True)`)

5. **And** the `PredictionResult` Pydantic model captures: `raw_probability`, `calibrated_probability`, `confidence_band` (min/max tuple), `top_contributions` (list of `FeatureContribution`), `confident: bool`, `model_version: str`, `generated_at: datetime`.

6. **And** `confident=False` is returned when `calibrated_probability ∈ [0.45, 0.55]` OR variance proxy exceeds `VARIANCE_THRESHOLD` (configurable, default `0.10`).

7. **And** unit tests cover:
   - Train/serve parity — features extracted at inference exactly match training features for the same fighter + date
   - Calibration lookup correctness on synthetic prediction
   - "No confident pick" threshold logic with boundary values
   - Graceful handling when a fighter has <3 prior fights (raises `InsufficientHistoryError`)

8. **And** an integration test runs the full prediction path with a tiny fitted model and mocked DB calls, asserting a sensible probability and populated contributions.

9. **And** the inference latency is documented as <200ms p95 (benchmarked via `pytest-benchmark` in an optional latency test).

10. **And** model artifacts are versioned by content hash; older artifacts are retained in Supabase Storage (the storage bucket policy handles retention — no code needed for 90-day policy in this story).

11. **And** `docs/runbook/model-retraining.md` documents the retraining cadence and rollback procedure.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `packages/ml-service/ml_service/models/predictor.py` — NEW: `PredictionResult` model + `predict()` + all helpers
- `packages/ml-service/ml_service/models/__init__.py` — UPDATE: export `predict`, `PredictionResult`
- `packages/ml-service/ml_service/api.py` — UPDATE: model loading in lifespan, store in `app.state`
- `packages/ml-service/ml_service/config.py` — UPDATE: add `active_model_path: str | None = None` and `confidence_threshold_low/high`, `variance_threshold`
- `packages/ml-service/pyproject.toml` — UPDATE: add `pytest-benchmark>=4.0` to dev deps
- `packages/ml-service/tests/test_predictor.py` — NEW: unit + integration + latency tests
- `docs/runbook/model-retraining.md` — NEW: runbook

**Out of scope for 4.3.d:**
- FastAPI HTTP endpoints `/v1/predict` or `/v1/calibration` (Story 4.4)
- Webhook listener (Story 4.5)
- Frontend components (Story 4.6+)
- Storing predictions in the `predictions` table (Story 4.4/4.5)
- The `shap` library — XGBoost ships native SHAP; do NOT add `shap` to pyproject.toml
- The `pytest-benchmark` latency test is optional (mark `@pytest.mark.benchmark(disable_gc=True)` and guard with `pytest.importorskip("pytest_benchmark")`)

## Tasks / Subtasks

- [ ] **Task 1: Read existing code** (prereq — before writing any code)
  - [ ] 1.1 Read `packages/ml-service/ml_service/api.py` — understand existing `lifespan`, `app.state` pattern, `RequestIdMiddleware`. You will extend `lifespan` to load the model.
  - [ ] 1.2 Read `packages/ml-service/ml_service/config.py` — understand `Settings`. You will add four new fields: `active_model_path`, `confidence_threshold_low`, `confidence_threshold_high`, `variance_threshold`.
  - [ ] 1.3 Read `packages/ml-service/ml_service/training/calibrate.py` — understand `CalibratedPredictor` dataclass. The stored artifact is either an `XGBClassifier` (no adjustment) or a `CalibratedPredictor` (adjustment applied). Both support `predict_proba(X)`.
  - [ ] 1.4 Read `packages/ml-service/ml_service/training/features.py` — understand `FEATURE_SCHEMA`, `build_features()`, `FighterHistory`, `FightRecord`, `RoundRecord`, `InsufficientHistoryError`, `MIN_PRIOR_BOUTS`. These are all reused at inference.
  - [ ] 1.5 Read `packages/ml-service/ml_service/training/build_dataset.py` lines 134–220 — understand the DB query pattern (`events!inner(event_date)` join, `_assemble_histories`, `_build_round`). The inference module replicates this for two fighters only.
  - [ ] 1.6 Read `packages/ml-service/ml_service/db.py` — confirm `get_db()` pattern.

- [ ] **Task 2: Extend `Settings` in `config.py`**
  - [ ] 2.1 Add these optional fields to `class Settings`:
    ```python
    active_model_path: str | None = None
    """Storage path override: e.g. 'predictor-train_20240601_120000.joblib'.
    If None, the startup loader picks the latest artifact by metadata timestamp."""

    confidence_threshold_low: float = 0.45
    confidence_threshold_high: float = 0.55
    variance_threshold: float = 0.10
    """Absolute gap between raw_probability and calibrated_probability above which
    confident=False is triggered, regardless of the probability band."""
    ```

- [ ] **Task 3: Create `ml_service/models/predictor.py`**

  - [ ] 3.1 Define Pydantic v2 response types at the top of the file:
    ```python
    from pydantic import BaseModel, Field
    from datetime import datetime, UTC
    from uuid import UUID

    class FeatureContribution(BaseModel):
        feature_name: str
        signed_contribution: float  # positive = supports fighter_a winning

    class ConfidenceBand(BaseModel):
        low: float
        high: float

    class PredictionResult(BaseModel):
        raw_probability: float = Field(ge=0.0, le=1.0)
        calibrated_probability: float = Field(ge=0.0, le=1.0)
        confidence_band: ConfidenceBand
        top_contributions: list[FeatureContribution]
        confident: bool
        model_version: str
        generated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    ```

  - [ ] 3.2 Implement `_get_base_model(model: Any) -> Any`:
    ```python
    from ml_service.training.calibrate import CalibratedPredictor

    def _get_base_model(model: Any) -> Any:
        """Return the underlying XGBClassifier, unwrapping CalibratedPredictor if needed."""
        if isinstance(model, CalibratedPredictor):
            return model.base_model
        return model  # already XGBClassifier or similar
    ```

  - [ ] 3.3 Implement `_compute_shap_contributions(base_model: Any, X: npt.NDArray[np.float64], feature_names: list[str]) -> list[FeatureContribution]`:
    - Use XGBoost native SHAP: `booster.predict(DMatrix(X), pred_contribs=True)` — no `shap` library
    - Returns top-3 by `abs(signed_contribution)`, excluding the bias column (last column)
    - For non-XGBoost models (fallback): return empty list
    ```python
    import xgboost as xgb
    import numpy.typing as npt
    import numpy as np

    def _compute_shap_contributions(
        base_model: Any,
        X: npt.NDArray[np.float64],
        feature_names: list[str],
    ) -> list[FeatureContribution]:
        try:
            booster = base_model.get_booster()
            dmat = xgb.DMatrix(X, feature_names=feature_names)
            # pred_contribs=True returns shape (n, n_features + 1); last col = bias
            contribs: npt.NDArray[np.float64] = np.asarray(
                booster.predict(dmat, pred_contribs=True), dtype=np.float64
            )
            row = contribs[0, :-1]  # first (only) row, exclude bias
            top3_idx = np.argsort(np.abs(row))[-3:][::-1]
            return [
                FeatureContribution(
                    feature_name=feature_names[i],
                    signed_contribution=float(row[i]),
                )
                for i in top3_idx
            ]
        except Exception:
            return []
    ```

  - [ ] 3.4 Implement `_lookup_calibration(model_version: str, weight_class: str, gender: str, raw_probability: float, db: Client) -> float | None`:
    ```python
    def _lookup_calibration(
        model_version: str,
        weight_class: str,
        gender: str,
        raw_probability: float,
        db: Client,
    ) -> float | None:
        """Find the realized_rate for the bin containing raw_probability."""
        result = (
            db.table("model_calibration")
            .select("bin_min, bin_max, realized_rate")
            .eq("model_version", model_version)
            .eq("weight_class", weight_class)
            .eq("gender", gender)
            .lte("bin_min", raw_probability)
            .gt("bin_max", raw_probability)
            .limit(1)
            .execute()
        )
        if result.data:
            return float(result.data[0]["realized_rate"])
        # Handle the [0.9, 1.0] bin edge (bin_max == 1.0, raw_probability == 1.0)
        if raw_probability == 1.0:
            result2 = (
                db.table("model_calibration")
                .select("realized_rate")
                .eq("model_version", model_version)
                .eq("weight_class", weight_class)
                .eq("gender", gender)
                .eq("bin_max", 1.0)
                .limit(1)
                .execute()
            )
            if result2.data:
                return float(result2.data[0]["realized_rate"])
        return None
    ```

  - [ ] 3.5 Implement `_fetch_fight_row(fight_id: UUID, db: Client) -> dict[str, Any]`:
    ```python
    def _fetch_fight_row(fight_id: UUID, db: Client) -> dict[str, Any]:
        result = (
            db.table("fights")
            .select("id, fighter_a_id, fighter_b_id, weight_class, events!inner(event_date)")
            .eq("id", str(fight_id))
            .single()
            .execute()
        )
        if not result.data:
            raise ValueError(f"Fight not found: {fight_id}")
        return result.data  # type: ignore[return-value]
    ```

  - [ ] 3.6 Implement `_fetch_fighter_history(fighter_id: str, as_of_date: date, db: Client) -> FighterHistory`:
    ```python
    def _fetch_fighter_history(fighter_id: str, as_of_date: date, db: Client) -> FighterHistory:
        # Fighter metadata (stance)
        fighter_res = db.table("fighters").select("id, stance").eq("id", fighter_id).single().execute()
        stance: str | None = fighter_res.data.get("stance") if fighter_res.data else None

        # Historical fights BEFORE as_of_date (fight appears as either fighter_a or fighter_b)
        fights_res = (
            db.table("fights")
            .select(
                "id, fighter_a_id, fighter_b_id, winner_id, weight_class, method, "
                "events!inner(event_date)"
            )
            .or_(f"fighter_a_id.eq.{fighter_id},fighter_b_id.eq.{fighter_id}")
            .eq("status", "completed")
            .lt("events.event_date", str(as_of_date))
            .order("events(event_date)", desc=False)
            .execute()
        )
        fight_rows: list[dict[str, Any]] = fights_res.data or []
        fight_ids = [f["id"] for f in fight_rows]

        # Rounds for these fights
        rounds_by_fight: dict[str, list[dict[str, Any]]] = {}
        if fight_ids:
            rounds_res = (
                db.table("rounds")
                .select(
                    "fight_id, fighter_id, round_number, sig_strikes_landed, "
                    "sig_strikes_attempted, takedowns_landed, takedowns_attempted, "
                    "control_time_seconds"
                )
                .in_("fight_id", fight_ids)
                .execute()
            )
            for r in rounds_res.data or []:
                rounds_by_fight.setdefault(r["fight_id"], []).append(r)

        # Assemble FightRecord list from the fighter's POV
        fight_records: list[FightRecord] = []
        for f in fight_rows:
            is_a = f["fighter_a_id"] == fighter_id
            opponent_id = f["fighter_b_id"] if is_a else f["fighter_a_id"]
            won = f.get("winner_id") == fighter_id
            draw = f.get("winner_id") is None and f.get("method", "").startswith("Draw")
            no_contest = f.get("method", "").startswith("No Contest")

            all_rounds = rounds_by_fight.get(f["id"], [])
            own_rounds = [r for r in all_rounds if r["fighter_id"] == fighter_id]
            opp_rounds = [r for r in all_rounds if r["fighter_id"] == opponent_id]

            fight_records.append(
                FightRecord(
                    fight_id=f["id"],
                    event_date=date.fromisoformat(f["events"]["event_date"]),
                    opponent_id=opponent_id,
                    won=won,
                    draw=draw,
                    no_contest=no_contest,
                    method=f.get("method"),
                    weight_class=f.get("weight_class", ""),
                    rounds_data=[_build_round(r) for r in own_rounds],
                    opponent_rounds_data=[_build_round(r) for r in opp_rounds],
                )
            )

        return FighterHistory(fighter_id=fighter_id, stance=stance, fights=fight_records)
    ```

  - [ ] 3.7 Implement helper `_build_round(row: dict[str, Any]) -> RoundRecord` — identical to build_dataset.py's `_build_round`.

  - [ ] 3.8 Implement `_build_inference_vector(history_a: FighterHistory, history_b: FighterHistory, as_of_date: date, feature_names: list[str]) -> npt.NDArray[np.float64]`:
    - Call `build_features(fighter_a_id, as_of_date, history=history_a)` and `build_features(fighter_b_id, as_of_date, history=history_b)` — raises `InsufficientHistoryError` if either fighter has <3 prior fights
    - Construct differential columns (same as build_dataset.py): for each key in FEATURE_SCHEMA:
      - `key` = a's raw value
      - `b_{key}` = b's raw value
      - `fighter_a_minus_fighter_b_{key}` = a - b
    - Keep only columns that appear in `feature_names` (the feature list from the model's metadata)
    - Return as float64 ndarray of shape (1, n_features) — NaN replaced with 0.0 (matching training NaN-drop, which for inference we handle by filling 0 rather than dropping)
    ```python
    def _build_inference_vector(
        history_a: FighterHistory,
        history_b: FighterHistory,
        as_of_date: date,
        feature_names: list[str],
    ) -> npt.NDArray[np.float64]:
        feats_a = build_features(history_a.fighter_id, as_of_date, history=history_a)
        feats_b = build_features(history_b.fighter_id, as_of_date, history=history_b)

        row: dict[str, float] = {}
        for key in FEATURE_SCHEMA:
            va = feats_a.get(key, math.nan)
            vb = feats_b.get(key, math.nan)
            row[key] = va
            row[f"b_{key}"] = vb
            row[f"fighter_a_minus_fighter_b_{key}"] = (
                va - vb if not (math.isnan(va) or math.isnan(vb)) else math.nan
            )

        vec = np.array(
            [row.get(col, math.nan) for col in feature_names], dtype=np.float64
        )
        np.nan_to_num(vec, copy=False, nan=0.0)
        return vec.reshape(1, -1)
    ```

  - [ ] 3.9 Implement the main `predict(fight_id: UUID, *, _model: Any, _metadata: dict[str, Any], _db: Client | None = None) -> PredictionResult`:
    - `_model` and `_metadata` are injected from `app.state` at the FastAPI layer
    - `_db` defaults to `get_db()` (injectable for testing)
    ```python
    def predict(
        fight_id: UUID,
        *,
        model: Any,
        metadata: dict[str, Any],
        db: Client | None = None,
    ) -> PredictionResult:
        from ml_service.db import get_db as _get_db
        if db is None:
            db = _get_db()

        settings = get_settings()
        feature_names: list[str] = cast(list[str], metadata["feature_list"])
        model_version: str = cast(str, metadata["model_version"])

        fight_row = _fetch_fight_row(fight_id, db)
        event_date = date.fromisoformat(fight_row["events"]["event_date"])
        fighter_a_id: str = fight_row["fighter_a_id"]
        fighter_b_id: str = fight_row["fighter_b_id"]
        weight_class: str = fight_row["weight_class"]
        gender = "women" if "Women's" in weight_class else "men"

        history_a = _fetch_fighter_history(fighter_a_id, event_date, db)
        history_b = _fetch_fighter_history(fighter_b_id, event_date, db)

        X = _build_inference_vector(history_a, history_b, event_date, feature_names)

        y_prob_raw: npt.NDArray[np.float64] = np.asarray(
            model.predict_proba(X)[:, 1], dtype=np.float64
        )
        raw_probability = float(np.clip(y_prob_raw[0], 0.0, 1.0))

        # Calibration lookup
        calibrated: float | None = _lookup_calibration(
            model_version, weight_class, gender, raw_probability, db
        )
        calibrated_probability = calibrated if calibrated is not None else raw_probability

        # Variance proxy = abs gap between raw and calibrated
        variance_proxy = abs(raw_probability - calibrated_probability)

        # Confidence band: ± max(0.05, variance_proxy)
        band_half = max(0.05, variance_proxy)
        band = ConfidenceBand(
            low=float(max(0.0, calibrated_probability - band_half)),
            high=float(min(1.0, calibrated_probability + band_half)),
        )

        # confident flag
        in_uncertainty_band = (
            settings.confidence_threshold_low
            <= calibrated_probability
            <= settings.confidence_threshold_high
        )
        high_variance = variance_proxy >= settings.variance_threshold
        confident = not (in_uncertainty_band or high_variance)

        # SHAP contributions
        base_model = _get_base_model(model)
        top_contributions = _compute_shap_contributions(base_model, X, feature_names)

        return PredictionResult(
            raw_probability=raw_probability,
            calibrated_probability=calibrated_probability,
            confidence_band=band,
            top_contributions=top_contributions,
            confident=confident,
            model_version=model_version,
        )
    ```

- [ ] **Task 4: Update `ml_service/models/__init__.py`**
  - [ ] 4.1 Export `predict`, `PredictionResult`, `FeatureContribution`, `ConfidenceBand`, `InsufficientHistoryError`.

- [ ] **Task 5: Update `api.py` — model loading in lifespan**
  - [ ] 5.1 Extend `lifespan` to load the model artifact from Supabase Storage on startup:
    ```python
    import io, json, os
    import joblib
    from fastapi import FastAPI
    from .config import get_settings
    from .db import get_db

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        settings = get_settings()
        init_observability(settings)

        # Load model artifact — fatal if missing
        try:
            model, metadata = _load_model(settings)
        except Exception as exc:
            log.error("model_load_failed_fatal", error=repr(exc))
            raise SystemExit(1) from exc

        app.state.model = model
        app.state.model_metadata = metadata

        yield

        sentry_sdk.flush(timeout=2)
    ```

  - [ ] 5.2 Implement `_load_model(settings: Settings) -> tuple[Any, dict[str, Any]]`:
    ```python
    def _load_model(settings: Settings) -> tuple[Any, dict[str, Any]]:
        db = get_db()
        bucket = settings.ml_model_storage_bucket

        if settings.active_model_path:
            artifact_path = settings.active_model_path
        else:
            # List bucket and pick the latest by created_at in metadata JSON
            files = db.storage.from_(bucket).list()
            joblib_files = [f for f in files if f["name"].endswith(".joblib")]
            if not joblib_files:
                raise RuntimeError(f"No .joblib artifacts found in bucket '{bucket}'")
            # Sort by created_at (falls back to name sort for determinism)
            joblib_files.sort(key=lambda f: f.get("created_at", f["name"]), reverse=True)
            artifact_path = joblib_files[0]["name"]

        log.info("loading_model_artifact", path=artifact_path, bucket=bucket)
        artifact_bytes: bytes = db.storage.from_(bucket).download(artifact_path)
        model = joblib.load(io.BytesIO(artifact_bytes))

        # Load companion metadata JSON (same stem, .metadata.json extension)
        stem = artifact_path.replace(".joblib", "")
        metadata_path = f"{stem}.metadata.json"
        try:
            metadata_bytes: bytes = db.storage.from_(bucket).download(metadata_path)
            metadata = json.loads(metadata_bytes)
        except Exception:
            log.warning("metadata_not_found_using_empty", path=metadata_path)
            metadata = {"model_version": stem, "feature_list": []}

        log.info("model_loaded", version=metadata.get("model_version", stem))
        return model, metadata
    ```

    **IMPORTANT NOTE for dev agent**: The `db.storage.from_(bucket).download(path)` call may return `bytes` or `str` depending on the supabase-py version. Wrap with `if isinstance(artifact_bytes, str): artifact_bytes = artifact_bytes.encode()`. Add `# type: ignore[assignment]` as needed for mypy since supabase stubs are incomplete.

- [ ] **Task 6: Add `pytest-benchmark` to `pyproject.toml`**
  - [ ] 6.1 Add to `[project.optional-dependencies].dev`:
    ```
    "pytest-benchmark>=4.0",
    ```

- [ ] **Task 7: Create `packages/ml-service/tests/test_predictor.py`**

  - [ ] 7.1 **Test `_get_base_model`**: given a `CalibratedPredictor` wrapping a mock base_model, returns the inner model; given a bare XGBClassifier-like object, returns it directly.

  - [ ] 7.2 **Test train/serve parity**: build a `FighterHistory` from the same data used to build a training row; assert `build_features(fighter_id, as_of_date, history=history)` returns a dict matching the expected values. This test imports `build_features` directly to verify the function is the same one used at training.

  - [ ] 7.3 **Test calibration lookup correctness**: create a mock `get_db()` that returns a fake `model_calibration` row with `realized_rate=0.62` for bin `[0.6, 0.7)`; call `_lookup_calibration("v1", "Welterweight", "men", 0.65, db)` and assert `0.62`.

  - [ ] 7.4 **Test `confident=False` when probability in [0.45, 0.55]**:
    - `calibrated_probability=0.50` → `confident=False`
    - `calibrated_probability=0.45` → `confident=False`
    - `calibrated_probability=0.44` → `confident=True` (if variance also low)
    - `calibrated_probability=0.56` → `confident=True` (if variance also low)

  - [ ] 7.5 **Test `confident=False` when variance_proxy >= variance_threshold**:
    - `raw=0.75, calibrated=0.60` → variance_proxy=0.15 ≥ 0.10 → `confident=False` (even though prob is outside [0.45, 0.55])

  - [ ] 7.6 **Test `InsufficientHistoryError` propagation**: if `build_features` raises `InsufficientHistoryError` (fighter has 0 fights), `_build_inference_vector` should propagate the exception unchanged (not swallow it).

  - [ ] 7.7 **Integration test — full prediction pipeline** (mocked DB):
    ```python
    def test_predict_returns_sensible_result_with_mocked_db() -> None:
        from sklearn.linear_model import LogisticRegression
        import numpy as np

        # Tiny model trained on synthetic data
        rng = np.random.default_rng(42)
        n = 200
        X_syn = rng.standard_normal((n, 3)).astype(np.float64)
        y_syn = (X_syn[:, 0] > 0).astype(np.float64)
        model = LogisticRegression(C=1.0, max_iter=500, random_state=42)
        model.fit(X_syn, y_syn)

        # Metadata with 3 features matching the 3 synthetic columns
        metadata = {
            "model_version": "predictor-test-run",
            "feature_list": ["win_pct", "b_win_pct", "fighter_a_minus_fighter_b_win_pct"],
        }

        fight_id = uuid.uuid4()

        # Mock DB: fight row + fighter histories + calibration (no rows → fallback)
        # Use patch on get_db or pass db=mock_db
        ...
        # Assert result is a PredictionResult with valid probability and confident flag
    ```

  - [ ] 7.8 **Optional latency test** (guarded with `pytest.importorskip`):
    ```python
    @pytest.mark.benchmark(disable_gc=True)
    def test_predict_latency_under_200ms(benchmark: Any) -> None:
        pytest.importorskip("pytest_benchmark")
        # benchmark the full _build_inference_vector + predict_proba with a small model
        ...
    ```

- [ ] **Task 8: Create `docs/runbook/model-retraining.md`**
  - [ ] 8.1 Create `docs/runbook/model-retraining.md` documenting:
    - Retraining cadence (initial: every 2 weeks; revisit after launch based on calibration drift in `model_calibration`)
    - How to trigger retraining: `cd packages/ml-service && UV_LINK_MODE=copy make train-and-publish`
    - How to set `ACTIVE_MODEL_PATH` env var on the deployed service to point to a specific artifact (rollback procedure)
    - Rollback procedure: set `ACTIVE_MODEL_PATH=predictor-<old-run-id>.joblib` in Railway/Fly.io env vars and redeploy the service
    - Monitoring: check `model_calibration` table for drift after each retrain

- [ ] **Task 9: Validation gates**
  - [ ] 9.1 From `packages/ml-service/`: `UV_LINK_MODE=copy uv run mypy ml_service tests` — 0 errors (mypy strict).
  - [ ] 9.2 From `packages/ml-service/`: `UV_LINK_MODE=copy uv run ruff check .` — 0 errors.
  - [ ] 9.3 From `packages/ml-service/`: `UV_LINK_MODE=copy uv run black --check .` — 0 issues.
  - [ ] 9.4 From `packages/ml-service/`: `UV_LINK_MODE=copy uv run pytest` — all tests pass.

## Dev Notes

### The artifact is duck-typed — handle both XGBClassifier and CalibratedPredictor

After 4.3.c, the joblib artifact is one of:
- **`XGBClassifier`** directly — when calibration deviation was within ±10pp (no adjustment needed)
- **`CalibratedPredictor`** (from `calibrate.py`) — when adjustment was applied, wrapping an `XGBClassifier` base_model with an `IsotonicRegression` or `LogisticRegression` calibrator

Both support `.predict_proba(X) -> ndarray` via the same interface. For SHAP, you need the underlying XGBoost booster — use `_get_base_model()` to unwrap `CalibratedPredictor` if needed.

**Do not import `CalibratedPredictor` at module level** if you can avoid the circular risk. Import it inside `_get_base_model` with a try/except:
```python
def _get_base_model(model: Any) -> Any:
    try:
        from ml_service.training.calibrate import CalibratedPredictor
        if isinstance(model, CalibratedPredictor):
            return model.base_model
    except ImportError:
        pass
    return model
```

### Feature vector construction must exactly match training

The training code in `build_dataset.py` constructs one row per fight with columns:
```
<key>                          → fighter_a's raw feature value
b_<key>                        → fighter_b's raw feature value
fighter_a_minus_fighter_b_<key> → a - b differential
```
for each key in `FEATURE_SCHEMA`. Not all schema keys produce columns — some are dropped if the column doesn't exist in the parquet (e.g., `height_cm` is always NaN and may be dropped during training by the missingness filter).

At inference, the model expects EXACTLY the columns listed in `metadata["feature_list"]` — no more, no less. Build the full set of candidate columns, then select only those in `feature_list` in the correct order. This guarantees train/serve parity.

NaN handling at inference: training dropped NaN rows (`df[feature_cols].notna().all(axis=1)`). At inference, dropping the whole vector is not an option — fill NaN with 0.0 (the safe fallback for missing features). This is a known slight inconsistency with training; document it.

### XGBoost native SHAP — no shap library needed

```python
import xgboost as xgb
booster = xgb_model.get_booster()
dmat = xgb.DMatrix(X, feature_names=feature_names)
contribs = booster.predict(dmat, pred_contribs=True)
# contribs shape: (n_samples, n_features + 1) — last column is bias
# contribs[0, i] = SHAP value for feature i in this prediction
```

`pred_contribs=True` uses the Tree SHAP algorithm built into XGBoost. These are log-odds contributions, not probability contributions. Take the top-3 by absolute value.

**Important**: `xgb.DMatrix` accepts a numpy array; `feature_names` must be a list of strings matching what the model was trained on. If feature names don't match (whitespace, special chars), XGBoost may warn but will still produce values.

### DB query pattern — event_date lives on the events table

Fights in the DB have an `event_id` FK into `events`; the `event_date` is on `events`. The query:
```python
db.table("fights")
  .select("id, ..., events!inner(event_date)")
  .or_(f"fighter_a_id.eq.{fighter_a_id},fighter_b_id.eq.{fighter_b_id}")
  .eq("status", "completed")
  .lt("events.event_date", str(as_of_date))
  .execute()
```
The returned row has `fight["events"]["event_date"]` — not `fight["event_date"]`.

**CRITICAL**: The filtering `.lt("events.event_date", ...)` uses PostgREST's joined-table filter syntax. If this is not supported by supabase-py or the Supabase version, fall back to fetching all fights for the fighter and filtering in Python. Document this fallback in a comment.

### Model loading from Storage

`db.storage.from_(bucket).download(path)` returns the raw bytes (or a string that can be base64-decoded in some versions). In supabase-py ≥2.7:
- Returns `bytes` for binary files
- Wrap with `io.BytesIO()` before passing to `joblib.load()`

If `ACTIVE_MODEL_PATH` is provided (e.g., `predictor-train_20240601_120000.joblib`), use it directly. If not, list bucket objects and pick the one with the most recent `created_at` timestamp from the storage metadata. The bucket objects are returned as:
```json
[{"name": "predictor-train_20240601_120000.joblib", "created_at": "2024-06-01T12:00:00Z", ...}]
```

### Storage: metadata companion file may not be in the bucket

In CI runs that used `--no-upload`, the metadata JSON may not be in Supabase Storage. The `_load_model` function must gracefully fall back to an empty metadata dict with sensible defaults — the feature_list will be empty and SHAP contributions will be absent, which is acceptable for a health-check startup.

However, for production, the metadata JSON IS uploaded by train.py. The upload in train.py saves to `model-artifacts/<storage_path>` (from `_serialize_artifact`). Wait — looking at `train.py:_serialize_artifact`, only the `.joblib` file is uploaded, NOT the metadata JSON. The metadata JSON stays local.

**Implication**: The metadata companion file is NOT in Supabase Storage. The inference module needs the `feature_list` another way. Options:
1. Embed `feature_list` in the model artifact itself (change train.py or calibrate.py — out of scope)
2. Store metadata separately in the `model_calibration` table (out of scope)
3. Hard-code the `feature_list` from `FEATURE_SCHEMA` at inference time (pragmatic but risks skew if features changed)
4. **Best pragmatic solution**: Upload the metadata JSON alongside the artifact in train.py

Actually, looking at this carefully: the story AC says the artifact location is configured by `ACTIVE_MODEL_PATH`. The metadata companion could be located at `ACTIVE_MODEL_PATH.replace(".joblib", ".metadata.json")`. If train.py uploads the joblib, it should also upload the metadata JSON.

**Dev agent decision**: Upload the metadata JSON from `train.py` alongside the joblib. Update `_upload_to_storage` in `train.py` to also upload the metadata JSON. OR, since modifying train.py is not in this story's scope, **hard-code the feature_list at inference using FEATURE_SCHEMA**:

```python
# Feature list fallback: use all columns derived from FEATURE_SCHEMA
from ml_service.training.features import FEATURE_SCHEMA
all_cols = [col for key in FEATURE_SCHEMA for col in [key, f"b_{key}", f"fighter_a_minus_fighter_b_{key}"]]
```

Then at inference, always include all potential columns and let the NaN-fill handle missing ones. The model trained on a subset of these will ignore unknown columns if xgboost accepts `pred_contribs` with extra columns... actually no, XGBoost WILL error on mismatched column count.

**Simplest viable solution**: Train.py must also upload the metadata JSON. Add the metadata JSON upload to `train.py`'s `_upload_to_storage` call (or a second call). This requires a small update to `train.py`.

Update scope: **also update `packages/ml-service/ml_service/training/train.py`** to upload the metadata JSON to Storage after training. Add to `main()`:
```python
if not args.no_upload:
    _upload_to_storage(artifact_path, run_id, bucket=settings.ml_model_storage_bucket)
    # Also upload metadata JSON
    metadata_path = artifact_dir / f"predictor-{run_id}.metadata.json"
    _upload_metadata_to_storage(metadata_path, run_id, bucket=settings.ml_model_storage_bucket)
```

This is a small addition but essential for the inference module to work correctly.

### mypy-strict compliance

- `from __future__ import annotations` in all new files
- `Any` for the loaded model (joblib produces `Any`)
- `cast(list[str], metadata["feature_list"])` for the feature list
- `# type: ignore[arg-type]` on supabase-py calls as needed (storage download return type is `Any`)
- `Pydantic v2 BaseModel` is already in dependencies

### `UV_LINK_MODE=copy`

All `uv run` commands on this machine (OneDrive/Windows) require the `UV_LINK_MODE=copy` prefix. The Makefile already has it set. For direct CLI use: `UV_LINK_MODE=copy uv run python -m ml_service...`

### Test mocking strategy

Use `unittest.mock.patch("ml_service.models.predictor.get_db")` (or inject `db=mock_db`) to avoid real Supabase calls in unit tests. For the integration test that tests the full `predict()` function, build the mock to return:
- A fight row with `events: {event_date: "2024-06-01"}`
- Two fighter histories with ≥3 fights each
- An empty calibration response (triggers raw_probability fallback)

### References

- [Source: epics.md#Story-4.3.d] — acceptance criteria
- [Source: packages/ml-service/ml_service/training/features.py] — `build_features`, `FEATURE_SCHEMA`, `FighterHistory`, `InsufficientHistoryError`
- [Source: packages/ml-service/ml_service/training/build_dataset.py] — DB query pattern for assembling FighterHistory
- [Source: packages/ml-service/ml_service/training/calibrate.py] — `CalibratedPredictor` dataclass (duck-typed artifact)
- [Source: packages/ml-service/ml_service/api.py] — `lifespan` to extend for model loading
- [Source: packages/ml-service/ml_service/config.py] — `Settings` to extend

## Dev Agent Record

### Agent Model Used

_to be filled_

### Debug Log References

_none yet_

### Completion Notes List

_to be filled_

### File List

- `packages/ml-service/ml_service/models/predictor.py` (new)
- `packages/ml-service/ml_service/models/__init__.py` (updated)
- `packages/ml-service/ml_service/api.py` (updated — lifespan model loading)
- `packages/ml-service/ml_service/config.py` (updated — new settings fields)
- `packages/ml-service/ml_service/training/train.py` (updated — upload metadata JSON)
- `packages/ml-service/pyproject.toml` (updated — add pytest-benchmark dev dep)
- `packages/ml-service/tests/test_predictor.py` (new)
- `docs/runbook/model-retraining.md` (new)

### Change Log

- Story created: 2026-09-19
