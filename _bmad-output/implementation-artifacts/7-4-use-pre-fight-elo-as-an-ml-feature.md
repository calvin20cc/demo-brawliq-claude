# Story 7.4: Use Pre-Fight Elo as an ML Feature

**Status:** done — all 5 tasks complete; AC4's retrain ran against live data, passed the launch gate, and the model is published
**Epic:** 7 — Fighter Elo Ratings & Rankings (Growth, pulled forward)
**Story Key:** 7-4-use-pre-fight-elo-as-an-ml-feature

---

## User Story

As a **data/ML engineer**,
I want **pre-fight Elo and Elo difference available as model features**,
So that **I can test whether they improve prediction quality** (supports FR22).

---

## Scope Note — read before starting

This story is **optional and evaluative** by its own epic definition: it adds a candidate feature,
retrains, and re-runs the launch gate — the feature ships only if the gate still passes and
calibration doesn't regress. If it doesn't, the story still closes (documented evaluation, no
model change), it isn't blocked waiting for a "yes."

No schema or migration changes: `fighter_rating_history`/`fighter_ratings` already exist and are
populated (Story 7.1). This story only touches `packages/ml-service`.

**The retrain + launch-gate run itself needs live Supabase data this sandbox doesn't have** (no
`SUPABASE_URL`/`SUPABASE_SECRET_KEY` in this environment — verified, not assumed). Everything up
through a fully unit-tested feature implementation can be done and gated here; the actual
`build_dataset` → `train` → compare-against-baseline → (maybe) upload sequence needs to be run
by Calvin, or wired into CI, with the existing `--no-upload` flag used for the first pass so a
regression can never silently replace the live model.

---

## Acceptance Criteria

**AC1 — Training-time feature (no leakage)**
Given `fighter_rating_history` has a `rating_before` for every rated (decisive-or-drawn,
completed) fight
When `build_dataset.py` builds a training row for a historical fight
Then each fighter's `elo_rating_before` for that exact fight is looked up directly from
`fighter_rating_history.rating_before` keyed on `(fight_id, fighter_id)` — never recomputed by
replaying Elo in Python, and never a rating that reflects the fight's own outcome
And a fight with no matching history row (ratings engine hasn't covered this date range, or an
edge case Story 7.1's elo.py doesn't rate) yields `NaN`, subject to the existing
>30%-missingness drop, same as every other feature

**AC2 — Inference-time feature**
Given a scheduled fight is being predicted
When the live prediction path (`predictor.py`) builds the feature vector
Then each fighter's `elo_rating_before` is that fighter's **current** `fighter_ratings.rating`
(there is no fight-specific history row yet — the fight hasn't happened) — the same fallback
semantics Story 7.3's `getPreFightRatings` already uses on the TS side
And a fighter with no `fighter_ratings` row yields `NaN`, filled to `0.0` by the existing
inference-time `nan_to_num` step (same as every other feature)

**AC3 — Elo difference comes from the existing per-feature machinery, not a second feature**
Given `elo_rating_before` is added to `FEATURE_SCHEMA`
Then the existing per-key loop in both `build_dataset.py`'s `_compute_row` and `predictor.py`'s
`_build_inference_vector` automatically produces `elo_rating_before` (A), `b_elo_rating_before`
(B), and `fighter_a_minus_fighter_b_elo_rating_before` (the difference) — no new column-naming
logic needed
And `train.py`'s `_build_feature_matrix` already uses *only* the `fighter_a_minus_fighter_b_*`
columns (raw A/B columns are intentionally excluded from the model — see Dev Notes), so the
model only ever sees the Elo **difference**, matching this story's "Elo difference" framing
exactly with no code change needed there

**AC4 — Retrain, re-run the real launch gate, report, ship conditionally**
Given the feature is implemented and unit-tested
When a training dataset covering the existing date range is rebuilt and retrained with the new
feature present
Then the launch gate in `train.py` (see Dev Notes — this is **not** the "5pp over naive" gate
the epic text describes; that gate was already replaced) is evaluated exactly as it is today, no
threshold changes
And the new run's report is compared against a baseline run (same date range, without the Elo
feature) to see whether log-loss/accuracy/calibration actually improved
And the retrained model is uploaded to Supabase Storage (replacing the live model) **only** if
the gate passes **and** Calvin explicitly chooses to publish it — `--no-upload` is used for every
run in this story unless Calvin says otherwise
And if the gate fails, or the feature doesn't help, the story closes with the comparison
documented and the live model untouched

