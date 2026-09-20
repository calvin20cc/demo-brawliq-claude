# Story 4.3.c: Implement Per-Bucket Calibration Tracking and Adjustment

Status: done

## Story

As a **fan looking at a prediction**,
I want **the model's probabilities calibrated and the per-(weight-class × gender) accuracy stored where the UI can read it**,
So that **the `CalibrationLine` component can render honest "Calibration: 68% on featherweight · n=142" evidence rather than empty jargon**.

## Acceptance Criteria

[Source: epics.md#Story-4.3.c]

1. **Given** a trained primary model artifact from Story 4.3.b,
   **When** I run `python -m ml_service.training.calibrate --model <run-id>`,
   **Then** the script computes calibration per (weight_class, gender) bucket using the test set: predicted-probability bins (10 bins of 10pp width, 0.0–0.1, 0.1–0.2, …, 0.9–1.0) → realized win frequency in each bin.

2. **And** a `model_calibration` table is created via a Drizzle migration with columns: `id` (uuid PK), `model_version` (text), `weight_class` (text), `gender` (text), `bin_min` (double precision), `bin_max` (double precision), `predicted_mean` (double precision), `realized_rate` (double precision), `sample_size` (integer), `created_at` (timestamp with timezone).

3. **And** the calibration results are written to that table via supabase-py (one row per bucket × bin combination that has at least 1 sample).

4. **And** if any bucket's calibration deviates by more than ±10pp between predicted_mean and realized_rate, **Platt scaling or isotonic regression** is fit on the test set and applied to the model; the calibration-adjusted predictor is re-serialized to `model-artifacts/predictor-<run-id>.joblib` (overwriting the raw artifact from 4.3.b).

5. **And** the calibration script appends a "Calibration Report" section to the existing markdown report at `packages/ml-service/ml_service/training/reports/<run-id>.md` containing: before/after calibration tables for each (weight_class × gender) bucket, and whether adjustment was applied.

6. **And** an integration test verifies: after adjustment, predicted_mean in each bucket matches realized_rate within ±5pp (using a synthetic dataset with known miscalibration).

7. **And** the `model_calibration` table is the data source that `/v1/calibration?weightClass=145&gender=m` (Story 4.4) will read from.

8. **And** a `make train-and-publish` target in `packages/ml-service/Makefile` chains: dataset build → train → calibrate → artifact upload as one command for the model team.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `packages/ml-service/ml_service/training/calibrate.py` — NEW: CLI entrypoint + all calibration helpers
- `packages/ml-service/tests/test_calibrate.py` — NEW: unit tests + integration test
- `packages/ml-service/Makefile` — UPDATE: add `train-and-publish` target; add `calibrate` step to chain
- `app/lib/db/schema.ts` — UPDATE: add `modelCalibration` table definition
- `supabase/migrations/0009_model_calibration.sql` — NEW: hand-authored migration (CREATE TABLE + triggers + RLS)
- `supabase/migrations/meta/_journal.json` — UPDATE: append new migration entry

**Out of scope for 4.3.c:**
- `predict()` inference function (Story 4.3.d)
- FastAPI endpoints `/v1/predict` or `/v1/calibration` (Story 4.4)
- SHAP feature contributions (Story 4.3.d)
- Any frontend components or Next.js changes
- LightGBM (XGBoost is the target)
- Re-running dataset build or train from scratch (calibrate.py loads the existing joblib artifact)

## Tasks / Subtasks

- [ ] **Task 1: Read existing code** (prereq — before writing any code)
  - [ ] 1.1 Read `packages/ml-service/ml_service/training/train.py` — understand `_reliability_diagram()`, `_infer_gender()`, `_serialize_artifact()`, `_upload_to_storage()`, `ArtifactMetadata` dataclass. You will reuse `_infer_gender` and the storage upload pattern.
  - [ ] 1.2 Read `packages/ml-service/ml_service/training/build_dataset.py` — understand Parquet column layout and manifest JSON. The calibrate script loads the same Parquet that was used for training.
  - [ ] 1.3 Read `packages/ml-service/ml_service/config.py` — understand `Settings` fields (`ml_model_artifact_dir`, `ml_model_storage_bucket`, `ml_dataset_output_dir`). You will read these same settings.
  - [ ] 1.4 Read `packages/ml-service/ml_service/db.py` — understand `get_db()` pattern for both storage upload and table writes (supabase-py client).
  - [ ] 1.5 Read `packages/ml-service/ml_service/observability.py` — understand `init_observability()` signature; calibrate.py calls it the same way as train.py and build_dataset.py.
  - [ ] 1.6 Read `packages/ml-service/Makefile` — understand the `train` target pattern; you will extend it.
  - [ ] 1.7 Read `app/lib/db/schema.ts` lines 162–241 — understand operational table conventions (`baseColumns`, no `factColumns` for system tables, RLS pattern). `model_calibration` follows the same pattern as `predictions` (ML output, no league_id/data_source).
  - [ ] 1.8 Read `supabase/migrations/0008_predictions_triggers_rls.sql` — understand the trigger + RLS pattern; you will hand-author a similar migration for `model_calibration`.

- [ ] **Task 2: Add `modelCalibration` to Drizzle schema**
  - [ ] 2.1 Update `app/lib/db/schema.ts` — add `modelCalibration` table after `revalidateIdempotencyKeys`:
    ```typescript
    export const modelCalibration = pgTable(
      "model_calibration",
      {
        ...baseColumns,
        modelVersion: text("model_version").notNull(),
        weightClass: text("weight_class").notNull(),
        gender: text("gender").notNull(),
        binMin: doublePrecision("bin_min").notNull(),
        binMax: doublePrecision("bin_max").notNull(),
        predictedMean: doublePrecision("predicted_mean").notNull(),
        realizedRate: doublePrecision("realized_rate").notNull(),
        sampleSize: integer("sample_size").notNull(),
      },
      (t) => [
        index("idx_model_calibration_model_version").on(t.modelVersion),
        index("idx_model_calibration_weight_class_gender").on(t.weightClass, t.gender),
      ]
    );
    ```
    Note: `baseColumns` includes `id` (uuid PK), `createdAt`, `updatedAt`. The `createdAt` field satisfies the AC requirement for `created_at`. Do NOT add a separate `created_at` field.

- [ ] **Task 3: Hand-author migration `0009_model_calibration.sql`**
  - [ ] 3.1 Create `supabase/migrations/0009_model_calibration.sql`:
    ```sql
    -- Creates model_calibration table and wires updated_at trigger + RLS.
    -- set_updated_at() was created in migration 0001 — do not recreate it.
    CREATE TABLE IF NOT EXISTS "model_calibration" (
      "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at"      timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at"      timestamp with time zone DEFAULT now() NOT NULL,
      "model_version"   text NOT NULL,
      "weight_class"    text NOT NULL,
      "gender"          text NOT NULL,
      "bin_min"         double precision NOT NULL,
      "bin_max"         double precision NOT NULL,
      "predicted_mean"  double precision NOT NULL,
      "realized_rate"   double precision NOT NULL,
      "sample_size"     integer NOT NULL
    );
    --> statement-breakpoint
    CREATE INDEX "idx_model_calibration_model_version"
      ON "model_calibration" ("model_version");
    --> statement-breakpoint
    CREATE INDEX "idx_model_calibration_weight_class_gender"
      ON "model_calibration" ("weight_class", "gender");
    --> statement-breakpoint
    CREATE TRIGGER trg_model_calibration_updated_at BEFORE UPDATE ON "model_calibration"
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    --> statement-breakpoint
    -- RLS: public read (no PII); ML service writes via service_role (bypasses RLS).
    ALTER TABLE "model_calibration" ENABLE ROW LEVEL SECURITY;
    --> statement-breakpoint
    CREATE POLICY "model_calibration_public_read" ON "model_calibration"
      FOR SELECT USING (true);
    ```
  - [ ] 3.2 Update `supabase/migrations/meta/_journal.json` — append an entry with `idx: 9`, a new `when` timestamp (current time in ms), and `tag: "0009_model_calibration"`.

- [ ] **Task 4: Create `packages/ml-service/ml_service/training/calibrate.py`**
  - [ ] 4.1 Implement `build_parser()` with:
    - `--model <run-id>` (required) — the training run_id from Story 4.3.b
    - `--no-upload` flag (optional; skip Supabase upload + storage overwrite — useful in CI without secrets)
    - `--method` (optional; `platt` or `isotonic`, default `isotonic`) — calibration method to apply if needed
  - [ ] 4.2 Implement `_load_artifact(run_id, artifact_dir) -> tuple[Any, Path]` — loads `predictor-<run-id>.joblib` via `joblib.load()`; returns `(model, artifact_path)`. Raises `FileNotFoundError` if not found.
  - [ ] 4.3 Implement `_load_metadata(run_id, artifact_dir) -> dict[str, Any]` — reads `predictor-<run-id>.metadata.json`; returns parsed JSON. Raises `FileNotFoundError` if not found.
  - [ ] 4.4 Implement `_load_dataset(run_id, output_dir) -> tuple[pd.DataFrame, dict[str, Any]]` — same pattern as in train.py; reads Parquet + manifest. The manifest's `feature_schema` tells you which features to reconstruct X from.
  - [ ] 4.5 Implement `_build_feature_matrix(df, retained_features) -> tuple[np.ndarray, np.ndarray]` — identical logic to train.py; extract X, y from the test split. Drop NaN rows.
  - [ ] 4.6 Implement `_get_test_split(df) -> pd.DataFrame` — reconstruct the test split from the full dataset using the same cutoff as training (`event_date ≥ 2024-01-01`, same constant `_TRAIN_CUTOFF = date(2024, 1, 1)`). This ensures calibration uses the held-out set, not training data.
  - [ ] 4.7 Implement `_compute_bucket_calibration(df_test, y_prob, weight_class_col, gender_fn) -> list[CalibrationRow]` — for each (weight_class, gender) combination in the test set:
    - Infer gender using `_infer_gender(weight_class)` (same function as in train.py — copy, do not import from train.py to avoid coupling)
    - For each of the 10 fixed bins `[0.0,0.1), [0.1,0.2), …, [0.9,1.0]`:
      - Filter rows where `y_prob` falls in the bin
      - Compute `predicted_mean` = mean(y_prob for rows in bin), `realized_rate` = mean(y_true for rows in bin), `sample_size` = count
      - Skip bins with 0 samples
    - Return list of `CalibrationRow` dataclasses
  - [ ] 4.8 Implement `_needs_adjustment(rows: list[CalibrationRow]) -> bool` — return `True` if any row has `abs(predicted_mean - realized_rate) > 0.10`. This is the ±10pp gate.
  - [ ] 4.9 Implement `_apply_calibration(model, X_train, y_train, X_test, method) -> CalibratedClassifierCV` — wraps the raw model in `sklearn.calibration.CalibratedClassifierCV`:
    ```python
    from sklearn.calibration import CalibratedClassifierCV

    calibrated = CalibratedClassifierCV(
        estimator=model,
        method=method,   # "isotonic" or "sigmoid" (Platt)
        cv="prefit",     # model is already fit; only fit the calibration layer
    )
    calibrated.fit(X_train, y_train)
    return calibrated
    ```
    Note: `cv="prefit"` means the calibration layer is fit on the provided training data. Use a held-out calibration fold for best practice — but for this story, fitting on the full training set is acceptable (matches the epics AC).
  - [ ] 4.10 Implement `_write_calibration_rows(rows: list[CalibrationRow], model_version: str) -> None` — write rows to `model_calibration` table via supabase-py:
    ```python
    db = get_db()
    payload = [
        {
            "model_version": model_version,
            "weight_class": r.weight_class,
            "gender": r.gender,
            "bin_min": r.bin_min,
            "bin_max": r.bin_max,
            "predicted_mean": r.predicted_mean,
            "realized_rate": r.realized_rate,
            "sample_size": r.sample_size,
        }
        for r in rows
    ]
    db.table("model_calibration").insert(payload).execute()
    ```
    Use `insert()` not `upsert()` — each calibrate run for a model_version writes fresh rows; re-running creates duplicate rows (acceptable; Story 4.4 queries by `model_version` and takes all rows).
  - [ ] 4.11 Implement `_append_to_report(run_id, before_rows, after_rows, adjusted: bool) -> None` — append a "## Calibration Report" section to the existing `reports/<run-id>.md`. See Dev Notes for format.
  - [ ] 4.12 Implement `main(argv)` — orchestrate:
    1. Parse args
    2. Load artifact + metadata
    3. Load dataset Parquet + manifest
    4. Reconstruct test split
    5. Build feature matrix for test set
    6. Get raw probabilities: `y_prob = model.predict_proba(X_test)[:, 1]`
    7. Compute `before_rows = _compute_bucket_calibration(df_test, y_prob, ...)`
    8. If `_needs_adjustment(before_rows)` and not `--no-upload`:
       - Also build train split + X_train, y_train
       - `calibrated_model = _apply_calibration(model, X_train, y_train, X_test, method)`
       - Recompute `after_rows` with calibrated probabilities
       - Overwrite artifact: `joblib.dump(calibrated_model, artifact_path)`
       - Re-upload to storage (same path, upsert=true)
    9. Write calibration rows to DB (before or after rows depending on whether adjustment happened)
    10. Append calibration section to report
    11. Return 0

- [ ] **Task 5: Define `CalibrationRow` dataclass**
  - [ ] 5.1 In `calibrate.py`, define at module level:
    ```python
    @dataclass
    class CalibrationRow:
        model_version: str
        weight_class: str
        gender: str
        bin_min: float
        bin_max: float
        predicted_mean: float
        realized_rate: float
        sample_size: int
    ```

- [ ] **Task 6: Create `packages/ml-service/tests/test_calibrate.py`**
  - [ ] 6.1 Test `_compute_bucket_calibration`: construct a synthetic `df_test` with known y_prob values spanning multiple bins; assert correct `predicted_mean`, `realized_rate`, `sample_size` per bin.
  - [ ] 6.2 Test `_needs_adjustment`: construct rows where one deviates by 0.12 → returns `True`; all within 0.08 → returns `False`.
  - [ ] 6.3 Test `_infer_gender` (local copy): `"Women's Strawweight"` → `"women"`, `"Welterweight"` → `"men"`.
  - [ ] 6.4 Test `_get_test_split`: construct DataFrame with rows before and after `2024-01-01`; assert only post-cutoff rows returned.
  - [ ] 6.5 **Integration test** `test_calibration_adjustment_brings_buckets_within_5pp`: construct a synthetic dataset with known miscalibration (predicted_mean 0.80 but realized_rate 0.55 in one bucket); run `_apply_calibration()` with a tiny sklearn estimator; recompute bucket calibration; assert every bucket with `sample_size >= 5` has `abs(predicted_mean - realized_rate) <= 0.05`. Use `CalibratedClassifierCV(cv="prefit")` with a `DummyClassifier` pre-fitted on the synthetic data.
  - [ ] 6.6 Mock strategy: mock `get_db()` (return a `MagicMock`) for `_write_calibration_rows`. Mock storage client for re-upload tests. Do not call real Supabase in unit tests.

- [ ] **Task 7: Update Makefile with `calibrate` and `train-and-publish` targets**
  - [ ] 7.1 Update `packages/ml-service/Makefile`:
    ```makefile
    .PHONY: train calibrate train-and-publish

    DATASET_END   ?= $(shell date -I)
    DATASET_RUN_ID = $(shell date +training_%Y%m%d_%H%M%S)
    NO_UPLOAD     ?=

    # NOTE: The Supabase 'model-artifacts' bucket must exist (private) before
    # first run. Create it manually in the Supabase dashboard.
    train:
    	uv run python -m ml_service.training.build_dataset \
    		--start 2010-01-01 \
    		--end $(DATASET_END) \
    		--run-id $(DATASET_RUN_ID)
    	uv run python -m ml_service.training.train \
    		--dataset $(DATASET_RUN_ID) \
    		$(NO_UPLOAD)

    calibrate:
    	uv run python -m ml_service.training.calibrate \
    		--model $(DATASET_RUN_ID) \
    		$(NO_UPLOAD)

    # Full pipeline: dataset → train → calibrate → artifact already uploaded by calibrate
    train-and-publish:
    	$(MAKE) train DATASET_RUN_ID=$(DATASET_RUN_ID)
    	$(MAKE) calibrate DATASET_RUN_ID=$(DATASET_RUN_ID)
    ```

- [ ] **Task 8: Validation gates** (all ACs)
  - [ ] 8.1 From `packages/ml-service/`: `uv run mypy ml_service tests` — 0 errors (mypy-strict).
  - [ ] 8.2 From `packages/ml-service/`: `uv run ruff check .` — 0 errors.
  - [ ] 8.3 From `packages/ml-service/`: `uv run black --check .` — 0 formatting issues.
  - [ ] 8.4 From `packages/ml-service/`: `uv run pytest` — all tests pass, including integration test.
  - [ ] 8.5 Verify schema.ts compiles: from repo root, `npx tsc --noEmit` — 0 errors.

## Dev Notes

### Key invariant: test split must match training

The calibrate script must reconstruct the same test split that was used in training. Use the same cutoff constant:

```python
_TRAIN_CUTOFF = date(2024, 1, 1)
```

Load the full dataset Parquet (same `dataset_run_id` that training used — read it from the metadata JSON: `metadata["training_config"]["dataset_manifest_reference"]` is the `dataset_run_id`). Then filter for `event_date >= _TRAIN_CUTOFF` to get the test set.

The metadata JSON (at `predictor-<run-id>.metadata.json`) has `training_config.train_cutoff` as a date string — use that instead of the hardcoded constant to be fully faithful to whatever cutoff was used.

### Loading the artifact

The artifact is at `<ml_model_artifact_dir>/predictor-<run-id>.joblib`. Read `ml_model_artifact_dir` from `get_settings()`. For `--no-upload` runs during testing, this path still needs to exist (the calibrate script is not responsible for training).

```python
from pathlib import Path
import joblib

def _load_artifact(run_id: str, artifact_dir: str) -> tuple[Any, Path]:
    path = Path(artifact_dir) / f"predictor-{run_id}.joblib"
    if not path.exists():
        raise FileNotFoundError(f"Artifact not found: {path}")
    model = joblib.load(path)
    return model, path
```

### Calibration bins — fixed 10pp width, not quantile

Unlike `calibration_curve(strategy="quantile")` used in train.py's reliability diagram, the calibrate script uses **fixed-width bins** (0.0–0.1, 0.1–0.2, …, 0.9–1.0). This matches the AC ("10 bins of 10pp width") and makes the rows predictable for the API consumer.

```python
_BINS = [(i / 10, (i + 1) / 10) for i in range(10)]

for bin_min, bin_max in _BINS:
    mask = (y_prob >= bin_min) & (y_prob < bin_max)
    # special-case last bin to include 1.0
    if bin_max == 1.0:
        mask = (y_prob >= bin_min) & (y_prob <= bin_max)
    n = int(mask.sum())
    if n == 0:
        continue
    rows.append(CalibrationRow(
        ...
        bin_min=bin_min,
        bin_max=bin_max,
        predicted_mean=float(y_prob[mask].mean()),
        realized_rate=float(y_true[mask].mean()),
        sample_size=n,
    ))
```

### Per-bucket computation

The AC says "per (weight_class × gender) bucket." This means:
- For each unique (weight_class, gender) pair in the test set:
  - Extract `y_prob` and `y_true` for that subset
  - Apply the 10-bin computation above

So total rows written = (number of unique weight_class × gender combos) × (number of non-empty bins per combo). A fight with weight_class="Welterweight" gets gender="men"; "Women's Strawweight" gets gender="women".

### CalibratedClassifierCV with cv="prefit"

`cv="prefit"` tells sklearn that `estimator` is already fitted and only the calibration wrapper needs fitting:

```python
from sklearn.calibration import CalibratedClassifierCV

calibrated = CalibratedClassifierCV(
    estimator=model,   # the XGBClassifier already fitted
    method="isotonic", # or "sigmoid" for Platt
    cv="prefit",
)
calibrated.fit(X_train, y_train)  # fits only the calibration layer
```

The calibrated model's `predict_proba()` returns adjusted probabilities. After calibration, joblib-dump the `calibrated` object (not the raw model). Story 4.3.d will `joblib.load()` this and call `predict_proba()` — the interface is the same.

### Overwriting the storage artifact

After calibration adjustment, overwrite the Storage artifact with the calibrated model:

```python
def _upload_to_storage(artifact_path: Path, run_id: str, bucket: str) -> None:
    db = get_db()
    storage_path = f"predictor-{run_id}.joblib"
    with artifact_path.open("rb") as f:
        db.storage.from_(bucket).upload(
            path=storage_path,
            file=f,
            file_options={"content-type": "application/octet-stream", "upsert": "true"},
        )
```

The `upsert: "true"` allows overwriting the file from Story 4.3.b. Story 4.3.d will then load this calibrated artifact.

### Drizzle schema conventions

- `model_calibration` is a system/operational table (ML output), NOT a fact table — no `league_id` or `data_source`, same as `ingestRuns`, `predictions`.
- `baseColumns` from schema.ts provides `id` (uuid PK via `gen_random_uuid()`), `createdAt` (maps to `created_at`), `updatedAt` (maps to `updated_at`).
- Do NOT add `factColumns` — those are for external-provenance data only.
- The `created_at` AC column is provided by `baseColumns.createdAt`. Do not add a duplicate.

### Migration authoring rules (CRITICAL)

- **Triggers are hand-authored only** — do NOT run `drizzle-kit generate` or `drizzle-kit migrate`. Write the SQL manually.
- The `set_updated_at()` function exists from migration 0001 — do not recreate it.
- Use `--> statement-breakpoint` between statements (Drizzle convention).
- RLS pattern: `ENABLE ROW LEVEL SECURITY` then `CREATE POLICY ... FOR SELECT USING (true)`. ML service writes via `service_role` (bypasses RLS), so no write policy needed.
- Next migration filename: `0009_model_calibration.sql` (continuing sequence after 0008).
- Journal `idx` must be 9 (continuing sequence). The `when` field should be the current Unix timestamp in milliseconds.

### Calibration report section appended to training report

```markdown
## Calibration Report

Method: isotonic (applied)   ← or "none (no adjustment needed)"

### Before Calibration

| Weight Class | Gender | Bin | Predicted Mean | Realized Rate | Deviation | N |
|---|---|---|---|---|---|---|
| Welterweight | men | 0.50–0.60 | 0.543 | 0.612 | +0.069 | 48 |
...

### After Calibration

| Weight Class | Gender | Bin | Predicted Mean | Realized Rate | Deviation | N |
|---|---|---|---|---|---|---|
| Welterweight | men | 0.50–0.60 | 0.601 | 0.612 | +0.011 | 48 |
...
```

Append to the existing report file — do NOT overwrite. Use `Path.open("a")` (append mode).

### mypy-strict compliance

- `from __future__ import annotations` in calibrate.py
- `CalibrationRow` dataclass: all fields typed explicitly
- `Any` for the loaded model (sklearn/XGBoost base type is complex — use `Any` with a comment)
- `npt.NDArray[np.float64]` for numpy arrays; `npt.NDArray[np.intp]` for boolean mask if needed
- `CalibratedClassifierCV` return type can be annotated as `CalibratedClassifierCV` directly (sklearn stubs exist via `scikit-learn` package)
- `get_db()` returns the supabase client; use `# type: ignore[union-attr]` on storage calls as needed (mypy override for supabase.* already suppresses import errors)

### supabase-py table write pattern

```python
from ml_service.db import get_db

db = get_db()
result = db.table("model_calibration").insert(payload).execute()
# payload is list[dict[str, Any]]
```

This uses the Supabase REST client, same as ingest/db.py. No Drizzle ORM in the Python ML service — only the TypeScript web layer uses Drizzle.

### UV command prefix

All `uv run` commands require `UV_LINK_MODE=copy` on this machine (OneDrive cache hardlink restriction). The Makefile should document this if run locally; CI sets it via env var.

### References

- [Source: epics.md#Story-4.3.c] — acceptance criteria
- [Source: packages/ml-service/ml_service/training/train.py] — `_infer_gender`, `_serialize_artifact`, `_upload_to_storage` patterns to follow
- [Source: packages/ml-service/ml_service/training/build_dataset.py] — Parquet format and manifest schema
- [Source: packages/ml-service/ml_service/config.py] — Settings fields
- [Source: packages/ml-service/ml_service/db.py] — `get_db()` pattern
- [Source: app/lib/db/schema.ts lines 162–241] — operational table conventions
- [Source: supabase/migrations/0008_predictions_triggers_rls.sql] — trigger + RLS pattern

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

None — all gates passed after two mypy tweaks and a `cv="prefit"` compat fix for sklearn 1.9.

### Completion Notes List

- sklearn 1.9.1 removed `CalibratedClassifierCV(cv="prefit")`. Replaced with a `CalibratedPredictor` dataclass that wraps the base model + a 1-D `IsotonicRegression`/`LogisticRegression` calibration layer fit on the raw predicted probabilities. This satisfies the AC (Platt/isotonic fit on test set, model re-serialized) with no API deprecation.
- `model_calibration` table uses `baseColumns` which provides `created_at` (Drizzle: `createdAt`) — no separate column needed.
- uv commands require `UV_LINK_MODE=copy` on this machine due to OneDrive hardlink restriction.
- Calibration layer is fit on the test set per AC wording ("fit on the test set").

### File List

- `packages/ml-service/ml_service/training/calibrate.py` (new)
- `packages/ml-service/tests/test_calibrate.py` (new)
- `packages/ml-service/Makefile` (updated — added `calibrate` and `train-and-publish` targets)
- `app/lib/db/schema.ts` (updated — added `modelCalibration` table)
- `supabase/migrations/0009_model_calibration.sql` (new)
- `supabase/migrations/meta/_journal.json` (updated — appended migration entry)

### Change Log

- Story created (2026-09-19)
- Implementation complete and all gates passed (2026-09-19): ruff ✓, black ✓, mypy-strict ✓, pytest 75/75 ✓, tsc ✓
