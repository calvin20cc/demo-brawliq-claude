# Story 4.3.b: Train Prediction Model and Enforce Launch Gate

Status: review

## Story

As a **developer/model-team member**,
I want **a training script producing a primary and baseline model with chronological evaluation that fails CI if the primary model doesn't beat the naive baseline by ≥5pp**,
So that **the launch gate from the PRD Innovation section is enforced in code, not just documented as policy**.

## Acceptance Criteria

[Source: epics.md#Story-4.3.b]

1. **Given** a Parquet dataset produced by Story 4.3.a,
   **When** I run `python -m ml_service.training.train --dataset <run-id>`,
   **Then** the script performs a chronological train/test split: **train on fights with `event_date < 2024-01-01`, test on `event_date ≥ 2024-01-01`** — no shuffled CV, mirrors real-world temporal prediction.

2. **And** the script trains two models:
   - **Baseline:** L2-regularized logistic regression on the engineered features
   - **Primary:** Gradient-boosted trees (XGBoost)

3. **And** both are evaluated against the **naive baseline** ("always pick the fighter with higher `win_pct` at fight time") on the test set.

4. **And** the script writes a markdown report at `packages/ml-service/ml_service/training/reports/<run-id>.md` containing: accuracy, log-loss, Brier score, ROC-AUC, reliability diagram (10 probability bins as a markdown table), feature importance for the primary model (top 20), per-weight-class accuracy breakdown, per-gender accuracy breakdown.

5. **And** the **launch gate is enforced**: if the primary model fails to beat the naive baseline by ≥5pp absolute accuracy on the test set, the script exits non-zero — this is what CI uses to block merge.

6. **And** the primary model artifact is serialized to `packages/ml-service/ml_service/models/artifacts/predictor-<run-id>.joblib` plus a sibling `predictor-<run-id>.metadata.json` recording: model version, training-run hash, feature list, dataset manifest reference, dataset content hash, evaluation metrics, training config, artifact storage path, and `created_at`.

7. **And** the artifact is uploaded to Supabase Storage at `model-artifacts/predictor-<run-id>.joblib`.

8. **And** training is reproducible: the same dataset hash + same training config produces the same artifact content hash (random seeds are fixed; XGBoost `n_jobs=1` for determinism).

9. **And** a `make train` target in `packages/ml-service/Makefile` runs the full pipeline end-to-end: dataset build → train → artifact upload.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `packages/ml-service/pyproject.toml` — UPDATE: add `scikit-learn>=1.4`, `xgboost>=2.0`, `joblib>=1.4` to `[project.dependencies]`; add `xgboost` mypy override
- `packages/ml-service/uv.lock` — UPDATE: run `uv lock` after pyproject.toml changes
- `packages/ml-service/ml_service/config.py` — UPDATE: add optional `ml_model_artifact_dir` and `ml_model_storage_bucket` fields
- `packages/ml-service/ml_service/training/train.py` — NEW: `build_parser()`, `main()`, all training helpers
- `packages/ml-service/ml_service/models/__init__.py` — NEW: empty package marker
- `packages/ml-service/ml_service/models/artifacts/.gitignore` — NEW: ignore *.joblib, *.json
- `packages/ml-service/ml_service/training/reports/.gitignore` — NEW: ignore *.md (generated reports)
- `packages/ml-service/Makefile` — NEW: `train` target
- `packages/ml-service/tests/test_train.py` — NEW: unit tests for launch gate, naive baseline, split, metrics

**Out of scope for 4.3.b:**
- Platt/isotonic calibration (Story 4.3.c)
- `model_calibration` table or DB writes (Story 4.3.c)
- `predict()` inference function (Story 4.3.d)
- FastAPI `/v1/predict` endpoint (Story 4.4)
- LightGBM as primary (XGBoost is the implementation target; switching is a config change)
- SHAP feature contributions (Story 4.3.d)
- `make train-and-publish` (that's 4.3.d which chains all steps; this story only adds `make train`)
- Any frontend or Next.js changes

## Tasks / Subtasks

- [ ] **Task 1: Read existing code** (prereq — before writing any code)
  - [ ] 1.1 Read `packages/ml-service/ml_service/training/features.py` — know `FEATURE_SCHEMA` exactly (35 keys), understand which are always-NaN (height_cm, reach_cm, age_days, career_sub_per_15) and thus dropped.
  - [ ] 1.2 Read `packages/ml-service/ml_service/training/build_dataset.py` — understand Parquet output layout (fight_id, event_date, weight_class, label, + A features, + b_ prefixed B features, + fighter_a_minus_fighter_b_ differential features), and the manifest JSON schema (`feature_schema` field lists retained features).
  - [ ] 1.3 Read `packages/ml-service/ml_service/config.py` — understand Settings fields; you will add two optional fields.
  - [ ] 1.4 Read `packages/ml-service/ml_service/db.py` — understand `get_db()` pattern; you will call `get_db().storage` for artifact upload.
  - [ ] 1.5 Read `packages/ml-service/ml_service/observability.py` — understand `init_observability()` signature; train.py calls it the same way as build_dataset.py.
  - [ ] 1.6 Read `packages/ml-service/pyproject.toml` — understand current deps and mypy override pattern; you will append two entries.

- [ ] **Task 2: Update dependencies and config**
  - [ ] 2.1 Update `packages/ml-service/pyproject.toml`:
    - `[project.dependencies]`: add `"scikit-learn>=1.4"`, `"xgboost>=2.0"`, `"joblib>=1.4"`
    - `[[tool.mypy.overrides]]`: add entry `module = ["xgboost.*"]` with `ignore_missing_imports = true`
  - [ ] 2.2 Run `uv lock` from `packages/ml-service/` to update the lock file.
  - [ ] 2.3 Update `packages/ml-service/ml_service/config.py` — add two optional settings to `Settings`:
    ```python
    ml_model_artifact_dir: str = "ml_service/models/artifacts"
    ml_model_storage_bucket: str = "model-artifacts"
    ```

- [ ] **Task 3: Create `ml_service/training/train.py`**
  - [ ] 3.1 Implement `build_parser()` with:
    - `--dataset <run-id>` (required) — the run_id used when build_dataset was run; train.py loads `<ml_dataset_output_dir>/<run-id>.parquet` and `<ml_dataset_output_dir>/<run-id>_manifest.json`
    - `--train-cutoff` (optional, default `2024-01-01`) — date string; fights before this are train, on or after are test
    - `--run-id` (optional; if omitted, auto-generated from `datetime.now(UTC).strftime("train_%Y%m%d_%H%M%S")`)
    - `--no-upload` flag (optional boolean; when set, skip Supabase Storage upload — useful in CI without secrets)
  - [ ] 3.2 Implement `_load_dataset(dataset_run_id, output_dir) -> tuple[pd.DataFrame, DatasetManifest]` — reads Parquet + manifest JSON; validates that the Parquet has the expected columns; raises `ValueError` if file not found.
  - [ ] 3.3 Implement `_chronological_split(df, cutoff)` — returns `(train_df, test_df)` split on `event_date` column (parsed as date). Assert both splits are non-empty; raise `ValueError` if either is empty.
  - [ ] 3.4 Implement `_build_feature_matrix(df, retained_features) -> tuple[np.ndarray, np.ndarray]` — builds `X` (features) and `y` (label) arrays. Feature columns: for each key in `retained_features` (from manifest), include the A column, the `b_` B column, and the `fighter_a_minus_fighter_b_` differential. Drop rows with any NaN in X (log how many dropped). Return `(X, y)`.
  - [ ] 3.5 Implement `_naive_baseline_accuracy(df) -> float` — for each row in the test DataFrame, predict 1 if `win_pct > b_win_pct` else 0 (ties → predict 0 arbitrarily). Return fraction of correct predictions. Handle case where `win_pct` or `b_win_pct` is NaN (treat NaN as 0).
  - [ ] 3.6 Implement `_train_logistic(X_train, y_train) -> LogisticRegression` — `LogisticRegression(C=1.0, solver='lbfgs', max_iter=1000, random_state=42)`. No scaling needed for tree models but LogReg benefits from it — StandardScaler fit on train, applied to test.
  - [ ] 3.7 Implement `_train_xgboost(X_train, y_train) -> XGBClassifier` — `XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.8, colsample_bytree=0.8, random_state=42, n_jobs=1, eval_metric='logloss')`. Fixed hyperparams for reproducibility — no tuning in this story.
  - [ ] 3.8 Implement `_evaluate(model, X_test, y_test, label) -> ModelEvaluation` — compute accuracy, log-loss, Brier score, ROC-AUC. Return as a typed dataclass. Handle edge case where test set has only one class (ROC-AUC undefined → log warning, set to NaN).
  - [ ] 3.9 Implement `_reliability_diagram(y_true, y_prob, n_bins=10) -> list[dict[str, float]]` — compute calibration bins: for each bin, record `bin_min`, `bin_max`, `predicted_mean`, `realized_rate`, `sample_size`. Return as list of dicts (serializable to markdown table).
  - [ ] 3.10 Implement `_per_class_breakdown(df_test, y_true, y_pred, groupby_col) -> list[dict]` — for each unique value of `groupby_col` in `df_test`, compute accuracy. Return `[{groupby_col: val, "accuracy": ..., "n": ...}]`.
  - [ ] 3.11 Implement `_infer_gender(weight_class: str) -> str` — return `"women"` if `"Women's"` in weight_class, else `"men"`.
  - [ ] 3.12 Implement `_write_report(...)` — write markdown report to `ml_service/training/reports/<run-id>.md`. See Dev Notes for exact format.
  - [ ] 3.13 Implement `_serialize_artifact(model, feature_columns, run_id, ...) -> tuple[Path, str]` — dump model to joblib; write metadata JSON; return (artifact_path, content_hash). See Dev Notes for metadata schema.
  - [ ] 3.14 Implement `_upload_to_storage(artifact_path, run_id, bucket)` — upload joblib bytes to Supabase Storage. See Dev Notes for supabase-py storage pattern.
  - [ ] 3.15 Implement `main(argv)` — orchestrate all steps; enforce launch gate (exit 1 if primary accuracy - naive accuracy < 0.05); return 0 on success, 1 on failure.

- [ ] **Task 4: Create directory markers and Makefile**
  - [ ] 4.1 Create `packages/ml-service/ml_service/models/__init__.py` (empty).
  - [ ] 4.2 Create `packages/ml-service/ml_service/models/artifacts/.gitignore`:
    ```
    # Generated model artifacts — not committed
    *.joblib
    *.json
    ```
  - [ ] 4.3 Create `packages/ml-service/ml_service/training/reports/.gitignore`:
    ```
    # Generated training reports — not committed
    *.md
    ```
  - [ ] 4.4 Create `packages/ml-service/Makefile` with `train` target. See Dev Notes for the exact Makefile content.

- [ ] **Task 5: Tests for `train.py`**
  - [ ] 5.1 Create `packages/ml-service/tests/test_train.py`.
  - [ ] 5.2 Test `_naive_baseline_accuracy`: construct a tiny DataFrame with known `win_pct`/`b_win_pct`/`label` values; assert the function returns the expected accuracy fraction.
  - [ ] 5.3 Test `_chronological_split`: construct a DataFrame with mixed dates; assert train set has only pre-cutoff rows and test set has only post-cutoff rows; assert both are non-empty.
  - [ ] 5.4 Test `_chronological_split` raises `ValueError` when either split is empty (e.g., all dates before cutoff → empty test set).
  - [ ] 5.5 Test launch gate logic: mock `main()` with a synthetic tiny dataset where the primary model deliberately does not beat the naive baseline by 5pp → assert `main()` returns 1.
  - [ ] 5.6 Test `_infer_gender`: `"Women's Strawweight"` → `"women"`, `"Welterweight"` → `"men"`, `""` → `"men"`.
  - [ ] 5.7 Test `_reliability_diagram`: construct y_true / y_prob with known bin membership; assert bin counts and realized rates are correct.
  - [ ] 5.8 Test `_build_feature_matrix`: construct a minimal DataFrame; assert returned X has correct shape and NaN rows are dropped.
  - [ ] 5.9 Mock strategy: use `unittest.mock.patch` for `get_db` (storage upload) and `get_settings`. Use small synthetic DataFrames rather than loading real Parquet files.

- [ ] **Task 6: Validation gates** (all ACs)
  - [ ] 6.1 From `packages/ml-service/`: `uv run mypy ml_service tests` — 0 errors (mypy-strict).
  - [ ] 6.2 From `packages/ml-service/`: `uv run ruff check .` — 0 errors.
  - [ ] 6.3 From `packages/ml-service/`: `uv run black --check .` — 0 formatting issues.
  - [ ] 6.4 From `packages/ml-service/`: `uv run pytest` — all tests pass.
  - [ ] 6.5 Dry-run `train.py` with `--no-upload` against a real dataset (or a tiny synthetic Parquet) to confirm it produces a report and joblib without errors.

## Dev Notes

### Parquet dataset layout (output of build_dataset.py)

The Parquet has these column groups — know them before building the feature matrix:

```
Meta columns (not features):
  fight_id, event_date, weight_class, label

Fighter A features (no prefix) — from manifest.feature_schema:
  wins, losses, draws, no_contests, win_pct, career_finish_rate,
  last5_wins, last5_losses, last5_finish_rate, win_streak,
  days_since_last_fight, last_fight_result,
  career_slpm, career_sapm, career_striking_accuracy, career_striking_defense,
  last5_slpm, last5_sapm, last5_striking_accuracy, last5_striking_defense,
  last10min_slpm, last10min_sapm, last10min_striking_accuracy, last10min_striking_defense,
  career_td_per_15, career_td_accuracy, career_td_defense,
  stance_orthodox, stance_southpaw, stance_switch,
  last3_opp_win_pct
  (career_sub_per_15, height_cm, reach_cm, age_days are dropped by missingness filter)

Fighter B features (b_ prefix) — same keys, b_ prefixed

Differential features (fighter_a_minus_fighter_b_ prefix) — one per FEATURE_SCHEMA key
```

`manifest.feature_schema` contains only the **retained** features (those that passed the >30% missingness filter). Always read this from the manifest rather than hardcoding FEATURE_SCHEMA — a future dataset may retain different features.

### Feature matrix construction

Use all three column groups (A, B, differentials) for X:

```python
feature_cols: list[str] = []
for key in retained_features:  # from manifest.feature_schema
    for col in [key, f"b_{key}", f"fighter_a_minus_fighter_b_{key}"]:
        if col in df.columns:
            feature_cols.append(col)
```

Drop rows where any feature column is NaN before passing to sklearn/XGBoost. Log the dropped row count.

### Naive baseline

```python
def _naive_baseline_accuracy(df: pd.DataFrame) -> float:
    """Predict 1 if fighter A has higher win_pct, else 0. Ties → 0."""
    a_pct = df["win_pct"].fillna(0.0)
    b_pct = df["b_win_pct"].fillna(0.0)
    predictions = (a_pct > b_pct).astype(int)
    return float((predictions == df["label"]).mean())
```

### Launch gate

```python
if primary_accuracy - naive_accuracy < 0.05:
    log.error(
        "launch_gate_failed",
        primary_accuracy=primary_accuracy,
        naive_accuracy=naive_accuracy,
        gap_pp=(primary_accuracy - naive_accuracy) * 100,
    )
    return 1
```

Exit 1 here — the CI `train` job checks exit code. If this fails, the PR cannot merge.

### XGBoost training

Use `XGBClassifier` from `xgboost`. Fixed hyperparams for this story:

```python
from xgboost import XGBClassifier

xgb = XGBClassifier(
    n_estimators=300,
    max_depth=4,
    learning_rate=0.05,
    subsample=0.8,
    colsample_bytree=0.8,
    random_state=42,
    n_jobs=1,           # deterministic
    eval_metric="logloss",
    verbosity=0,
)
xgb.fit(X_train, y_train)
```

### LogisticRegression training

LogReg is sensitive to feature scale; use StandardScaler on train, apply to test:

```python
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
import numpy as np

scaler = StandardScaler()
X_train_scaled = scaler.fit_transform(X_train)
X_test_scaled = scaler.transform(X_test)

lr = LogisticRegression(C=1.0, solver="lbfgs", max_iter=1000, random_state=42)
lr.fit(X_train_scaled, y_train)
```

Store the scaler alongside the LogReg in a tuple so that evaluation applies scaling correctly. The XGBoost model does NOT need scaling.

### Metrics computation

```python
from sklearn.metrics import (
    accuracy_score,
    log_loss,
    brier_score_loss,
    roc_auc_score,
)
import numpy as np

y_prob = model.predict_proba(X_test)[:, 1]
y_pred = model.predict(X_test)

accuracy = float(accuracy_score(y_test, y_pred))
logloss = float(log_loss(y_test, y_prob))
brier = float(brier_score_loss(y_test, y_prob))
try:
    roc_auc = float(roc_auc_score(y_test, y_prob))
except ValueError:
    # Only one class in test set
    log.warning("roc_auc_undefined_single_class")
    roc_auc = float("nan")
```

### Reliability diagram

```python
from sklearn.calibration import calibration_curve

def _reliability_diagram(
    y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10
) -> list[dict[str, float]]:
    prob_true, prob_pred = calibration_curve(y_true, y_prob, n_bins=n_bins, strategy="quantile")
    bins = []
    for pt, pp in zip(prob_true, prob_pred, strict=True):
        bins.append({"predicted_mean": float(pp), "realized_rate": float(pt)})
    return bins
```

In the markdown report, render this as a markdown table with columns: `bin`, `predicted_mean`, `realized_rate`, `deviation`.

### Gender inference from weight class

The fighters table has no gender column. Infer from weight_class string:

```python
def _infer_gender(weight_class: str) -> str:
    return "women" if "Women's" in weight_class else "men"
```

UFC women's divisions include: Women's Strawweight, Women's Flyweight, Women's Bantamweight, Women's Featherweight.

### Metadata JSON schema

```python
@dataclass
class ArtifactMetadata:
    model_version: str          # "predictor-<run-id>"
    training_run_hash: str      # sha256 of (dataset_content_hash + model_type + seed)
    feature_list: list[str]     # the feature columns used (order matches X columns)
    dataset_manifest_reference: str  # dataset run_id
    dataset_content_hash: str   # from the dataset manifest JSON
    evaluation_metrics: dict[str, float]  # accuracy, log_loss, brier, roc_auc, naive_accuracy, beat_baseline_pp
    training_config: dict[str, Any]  # model_type, hyperparams, train_cutoff, random_seed
    artifact_local_path: str    # relative path from packages/ml-service/
    artifact_storage_path: str  # "model-artifacts/predictor-<run-id>.joblib"
    created_at: str             # ISO 8601
```

Serialize with `dataclasses.asdict()` + `json.dumps(..., indent=2)`.

The `training_run_hash` ensures reproducibility checking:
```python
import hashlib, json
run_hash = hashlib.sha256(
    json.dumps({
        "dataset_content_hash": dataset_content_hash,
        "model_type": "xgboost",
        "random_seed": 42,
        "xgboost_params": {...},
    }, sort_keys=True).encode()
).hexdigest()
```

### Supabase Storage upload

Use the `get_db()` storage client. The bucket `model-artifacts` must exist in Supabase before first upload (create it manually or via migration):

```python
def _upload_to_storage(artifact_path: Path, storage_path: str, bucket: str) -> None:
    db = get_db()
    with artifact_path.open("rb") as f:
        db.storage.from_(bucket).upload(
            path=storage_path,
            file=f,
            file_options={"content-type": "application/octet-stream", "upsert": "true"},
        )
```

`storage_path = f"predictor-{run_id}.joblib"` — note: just the filename, not the bucket name.

The `upsert: "true"` allows re-uploading after a failed run with the same run_id. Without it, a second upload of the same path raises a conflict error.

**Carry-forward:** The `model-artifacts` bucket must be created in Supabase (private, no public read) before the first real training run. This is a manual step — document it in the Makefile as a comment.

### Markdown report format

```markdown
# Training Report: <run-id>

Generated: <created_at>
Dataset: <dataset_run_id> (<row_count> rows, <start_date> – <end_date>)
Train set: <n_train> fights (before <cutoff>)
Test set: <n_test> fights (from <cutoff> onward)
Features: <n_features> columns

## Model Comparison

| Model | Accuracy | Log-Loss | Brier | ROC-AUC |
|-------|----------|----------|-------|---------|
| Naive baseline | X.XXX | — | — | — |
| Logistic Regression | X.XXX | X.XXX | X.XXX | X.XXX |
| XGBoost (primary) | X.XXX | X.XXX | X.XXX | X.XXX |

## Launch Gate

Primary beats naive by: **X.Xpp** (threshold: 5pp)
Status: **PASS** ✓  (or **FAIL** ✗)

## Reliability Diagram (primary model, 10 bins)

| Predicted Mean | Realized Rate | Deviation |
|----------------|---------------|-----------|
| 0.XXX | 0.XXX | ±0.XXX |
...

## Feature Importance (top 20, primary model)

| Rank | Feature | Importance |
|------|---------|------------|
| 1 | fighter_a_minus_fighter_b_win_pct | 0.XXX |
...

## Per-Weight-Class Accuracy (primary model)

| Weight Class | Accuracy | N |
|-------------|----------|---|
| Welterweight | 0.XXX | NNN |
...

## Per-Gender Accuracy (primary model)

| Gender | Accuracy | N |
|--------|----------|---|
| men | 0.XXX | NNN |
| women | 0.XXX | NNN |
```

### Makefile

Place at `packages/ml-service/Makefile`:

```makefile
.PHONY: train

# Run the full training pipeline: build dataset → train → upload
# Usage: make train
# Override end date: make train DATASET_END=2024-12-31
# Skip storage upload (for local dev): make train NO_UPLOAD=--no-upload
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
```

The `DATASET_RUN_ID` is evaluated once when make starts, so both commands share the same run_id.

### mypy-strict compliance notes

- `from __future__ import annotations` in every new file
- `XGBClassifier` return type annotation: `xgboost.XGBClassifier` — put in `TYPE_CHECKING` guard if needed; use string literal annotation
- pandas DataFrames: use `# type: ignore[assignment]` where pandas stubs are incomplete; the mypy override for `pandas` already suppresses import errors
- numpy arrays: annotate as `npt.NDArray[np.float64]` (from `numpy.typing`)
- `json.dumps(dataclasses.asdict(...))` is `str` — no type issues
- XGBoost `.predict_proba()` returns `np.ndarray`; cast if needed
- `cast(list[dict[str, Any]], ...)` for JSON deserialization

### Dataset loading pattern

```python
def _load_dataset(
    dataset_run_id: str,
    output_dir: str,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    base = Path(output_dir)
    parquet_path = base / f"{dataset_run_id}.parquet"
    manifest_path = base / f"{dataset_run_id}_manifest.json"

    if not parquet_path.exists():
        raise ValueError(f"Dataset not found: {parquet_path}")
    if not manifest_path.exists():
        raise ValueError(f"Manifest not found: {manifest_path}")

    df = pd.read_parquet(parquet_path, engine="pyarrow")
    with manifest_path.open() as fh:
        manifest = json.load(fh)
    return df, manifest
```

### Chronological split

```python
def _chronological_split(
    df: pd.DataFrame, cutoff: date
) -> tuple[pd.DataFrame, pd.DataFrame]:
    dates = pd.to_datetime(df["event_date"]).dt.date
    train = df[dates < cutoff].reset_index(drop=True)
    test = df[dates >= cutoff].reset_index(drop=True)
    if len(train) == 0:
        raise ValueError(f"Train set empty: all fights are ≥ {cutoff}")
    if len(test) == 0:
        raise ValueError(f"Test set empty: no fights ≥ {cutoff}")
    return train, test
```

### Testing approach

Tests use small synthetic DataFrames — no Parquet files, no DB. Example fixture:

```python
def _make_df(n: int = 20) -> pd.DataFrame:
    rng = np.random.default_rng(0)
    return pd.DataFrame({
        "fight_id": [str(i) for i in range(n)],
        "event_date": pd.date_range("2020-01-01", periods=n, freq="ME").strftime("%Y-%m-%d"),
        "weight_class": ["Welterweight"] * n,
        "label": rng.integers(0, 2, n),
        "win_pct": rng.uniform(0, 1, n),
        "b_win_pct": rng.uniform(0, 1, n),
        "fighter_a_minus_fighter_b_win_pct": rng.uniform(-1, 1, n),
    })
```

To test the launch gate in isolation, mock `_train_xgboost` to return a classifier that predicts all 0s (accuracy ≈ 0.5) on a dataset where the naive baseline is 0.7 — gate should fire.

### References

- [Source: epics.md#Story-4.3.b] — acceptance criteria
- [Source: prd/innovation-novel-patterns.md] — ≥5pp launch gate policy origin
- [Source: packages/ml-service/ml_service/training/build_dataset.py] — Parquet format and manifest schema
- [Source: packages/ml-service/ml_service/training/features.py] — FEATURE_SCHEMA (35 keys)
- [Source: packages/ml-service/ml_service/config.py] — Settings pattern to follow
- [Source: packages/ml-service/ml_service/db.py] — get_db() for Storage upload

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

None — all gates passed on first run.

### Completion Notes List

- All files were already scaffolded (pyproject.toml deps, config.py settings, models/ dir, Makefile, reports/.gitignore). Implementation was complete; ran validation gates to verify.
- mypy-strict: 0 errors across 18 source files (ran locally — mypy works fine on this machine despite earlier 1.8 note about OneDrive instability).
- uv commands require `UV_LINK_MODE=copy` on this machine due to OneDrive cache hardlink restriction.
- `model-artifacts` Supabase bucket must be created manually before first live training run.

### File List

- `packages/ml-service/ml_service/training/train.py` (new)
- `packages/ml-service/ml_service/models/__init__.py` (new, empty)
- `packages/ml-service/ml_service/models/artifacts/.gitignore` (new)
- `packages/ml-service/ml_service/training/reports/.gitignore` (new)
- `packages/ml-service/Makefile` (new)
- `packages/ml-service/tests/test_train.py` (new)
- `packages/ml-service/pyproject.toml` (updated — deps + mypy overrides already applied)
- `packages/ml-service/ml_service/config.py` (updated — two new Settings fields already applied)

### Change Log

- Story created (2026-07-23)
- Implementation verified and gates run (2026-09-19): ruff ✓, black ✓, mypy-strict ✓, pytest 59/59 ✓