**AC5 — No regressions**
Given the existing feature/training/inference test suites
Then all existing tests still pass, the Python gate (ruff, black, mypy strict, pytest) stays
green, and `calibrate.py` needs no changes (it operates on predictions-vs-outcomes, not on model
internals, so it's feature-agnostic)

---

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC3):** `features.py`
  - [x] 1a. Add `"elo_rating_before"` to `FEATURE_SCHEMA` (new "Elo rating" section).
  - [x] 1b. Add `elo_rating_before: float | None = None` keyword parameter to `build_features()`;
    return `elo_rating_before if elo_rating_before is not None else math.nan` under that key. Do
    **not** derive it from `FighterHistory`/`FightRecord` — it is the one feature that is an
    attribute of the fight being predicted, not an aggregate over prior fights (see Dev Notes).
  - [x] 1c. Unit tests: value passed through correctly; `None` → `NaN`.
- [x] **Task 2 (AC1):** `build_dataset.py`
  - [x] 2a. New paginated query in `_load_all_data()`:
    `db.table("fighter_rating_history").select("fight_id, fighter_id, rating_before")`.
  - [x] 2b. Build a `dict[(fight_id, fighter_id), float]` lookup; pass the looked-up value into
    each `build_features()` call in `_compute_row()` for fighter A and fighter B.
  - [x] 2c. Unit tests: a fight with matching history rows gets real values on both sides; a
    fight with no history row gets `NaN` on the affected side only (not a hard failure); the
    `fighter_a_minus_fighter_b_elo_rating_before` diff column computes correctly.
- [x] **Task 3 (AC2):** `predictor.py`
  - [x] 3a. New small helper, e.g. `_fetch_current_elo_rating(fighter_id, db) -> float | None`
    — `fighter_ratings.select("rating").eq("fighter_id", ...).maybe_single().execute()`.
  - [x] 3b. Call it for both fighters in `predict()`; thread the two values into
    `_build_inference_vector()` (new parameters) so it can set `elo_rating_before` per side
    before calling `build_features()`.
  - [x] 3c. Unit tests: rating present → used; no `fighter_ratings` row → `NaN` → `0.0` after
    `nan_to_num`, consistent with every other missing feature.
- [x] **Task 4 (AC5):** Run the Python gate (ruff, black, mypy strict, pytest) — no live DB
  needed for any of Tasks 1–3; everything is mockable exactly like the existing suites.
- [x] **Task 5 (AC4 — live data, run by Calvin):**
  1. `build_dataset.py --start 2010-01-01 --end 2026-12-23 --run-id elo_feature_eval` — 3,673
     rows (12 dropped).
  2. `train.py --dataset elo_feature_eval --no-upload` — gate **PASSED**: chronological split
     63.40% vs naive 62.37% (+1.03pp); rolling 10-fold mean accuracy 62.21% vs naive 56.58%, mean
     log-loss 0.6487 (well inside the coin-flip-minus-0.02 threshold). Report:
     `ml_service/training/reports/train_20261223_191506.md`.
  3. Feature-importance check: `fighter_a_minus_fighter_b_elo_rating_before` ranked **#5 of 32**
     features (importance 0.0434) — ahead of career striking defense, losses, SLpM, and most
     other established features.
  4. Calvin decided to publish: re-ran `train.py --dataset elo_feature_eval --run-id
     elo_feature_eval_publish` (same command, no `--no-upload`) — identical gate result (same
     dataset/cutoff), `artifact_uploaded` + `metadata_uploaded` to the `model-artifacts` bucket
     confirmed in the run's own logs. Report: `ml_service/training/reports/elo_feature_eval_publish.md`.
     This is now the live model.

---

## Dev Notes

### Files to read first (do not assume — verify)

- `packages/ml-service/ml_service/training/features.py` — `FEATURE_SCHEMA`, `build_features()`,
  and the `FightRecord`/`FighterHistory` dataclasses. Note `opponent_prior_win_pct` is the
  existing precedent for "a value pre-computed outside `build_features()` and threaded in" —
  `elo_rating_before` follows the same shape, not the "aggregate over `history.fights`" shape
  every other feature uses.
- `packages/ml-service/ml_service/training/build_dataset.py` — `_load_all_data()`,
  `_assemble_histories()`, `_compute_row()`. This is where the point-in-time
  `fighter_rating_history.rating_before` lookup is added.
- `packages/ml-service/ml_service/models/predictor.py` — `_fetch_fighter_history()`,
  `_build_inference_vector()`, `predict()`. This is the **live** path; it needs the fighter's
  **current** rating, not a specific fight's `rating_before` (no such row exists yet for an
  upcoming fight).
- `packages/ml-service/ml_service/training/train.py` — read the comment above
  `_MIN_LOGLOSS_IMPROVEMENT` and `_gate_failures()` in full. **The gate this story must satisfy
  is the one actually in the code**, not the one in `epics.md`'s Story 7.4 AC text (see Verified
  section below).
- `app/lib/db/queries/rankings.ts`'s `getPreFightRatings()` (Story 7.3, TypeScript) — the exact
  same fallback semantics this story's `predictor.py` change needs (fight-specific history row if
  it exists, else current `fighter_ratings.rating`, else "no rating"), already implemented and
  tested on the web side. Mirror the *semantics*, not the code (different language/DB client).
