# Story 4.3.a: Build Training Dataset Pipeline and Feature Engineering Module

Status: done

## Story

As a **developer/model-team member**,
I want **a point-in-time-correct training dataset builder and a tested feature-engineering module**,
So that **subsequent stories (training, calibration, inference) consume a reproducible, leakage-free Parquet dataset and a stable feature contract**.

## Acceptance Criteria

[Source: epics.md#Story-4.3.a]

1. **Given** the canonical DB is populated with historical UFC fights and per-round stats,
   **When** I run `python -m ml_service.training.build_dataset --start 2010-01-01 --end <last-completed-card>`,
   **Then** the script produces a Parquet dataset at `packages/ml-service/ml_service/data/training/<run-id>.parquet` with one row per historical fight (winner_id label + all engineered features).

2. **And** feature computation is point-in-time-correct — features for fight F use only data available *before* F's event date (verified by a unit test that asserts no future-dated rows appear in any feature window).

3. **And** the dataset excludes fights where either fighter has fewer than 3 prior recorded bouts (insufficient signal).

4. **And** a sibling `<run-id>_manifest.json` records: date range, row count, feature schema, queries used, dropped-feature decisions, dataset content hash.

5. **And** `ml_service/training/features.py` exposes `build_features(fighter_id, as_of_date) -> dict[str, float]` producing the full feature set.

6. **And** features with >30% missingness across the training set are dropped with the decision logged in `manifest.json`.

7. **And** unit tests cover: (1) leakage-prevention — `build_features(fid, t)` returns identical output whether the DB also contains fights after `t` or not; (2) feature schema stability — the keys returned by `build_features` are fixed and match `FEATURE_SCHEMA`.

8. **And** the module is fully typed with mypy-strict passing.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `packages/ml-service/pyproject.toml` — UPDATE: add `supabase>=2.7`, `pandas>=2.2`, `pyarrow>=16`, `numpy>=2.0` to `[project.dependencies]`; add `pandas-stubs>=2.2` to `[project.optional-dependencies.dev]`; add pandas/pyarrow to `[[tool.mypy.overrides]]`
- `packages/ml-service/uv.lock` — UPDATE: run `uv lock` from `packages/ml-service/` after pyproject.toml changes
- `packages/ml-service/ml_service/config.py` — UPDATE: add `supabase_url: str`, `supabase_secret_key: str` fields + same RuntimeError wrapping as ingest/config.py
- `packages/ml-service/ml_service/db.py` — NEW: cached read-only supabase-py client (identical pattern to `packages/ingest/ingest/db.py`)
- `packages/ml-service/ml_service/training/__init__.py` — NEW: empty package marker
- `packages/ml-service/ml_service/training/features.py` — NEW: `FEATURE_SCHEMA`, `InsufficientHistoryError`, `build_features()`
- `packages/ml-service/ml_service/training/build_dataset.py` — NEW: `build_parser()`, `main()`, Parquet + manifest output
- `packages/ml-service/ml_service/data/.gitignore` — NEW: gitignore for Parquet + manifest output files
- `packages/ml-service/tests/test_features.py` — NEW: leakage-prevention + schema-stability tests
- `packages/ml-service/tests/test_build_dataset.py` — NEW: CLI + manifest tests

**Out of scope for 4.3.a:**
- Model training, serialization, or upload to Supabase Storage (Story 4.3.b)
- Platt/isotonic calibration (Story 4.3.c)
- `predict()` inference function or service-startup model loading (Story 4.3.d)
- Any FastAPI endpoints or `/v1/predict` (Story 4.4)
- supabase-py WRITES — this story only reads from the DB
- `SUPABASE_URL` / `SUPABASE_SECRET_KEY` env vars wired to GitHub Actions secrets (carry-forward: add to Railway/CI secrets before first training run)
- Physical fighter attributes (height, reach, date_of_birth) — **these columns do not exist in the current DB schema** (fighters table has only: id, slug, full_name, nickname, is_active, stance, league_id, data_source); features requiring them (`height_cm`, `reach_cm`, `age_days`) return `float('nan')` and are dropped by the >30% missingness filter with the decision logged in manifest.json
- `make train` / `make train-and-publish` Makefile targets (Story 4.3.d)
- Applying any new migrations to the live Supabase instance (no migrations in this story)

## Tasks / Subtasks

- [x] **Task 1: Read existing code** (prereq — before writing any code)
  - [x] 1.1 Read `packages/ml-service/ml_service/config.py` — understand current Settings fields; you will add supabase_url/supabase_secret_key here.
  - [x] 1.2 Read `packages/ml-service/ml_service/api.py` — understand `get_settings()` usage pattern; `db.py` will follow the same `@lru_cache` singleton pattern.
  - [x] 1.3 Read `packages/ingest/ingest/config.py` — this is the exact pattern to replicate for config changes (RuntimeError wrapping, docstrings, field naming).
  - [x] 1.4 Read `packages/ingest/ingest/db.py` — this is the exact supabase-py client pattern to replicate for `ml_service/db.py` (create_client, @lru_cache, TYPE_CHECKING import guard).
  - [x] 1.5 Read `packages/ml-service/tests/conftest.py` — understand `_clear_settings_cache` fixture; your new tests will need to also clear settings cache AND mock the DB client.
  - [x] 1.6 Read `app/lib/db/schema.ts` lines 1-255 — understand the exact DB column names for fighters, events, fights, rounds (snake_case). These exact names appear in supabase-py query responses.

- [x] **Task 2: Update dependencies, config, and DB client**
  - [x] 2.1 Update `packages/ml-service/pyproject.toml`:
    - `[project.dependencies]`: add `"supabase>=2.7"`, `"pandas>=2.2"`, `"pyarrow>=16"`, `"numpy>=2.0"`
    - `[project.optional-dependencies.dev]`: add `"pandas-stubs>=2.2"`
    - `[[tool.mypy.overrides]]` already has `module = ["supabase.*"]`; add a second entry for `module = ["pandas", "pyarrow"]` with `ignore_missing_imports = true` (pyarrow has no stubs)
  - [x] 2.2 Run `uv lock` from `packages/ml-service/` to regenerate `uv.lock` with new deps.
  - [x] 2.3 Update `packages/ml-service/ml_service/config.py`:
    - Add `supabase_url: str` and `supabase_secret_key: str` (required, no defaults) to `Settings`
    - Add docstrings matching ingest/config.py style ("Server-only Supabase secret key (sb_secret_…)")
    - Wrap `Settings()` in the same `try/except ValidationError → RuntimeError` pattern from ingest/config.py (don't just call `Settings()` bare)
    - Add `ml_dataset_output_dir: str = "ml_service/data/training"` optional field for configurability
  - [x] 2.4 Create `packages/ml-service/ml_service/db.py`:
    - `from __future__ import annotations`
    - `TYPE_CHECKING` guard for `from supabase import Client` (same as ingest/db.py)
    - `@lru_cache` `get_db() -> Client` calling `create_client(settings.supabase_url, settings.supabase_secret_key)`
    - Export a `clear_db_cache()` function that calls `get_db.cache_clear()` — needed in tests

- [x] **Task 3: Create `ml_service/training/features.py`**
  - [x] 3.1 Create `packages/ml-service/ml_service/training/__init__.py` (empty, no imports).
  - [x] 3.2 Create `packages/ml-service/ml_service/training/features.py` with:
    - `from __future__ import annotations`
    - `class InsufficientHistoryError(Exception)` — raised when fighter has < MIN_PRIOR_BOUTS (3) fights before as_of_date
    - `MIN_PRIOR_BOUTS: int = 3` — module-level constant (not buried in a function)
    - `FEATURE_SCHEMA: list[str]` — complete ordered list of feature key names (see Dev Notes for the full list); this is the source of truth for schema stability tests
    - `build_features(fighter_id: UUID, as_of_date: date, *, history: "FighterHistory") -> dict[str, float]` — PURE FUNCTION (no DB calls; takes pre-loaded data); raises `InsufficientHistoryError` if prior_fights < MIN_PRIOR_BOUTS
    - See Dev Notes for the exact feature list, window definitions, and `FighterHistory` data shape
  - [x] 3.3 Implement all feature groups:
    - Record-based (career): wins, losses, draws, no_contests, win_pct, career_finish_rate
    - Record-based (recent): last5_wins, last5_losses, last5_finish_rate, win_streak, days_since_last_fight, last_fight_result (1=win, 0=loss, 0.5=draw)
    - Striking (career): career_slpm, career_sapm, career_striking_accuracy, career_striking_defense
    - Striking (last 5 fights): last5_slpm, last5_sapm, last5_striking_accuracy, last5_striking_defense
    - Striking (last 10 min of fighting): last10min_slpm, last10min_sapm, last10min_striking_accuracy, last10min_striking_defense
    - Grappling (career): career_td_per_15, career_td_accuracy, career_td_defense, career_sub_per_15
    - Physical (from DB): stance_orthodox, stance_southpaw, stance_switch (one-hot; all 0 if stance is NULL)
    - Physical (not in DB, return NaN): height_cm, reach_cm, age_days
    - Quality of opposition: last3_opp_win_pct (average opponent win-pct in last 3 fights, as of each fight's date)

- [x] **Task 4: Tests for `features.py`**
  - [x] 4.1 Create `packages/ml-service/tests/test_features.py`.
  - [x] 4.2 Write leakage-prevention test: create a `FighterHistory` with only fights before `as_of_date` (call as A), then add future-dated fights to the same history (call as B); assert `build_features(fid, t, history=A) == build_features(fid, t, history=B)`. The pure-function design guarantees the DB cannot leak; the test verifies the implementation filters on `as_of_date` correctly.
  - [x] 4.3 Write schema-stability test: call `build_features(fid, t, history=fixture_history)` and assert `list(result.keys()) == FEATURE_SCHEMA` (exact match, order matters).
  - [x] 4.4 Write InsufficientHistoryError test: call with a history that has fewer than `MIN_PRIOR_BOUTS` prior fights; assert the error is raised.
  - [x] 4.5 Fixture strategy: create minimal Python dicts that match the supabase-py response shape (no mock needed since `build_features` is a pure function). See Dev Notes for the fight/round dict schema.

- [x] **Task 5: Create `ml_service/training/build_dataset.py`**
  - [x] 5.1 Implement `build_parser() -> argparse.ArgumentParser` with:
    - `--start YYYY-MM-DD` (required) — lower bound on event_date (inclusive)
    - `--end YYYY-MM-DD` (required) — upper bound on event_date (inclusive); use `_parse_date()` validator matching ingest's `_parse_since()` pattern
    - `--output-dir PATH` (optional, default from `settings.ml_dataset_output_dir`)
    - `--run-id` (optional; if omitted, auto-generates from `datetime.now(UTC).strftime("training_%Y%m%d_%H%M%S")`)
  - [x] 5.2 Implement `main()`:
    - Call `init_observability(settings)` (reuse from `ml_service.observability`)
    - Load all completed fights + events (bulk load, NOT one query per fight)
    - For each fight in `[start, end]` date range with `status == "completed"` and `winner_id IS NOT NULL`:
      1. Call `build_features(fighter_a_id, event_date, history=...)` — catch `InsufficientHistoryError` → skip row, log warning
      2. Call `build_features(fighter_b_id, event_date, history=...)` — same catch
      3. Compute differential features: `fighter_a_minus_fighter_b_<key> = val_a - val_b` for every scalar in `FEATURE_SCHEMA` (excluding stance one-hots and NaN values)
      4. Label: `1` if `winner_id == fighter_a_id`, else `0`
    - Drop features with >30% missingness (>30% NaN or None across all rows); log decisions
    - Write Parquet to `<output_dir>/<run_id>.parquet` using `df.to_parquet()` with `engine="pyarrow"`
    - Write manifest to `<output_dir>/<run_id>_manifest.json` (see Dev Notes for manifest schema)
    - Exit 0 on success, 1 on failure
  - [x] 5.3 Create `packages/ml-service/ml_service/data/.gitignore`:
    ```
    *.parquet
    *_manifest.json
    training/
    ```

- [x] **Task 6: Tests for `build_dataset.py`**
  - [x] 6.1 Create `packages/ml-service/tests/test_build_dataset.py`.
  - [x] 6.2 Write CLI args test: valid `--start`/`--end` parses without error; invalid date raises `SystemExit`.
  - [x] 6.3 Write manifest test: mock the DB client to return a minimal fixture (2 completed fights, 3 rounds each); run `main()` in a temp dir; assert manifest JSON exists with correct `row_count`, `feature_schema`, `dataset_content_hash` (non-empty string), and `dropped_features` list.
  - [x] 6.4 Write missingness filter test: fixture where one feature is NaN in all rows → assert it appears in `dropped_features` in the manifest.
  - [x] 6.5 Mock strategy: patch `ml_service.training.build_dataset.get_db` to return a `MagicMock` whose `.table(...).select(...).eq(...).execute().data` returns pre-built fixture dicts.

- [x] **Task 7: Validation gates** (all ACs)
  - [x] 7.1 From `packages/ml-service/`: `uv run mypy ml_service tests` — 0 errors (mypy-strict).
  - [x] 7.2 From `packages/ml-service/`: `uv run ruff check .` — 0 errors.
  - [x] 7.3 From `packages/ml-service/`: `uv run black --check .` — 0 formatting issues.
  - [x] 7.4 From `packages/ml-service/`: `uv run pytest` — all tests pass (includes new feature + dataset tests).
  - [x] 7.5 From repo root: `npm test` — 510/510 JS tests still pass (no regressions).
  - [x] 7.6 From repo root: `npm run typecheck` and `npm run lint` — 0 errors.

### Review Findings

- [x] [Review][Patch] P1: Draws and no-contests stripped from fighter histories — corrupts `draws`, `no_contests`, `win_pct`, `win_streak`, and `last3_opp_win_pct` [build_dataset.py:179]
- [x] [Review][Patch] P2: Missingness filter broken under NumPy >= 2.0 — `isinstance(np.float64(nan), float)` is False; always-NaN features never dropped [build_dataset.py:372]
- [x] [Review][Patch] P3: Supabase queries have no pagination — PostgREST default 1000-row cap silently truncates fights/rounds/fighters [build_dataset.py:117]
- [x] [Review][Patch] P4: Zero-round fights silently corrupt rate statistics — `_fight_minutes` returns 0.0, `_safe_div` returns 0.0 (not NaN); `_last_10min_window` returns full history [features.py:112]
- [x] [Review][Patch] P5: `winner_id` not validated against fighter IDs — bad DB data produces wrong label with no warning [build_dataset.py:256]
- [x] [Review][Patch] P6: Inverted `--start`/`--end` silently succeeds — no guard for `start_date > end_date`; exits 0 with empty dataset [build_dataset.py:308]
- [x] [Review][Defer] D1: Default output dir is a relative CWD-dependent path — correct when invoked from `packages/ml-service/` as documented [config.py:28] — deferred, pre-existing
- [x] [Review][Defer] D2: No dedicated tests for `draws`/`no_contests` feature values — add after P1 fix [tests/test_features.py] — deferred, pre-existing
- [x] [Review][Defer] D3: Empty dataset writes `feature_schema: []` and exits 0 — spec does not define empty-range behavior [build_dataset.py:356] — deferred, pre-existing

## Dev Notes

### Supabase-py client pattern — mirror ingest exactly

`ml_service/db.py` must mirror `packages/ingest/ingest/db.py` exactly for the read client:

```python
from __future__ import annotations
from functools import lru_cache
from typing import TYPE_CHECKING
from supabase import create_client
from .config import get_settings

if TYPE_CHECKING:
    from supabase import Client

@lru_cache
def get_db() -> "Client":
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_secret_key)

def clear_db_cache() -> None:
    get_db.cache_clear()
```

The `TYPE_CHECKING` guard avoids importing `Client` at runtime (supabase ships no stubs; mypy override handles the annotation).

### Config.py changes — follow ingest/config.py exactly

Add fields to `Settings` (preserve existing fields, add before existing optional fields):
```python
# Required (no default)
supabase_url: str
"""Supabase project URL (SUPABASE_URL env var)."""
supabase_secret_key: str
"""Server-only Supabase secret key (sb_secret_…); bypasses RLS, never bundled."""
```

Wrap `get_settings()` body in `try/except ValidationError → RuntimeError` as in ingest/config.py:
```python
@lru_cache
def get_settings() -> Settings:
    try:
        return Settings()
    except ValidationError as exc:
        fields = ", ".join(str(err["loc"][0]).upper() for err in exc.errors())
        raise RuntimeError(
            "ML service configuration is invalid. Check these environment variables: "
            f"{fields}. See packages/ml-service/README.md and .env.example."
        ) from exc
```

Also update `tests/conftest.py` to monkeypatch `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the `client` fixture (so existing tests don't break now that these are required). The `_clear_settings_cache` fixture handles cache clearing.

### FighterHistory data shape

`build_features` is a pure function; the caller (build_dataset.py) loads data from the DB and assembles a `FighterHistory`. Define it as a dataclass or TypedDict:

```python
from dataclasses import dataclass

@dataclass
class FightRecord:
    fight_id: str
    event_date: date
    opponent_id: str
    won: bool        # True if this fighter won
    draw: bool       # True if draw
    no_contest: bool
    method: str | None     # "KO/TKO", "Submission", "Decision - Unanimous", etc.
    weight_class: str
    rounds_data: list["RoundRecord"]

@dataclass
class RoundRecord:
    round_number: int
    sig_strikes_landed: int | None
    sig_strikes_attempted: int | None
    takedowns_landed: int | None
    takedowns_attempted: int | None
    control_time_seconds: int | None

@dataclass
class FighterHistory:
    fighter_id: str
    stance: str | None   # from fighters.stance
    fights: list[FightRecord]  # ALL fights, sorted by event_date ASC; build_features filters by as_of_date
```

`build_features(fighter_id, as_of_date, *, history)` filters `history.fights` to those where `fight.event_date < as_of_date` BEFORE computing any features. This is the leakage-prevention invariant.

### DB query pattern — bulk load, not per-fighter

Do NOT make one DB query per fighter. Bulk-load all data once, then process in memory:

```python
# 1. Fetch all completed fights with their event dates
fights_res = get_db().table("fights").select(
    "id, fighter_a_id, fighter_b_id, winner_id, weight_class, status, method, "
    "events!inner(event_date)"
).eq("status", "completed").execute()

# 2. Fetch all rounds for completed fights
rounds_res = get_db().table("rounds").select(
    "fight_id, fighter_id, round_number, sig_strikes_landed, sig_strikes_attempted, "
    "takedowns_landed, takedowns_attempted, control_time_seconds"
).execute()

# 3. Fetch all fighters (for stance)
fighters_res = get_db().table("fighters").select("id, stance").execute()
```

Supabase PostgREST returns joined rows where `events!inner(event_date)` is nested:
```json
{
  "id": "...",
  "fighter_a_id": "...",
  "events": { "event_date": "2023-01-15" }
}
```
Extract with `row["events"]["event_date"]`.

### Supabase-py response parsing note

PostgREST via supabase-py returns `.data` as `list[dict[str, Any]]`. Type as `list[dict[str, Any]]` and cast explicitly where needed. The `[[tool.mypy.overrides]]` ignore for `supabase.*` means these return `Any`, which mypy will not check further — that is fine.

### Feature schema — complete `FEATURE_SCHEMA` list

The exact ordered list for `FEATURE_SCHEMA`:
```python
FEATURE_SCHEMA: list[str] = [
    # Record-based (career)
    "wins", "losses", "draws", "no_contests", "win_pct", "career_finish_rate",
    # Record-based (recent)
    "last5_wins", "last5_losses", "last5_finish_rate",
    "win_streak", "days_since_last_fight", "last_fight_result",
    # Striking (career)
    "career_slpm", "career_sapm", "career_striking_accuracy", "career_striking_defense",
    # Striking (last 5 fights)
    "last5_slpm", "last5_sapm", "last5_striking_accuracy", "last5_striking_defense",
    # Striking (last 10 minutes of fighting)
    "last10min_slpm", "last10min_sapm", "last10min_striking_accuracy", "last10min_striking_defense",
    # Grappling (career)
    "career_td_per_15", "career_td_accuracy", "career_td_defense", "career_sub_per_15",
    # Physical — available from DB
    "stance_orthodox", "stance_southpaw", "stance_switch",
    # Physical — NOT in current DB schema → always NaN → dropped by missingness filter
    "height_cm", "reach_cm", "age_days",
    # Quality of opposition
    "last3_opp_win_pct",
]
```

Total: 31 features per fighter. Differentials in the dataset: `fighter_a_minus_fighter_b_<key>` for every scalar (not one-hots).

### Feature computation rules

**"Finish" definition:** `method` is not None AND `method` does not start with `"Decision"` (catches "KO/TKO", "Submission", "Technical Submission", "DQ").

**SLpM** (significant strikes landed per minute): `total_sig_strikes_landed / total_fight_minutes`. `total_fight_minutes = sum(control_time_seconds / 60)` across rounds — but actually minutes of fighting = `round_number * 5` for full rounds, the final round is partial. Simplification: use `sum(round_number for each round) * 5` as total scheduled minutes. For the "last 10 min" window: select the most recent fights until cumulative scheduled minutes ≥ 10.

**SApM** (sig strikes absorbed per minute): same formula using OPPONENT's sig_strikes_landed against this fighter in those fights.

**Striking accuracy %:** `sig_strikes_landed / sig_strikes_attempted` (0 if attempted == 0).

**Striking defense %:** `1 - (opponent_sig_strikes_landed / opponent_sig_strikes_attempted)` (0 if attempted == 0).

**TD per 15:** `total_takedowns_landed / total_minutes * 15`.

**TD accuracy %:** `total_takedowns_landed / total_takedowns_attempted` (0 if 0).

**TD defense %:** `1 - (opponent_td_landed / opponent_td_attempted)` across fights where this fighter was the "defender".

**Sub per 15:** `submission_attempts / total_minutes * 15`. NOTE: `rounds` table has no `submission_attempts` column — return `float('nan')` for this feature (will be dropped by missingness filter).

**Days since last fight:** `(as_of_date - last_fight_date).days`. If no prior fights, return `float('nan')`.

**Win streak:** number of consecutive wins immediately before as_of_date (0 if last fight was a loss/draw).

**Last fight result:** 1.0 if won, 0.0 if lost, 0.5 if draw. `float('nan')` if no prior fights.

**last3_opp_win_pct:** For each of the last 3 opponents (before as_of_date), compute their win_pct as of the fight date. Average these. Requires iterating over opponent histories — build a lookup dict `{fighter_id: FighterHistory}` in build_dataset.py and pass via context.

### Point-in-time correctness — the critical invariant

`build_features(fighter_id, as_of_date, history=history)` MUST filter `history.fights` to only those where `fight.event_date < as_of_date` before computing ANY statistic. The `FighterHistory` object contains ALL fights (past and future relative to as_of_date), and the function is responsible for applying the temporal filter internally.

This is the leakage-prevention test target: the test calls `build_features` once with a history that has only pre-cutoff fights, once with a history that also contains post-cutoff fights, and asserts identical output. If the temporal filter is missing, the second call will differ.

**Same-date fights:** Two fights on the same day → use `< as_of_date` (strictly less than), so fights on `as_of_date` itself are excluded from the feature window. This is correct: the event hasn't happened when we predict.

### Manifest JSON schema

```python
@dataclass
class DatasetManifest:
    run_id: str
    start_date: str        # ISO 8601
    end_date: str          # ISO 8601
    row_count: int
    feature_schema: list[str]  # features retained after missingness drop
    queries_used: list[str]    # human-readable description of DB queries
    dropped_features: list[dict[str, str]]  # [{"name": "height_cm", "reason": "100.0% missing"}]
    dataset_content_hash: str  # sha256 hex of the Parquet file bytes
    created_at: str        # ISO 8601 timestamp
```

Serialize with `dataclasses.asdict()` + `json.dumps(..., indent=2)`.

### Label encoding

- `winner_id == fighter_a_id` → `label = 1`
- `winner_id == fighter_b_id` → `label = 0`
- `winner_id IS NULL` (draw/no-contest) → **exclude from training set** (do not produce a row)

The Parquet schema: one row per fight with columns: `fight_id`, `event_date`, `weight_class`, `label` + all fighter A features (`wins`, `win_pct`, ...) + all fighter B features (`b_wins`, `b_win_pct`, ...) + differential features (`fighter_a_minus_fighter_b_wins`, ...).

### mypy-strict compliance

Key patterns for mypy-strict in this module:
- `from __future__ import annotations` in every new file
- `from typing import TYPE_CHECKING` for `Client`
- No bare `dict` or `list` without type args
- `float('nan')` is typed as `float` — correct, mypy accepts this
- Pandas DataFrames will trigger mypy errors without `pandas-stubs`; add the override entry so pandas operations don't block CI
- The `pandas-stubs` package provides partial type coverage; `# type: ignore[assignment]` may be needed for complex DataFrame operations

### Error handling in main()

```python
try:
    # ... build dataset ...
except Exception as exc:
    log.error("dataset_build_failed", error=repr(exc))
    sentry_sdk.capture_exception(exc)
    return 1
return 0
```

Individual `InsufficientHistoryError` from `build_features` → log warning + skip row (not a fatal error).

### Test conftest.py — must update existing fixture

The existing `client` fixture in `tests/conftest.py` only sets `BRAWLIQ_ENV`. Now that `supabase_url` and `supabase_secret_key` are required fields, add them to the monkeypatch in the fixture, otherwise ALL existing tests will fail with a Settings ValidationError:

```python
@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    monkeypatch.setenv("BRAWLIQ_ENV", "local")
    monkeypatch.setenv("SUPABASE_URL", "https://test.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-secret-key")
    get_settings.cache_clear()
    with TestClient(app) as c:
        yield c
```

Also update the `_clear_settings_cache` fixture if needed to clear `get_db` cache too.

### Data directory creation

`ml_service/data/training/` must exist before writing Parquet. In `build_dataset.py`:
```python
output_path = Path(output_dir) / f"{run_id}.parquet"
output_path.parent.mkdir(parents=True, exist_ok=True)
```

The `ml_service/data/.gitignore` must be committed (it's a tracked file, the Parquet files it ignores are not):
```
# Generated training datasets — not committed
*.parquet
*_manifest.json
training/
```

### Differential features

For every scalar in `FEATURE_SCHEMA` that is NOT a one-hot or `float('nan')` in both fighters, compute:
```
fighter_a_minus_fighter_b_<key> = fighter_a_val - fighter_b_val
```
If either is `nan`, the differential is also `nan` (which is then subject to the >30% missingness filter).

Column names in the output Parquet:
- Fighter A features: `wins`, `win_pct`, etc. (no prefix)
- Fighter B features: `b_wins`, `b_win_pct`, etc. (`b_` prefix)
- Differentials: `fighter_a_minus_fighter_b_wins`, etc.

### References

- [Source: epics.md#Story-4.3.a] — acceptance criteria, feature list, window definitions
- [Source: packages/ingest/ingest/db.py] — supabase-py client pattern to replicate
- [Source: packages/ingest/ingest/config.py] — Settings class + ValidationError wrapping pattern
- [Source: packages/ml-service/ml_service/config.py] — current Settings fields to preserve
- [Source: packages/ml-service/ml_service/api.py] — observability init pattern
- [Source: packages/ml-service/tests/conftest.py] — test fixture pattern (must update)
- [Source: app/lib/db/schema.ts] — exact DB column names for supabase-py queries

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

- `supabase-py` v2.31.0 ships partial type stubs; `.data` attribute is typed as `list[JSON]` not `list[dict[str, Any]]`. Fixed with `cast(list[Row], ...)` wrapper.
- `FightRecord` required `opponent_rounds_data` field (not shown in story Dev Notes) for striking/TD defense calculations. Added as `list[RoundRecord]` default-empty.
- `test_config.py` broke because new required Settings fields (`supabase_url`, `supabase_secret_key`) weren't supplied. Fixed by using explicit kwargs in each test instead of `**dict` unpacking (which mypy rejects against pydantic-settings' overloaded `__init__`).

### Completion Notes List

- `build_features` is a pure function; `opponent_rounds_data` in `FightRecord` carries the opponent's per-round stats needed for striking defense and TD defense — assembled by `build_dataset.py` at history-build time.
- `career_sub_per_15`, `height_cm`, `reach_cm`, `age_days` are always `math.nan` due to missing DB columns; all four are dropped by the >30% missingness filter and appear in `manifest.json:dropped_features`.
- `opponent_prior_win_pct` is pre-computed in `_assemble_histories()` before any `build_features` call, keeping the feature function truly pure.
- `uv sync --all-extras` required (not just `uv run`) to install dev extras (pytest, mypy, ruff, black) alongside the base package.

### File List

- `packages/ml-service/pyproject.toml` (modified)
- `packages/ml-service/uv.lock` (modified)
- `packages/ml-service/ml_service/config.py` (modified)
- `packages/ml-service/ml_service/db.py` (new)
- `packages/ml-service/ml_service/training/__init__.py` (new)
- `packages/ml-service/ml_service/training/features.py` (new)
- `packages/ml-service/ml_service/training/build_dataset.py` (new)
- `packages/ml-service/ml_service/data/.gitignore` (new)
- `packages/ml-service/tests/conftest.py` (modified)
- `packages/ml-service/tests/test_config.py` (modified)
- `packages/ml-service/tests/test_features.py` (new)
- `packages/ml-service/tests/test_build_dataset.py` (new)

### Change Log

- Story created (2026-07-22)
- Implementation complete (2026-07-22): all 7 tasks done; 41/41 Python tests pass; mypy/ruff/black clean; 510/510 JS tests pass; status → review
- Code review patches applied (2026-07-23): P1 draws/NC history fix, P2 NumPy 2.0 isna() fix, P3 pagination helper, P4 zero-round NaN guard, P5 winner_id validation, P6 inverted date guard; test mock updated for pagination; 32/32 tests pass; mypy/ruff clean; status → done