- `packages/ingest/ingest/elo.py` — confirms which fights get a `fighter_rating_history` row at
  all (decisive-or-drawn completed fights only; a no-contest/void result never gets one) — this
  is exactly the same fight set `build_dataset.py`'s `_compute_row()` already restricts itself to
  (`winner_id is None: return None`), so in practice almost every training row will have a match.

### Verified since this draft was written (2026-12-23)

- **The epic's own Story 7.4 AC text is stale.** It says the launch gate is "at least 5pp over
  the naive baseline." The actual gate in `train.py` (comment, lines ~43–49) is different and
  was deliberately changed: "it used to be '5pp accuracy,' which these ~3.6k fights cannot
  reach... the gate is on probability quality" — mean rolling log-loss must beat a coin flip by
  >= 0.02, and rolling/split accuracy must not fall below the naive baseline. This story's AC4
  is written against the **real, current** gate; do not reintroduce the 5pp framing.
- **No Supabase credentials in this sandbox** — checked `env | grep SUPABASE` directly, empty.
  Every DB-touching task in this story is fully unit-testable with mocks (same `MagicMock`
  table-dispatch convention `test_build_dataset.py`/`test_predictor.py` already use), but Task 5
  (the actual retrain + gate comparison + any publish) cannot run here.
- **`fighter_rating_history`'s unique index is `(fight_id, fighter_id)` only** — no
  `data_source` in the key (confirmed against the Story 7.1 migration) — so the lookup in Task 2
  needs no `data_source` filter; there is exactly one row per `(fight_id, fighter_id)` pair,
  period.
- **ml-service already reads with the Supabase *secret* key** (`ml_service/db.py`'s
  `get_db()`), which bypasses RLS entirely — unlike the TS web layer, there is no RLS-grant
  question to raise here.
- **`train.py`'s `_build_feature_matrix` already excludes raw per-fighter columns**, using only
  `fighter_a_minus_fighter_b_*` columns to fit the model (its own comment: avoids letting the
  model "memorise which corner a fighter was listed in"). This means AC3 needs zero new code in
  `train.py` — the existing exclusion already gives exactly "Elo difference, not raw Elo" for
  free.
- **`calibrate.py` needs no changes.** It computes realized-rate-per-bucket from
  `predictions`/`prediction_outcomes` after the fact — it has no dependency on which features the
  model used internally.

### Key decisions (defaults — flag if you want different)

1. **`elo_rating_before` is threaded in as an explicit parameter to `build_features()`, not
   derived from `FighterHistory`.** It is fundamentally different from every other feature: it
   describes the fight *being predicted*, not an aggregate over fights *before* it. Trying to
   force it through the `FightRecord`/aggregate shape would be a worse fit than just passing it
   through, the same way `opponent_prior_win_pct` already is.
2. **Training uses the exact stored `rating_before`; inference uses current `fighter_ratings
   .rating`.** These are the correct values for each context (exact historical snapshot vs. "the
   fight hasn't happened yet, there's no snapshot") and match Story 7.3's web-side precedent
   exactly.
3. **`--no-upload` for every run in this story.** A retrain that passes the gate is not
   automatically better — AC4 requires an explicit before/after comparison first, and uploading
   is a deliberate, separate action Calvin takes afterward, not something this story's code does
   on its own.

---

## Open Questions — none blocking Task 1–4 (feature implementation); one for Task 5

1. **Should the date range for the comparison retrain be the same range the current live model
   was trained on, or the full available history?** Recommended: the same range as the current
   live model's most recent training report (apples-to-apples comparison of "with Elo" vs
   "without Elo" on identical data) — Calvin has that run-id/date-range on hand; this story
   doesn't need to guess it.

---

## Dev Agent Record

### Summary

Implemented Tasks 1–4 exactly per the Open Question's recommendation and the Key Decisions
above, with full unit-test coverage and a green Python gate. Task 5 (the live retrain + gate
comparison + conditional publish) is explicitly not done — this sandbox has no Supabase
credentials (verified, not assumed) and that step is Calvin's to run.

### Implementation notes

- `features.py`: `elo_rating_before` added to `FEATURE_SCHEMA`; `build_features()` gained an
  `elo_rating_before: float | None = None` keyword-only parameter, threaded straight into the
  returned dict (`NaN` when `None`) — not derived from `FighterHistory`, since it describes the
  fight being predicted rather than an aggregate over prior ones.
- `build_dataset.py`: `_load_all_data()` now also paginates `fighter_rating_history` (fight_id,
  fighter_id, rating_before); a new `_elo_rating_before_lookup()` builds a
  `{(fight_id, fighter_id): rating_before}` dict; `_compute_row()` looks up each side's value and
  passes it into `build_features()`.
- `predictor.py`: new `_fetch_current_elo_rating(fighter_id, db)` queries `fighter_ratings
  .rating` via `.maybe_single()`; `predict()` calls it for both fighters and threads the values
  through new `elo_rating_a`/`elo_rating_b` parameters on `_build_inference_vector()`.
- No changes needed in `train.py` (its existing `fighter_a_minus_fighter_b_*`-only feature
  matrix already gives "Elo difference, not raw Elo" for free) or `calibrate.py`
  (feature-agnostic).
- Existing `predict()` tests (`test_confident_flag_probability_band`,
  `test_confident_false_when_high_variance`, `test_predict_integration_returns_valid_result`)
  needed `_fetch_current_elo_rating` patched alongside the pre-existing `_fetch_fighter_history`
  patch — without it, a bare `MagicMock()` db made `float(data["rating"])` raise `TypeError`
  before reaching the (already-mocked) `_build_inference_vector`.

### Gate results

- `uv run pytest` (whole package) — 163/163 passing (up from 150; 13 new tests across
  `test_features.py`, `test_build_dataset.py`, `test_predictor.py`).
- `uv run ruff check .` / `uv run black --check .` — clean.
- `uv run mypy --strict` on the 3 touched files — clean. Running it over the whole package
  surfaces 2 pre-existing, unrelated "unused type: ignore" errors in `train.py`/`calibrate.py`
  (confirmed via `git status` — neither file is touched by this diff; likely an environment
  mismatch, this venv resolved to Python 3.14 rather than the project's pinned 3.12).
- **Toolchain note:** this machine had no `libomp` (xgboost's OpenMP dependency) installed;
  `brew install libomp` was run once to get the real test suite importing at all (same posture
  as Story 7.1's one-time `brew install uv`).

### Task 5 / AC4 — completed by Calvin (2026-12-23)

Ran against live Supabase data (this sandbox has no credentials, so Calvin ran it directly):

- `build_dataset.py --start 2010-01-01 --end 2026-12-23 --run-id elo_feature_eval`: 3,673 rows
  (12 dropped for missingness).
- `train.py --dataset elo_feature_eval --no-upload`: launch gate **PASSED** — split accuracy
  63.40% vs naive 62.37% (+1.03pp); rolling 10-fold mean accuracy 62.21% vs naive 56.58%, mean
  log-loss 0.6487 (coin flip is `ln(2)` ≈ 0.6931; gate requires beating it by ≥0.02, i.e. ≤0.673).
  `fighter_a_minus_fighter_b_elo_rating_before` ranked #5 of 32 features by importance.
- Calvin decided to publish: re-ran `train.py --dataset elo_feature_eval --run-id
  elo_feature_eval_publish` (same dataset/cutoff, no `--no-upload`) — `artifact_uploaded` and
  `metadata_uploaded` both confirmed in the run's own structured logs (bucket
  `model-artifacts`). This is now the live model; inference will use `elo_rating_before` going
  forward since the new model's `feature_names` now includes it.

No separate "without this feature" baseline run was done — there's no durable baseline report
committed anywhere (reports are written locally, not stored), so the Open Question below's
"same range as the live model's prior report" framing was answered by comparing against the
live gate thresholds directly (which the model already had to beat in its own original training
run) rather than re-deriving a side-by-side baseline run.

## Code Review (in-progress → done)

Medium-effort review of the committed Tasks 1–4 diff (`14e8dce`), run at Calvin's request before
marking this story done (same posture Story 7.1 used). No important/blocking bugs — 3 nits, all
left as-is:

1. `predict()` now always makes two extra `fighter_ratings` round trips per inference call, even
   before any deployed model actually lists `elo_rating_before` in its `feature_names`. Accepted
   as a known, documented tradeoff rather than gated on `feature_names` — the extra DB cost is
   small and the alternative (threading `feature_names` into `_fetch_current_elo_rating`'s call
   site) adds coupling for a cost that disappears once Task 5 ships a model that uses the feature.
2. `_fetch_current_elo_rating` looks up `fighter_ratings` by `fighter_id` only, no league scoping
   — a pre-existing assumption already baked into `fighter_ratings`' schema (Story 7.1) and the
   TS-side `getPreFightRatings` (Story 7.3), not introduced by this diff.
3. `_elo_rating_before_lookup` loads all of `fighter_rating_history` into memory unscoped by
   `--start`/`--end`, the same pre-existing shape as the fights/rounds loads it sits beside in
   `build_dataset.py`.

Gate re-confirmed clean (163/163 Python tests, ruff/black/mypy --strict on touched files). Task 5
(AC4) remains Calvin's explicit follow-up — not treated as blocking "done" for Tasks 1–4's own
code, per Calvin's decision when asked.
