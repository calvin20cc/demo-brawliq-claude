# Story 7.1: Elo Rating Engine and Ratings Tables

**Status:** done
**Epic:** 7 — Fighter Elo Ratings & Rankings (Growth, pulled forward)
**Story Key:** 7-1-elo-rating-engine-and-ratings-tables

---

## User Story

As a **fan**,
I want **every fighter to have a rating that reflects who they have beaten and lost to**,
So that **rankings are grounded in real results rather than raw win-loss records** (FR43, FR44 foundation).

---

## Scope Note — read before starting

Elo is **not** in the original PRD. FR43 and FR44 were added on 2026-12-20 and Epic 7 was created for them; this story is the data foundation only. **It ships no UI** — the rankings page is Story 7.2, profile/fight-page display is Story 7.3, and using Elo as an ML feature is Story 7.4 (optional).

**Where the computation lives (decision, flagged for review):** in the Python ingest worker (`packages/ingest`), not in Next.js or the ML service. Reasons: the worker already owns writes to the fact tables through the service-role key (AR5), it already runs right after new results land, and the web layer stays read-only for ratings. If you would rather compute inside `ml-service` so Story 7.4 sits next to the feature code, say so before starting; the engine is a pure function and moves cleanly.

**Not betting data.** Ratings are rankings only (FR27). Nothing in this story, its table names, or its docs may use odds/line/sportsbook language.

---

## Acceptance Criteria

**AC1 — Rating rules**
Given completed fights in `fights` (`status = 'completed'`), ordered by `events.event_date` ascending, then `bout_order` ascending, then `fights.created_at` as a final stable tiebreak
When the Elo engine processes a league
Then every fighter starts at `INITIAL_RATING = 1500`
And each decisive fight (`winner_id` set) updates both fighters with the standard Elo expected score `E_a = 1 / (1 + 10^((R_b - R_a) / 400))`, and `R' = R + K * M * (S - E)` where `S` is 1 for the winner and 0 for the loser
And `K = DEFAULT_K = 32` is a named, documented constant, and `M` is a method multiplier: `FINISH_MULTIPLIER` for KO/TKO/submission finishes and `1.0` for decisions, both named constants with a comment explaining the choice
And a draw (completed fight, `winner_id` null, `method` matching `Decision - %`) scores `S = 0.5` for each fighter with `M = 1.0` — **corrected from the original draft**: live data confirms there is no distinct `"Draw"` string anywhere in `fights.method`; UFCStats reuses the same `Decision - Unanimous`/`Split`/`Majority` labels for a draw as for a decision win, distinguished only by `winner_id` being null. Matching on a literal `"Draw"` string (the original wording) would silently classify zero real fights as draws. See "Verified since this draft was written," below, for the exact query and counts this is based on.
And a no-contest, overturned result, or any other completed fight with no usable result (`winner_id` null and `method` **not** matching `Decision - %`) leaves both ratings unchanged and writes no history row — live data confirms every such row (`Overturned`, `Could Not Continue`, `Other`) already has `winner_id` null, so this already falls out of the `winner_id`-based branching above without any method-specific no-contest logic
And cancelled and scheduled fights are ignored
And a `DQ` result (always has `winner_id` set in live data — see below) is a decisive fight; its multiplier is an open question (Open Questions, below), since it is neither a finish nor a judged decision

**AC2 — Deterministic, idempotent recompute**
Given unchanged source data
When the engine runs twice
Then the persisted rows are identical after both runs (a full recompute from `INITIAL_RATING`, not an incremental update that can drift)
And the write is atomic per league: a failure mid-run leaves the previous ratings intact rather than half-updated

**AC3 — Tables**
Given the existing fact-table conventions (`league_id` + `data_source`, AR7/AR8; `baseColumns`; native enums not stringly-typed where an enum applies)
When the migration is applied
Then `fighter_rating_history` exists with one row per (`fight_id`, `fighter_id`): `fight_id`, `fighter_id`, `league_id`, `data_source`, `rating_before`, `rating_after`, `k_factor`, `rated_at` (the event date), with a UNIQUE index on (`fight_id`, `fighter_id`) and an index on (`fighter_id`, `rated_at`)
And `fighter_ratings` exists with one row per fighter: `fighter_id` (UNIQUE), `league_id`, `data_source`, `rating`, `rated_fights`, `last_fought_at`
And both tables have RLS enabled, a public `SELECT` policy (no PII), no write access for `anon`/`authenticated`, and the `set_updated_at` trigger wired — mirroring `0009_model_calibration.sql` for the pattern and `0015_lock_down_public_tables.sql` for the REVOKE posture
And the migration is a hand-authored, additive SQL file (next number after `0015`), with the matching Drizzle table definitions added to `app/lib/db/schema.ts` and the journal updated the same way earlier hand-authored migrations did. Do **not** regenerate migrations from scratch (schema.ts header explains why)

**AC4 — Entry point and scheduling**
Given the ingest worker's CLI layout (`python -m ingest.run`)
When `python -m ingest.ratings` is run (optionally `--league <slug>`, default all leagues)
Then it recomputes and persists ratings, logs a structured start/finish line with counts (fights rated, fighters rated, duration), reports exceptions to Sentry, and exits non-zero on failure
And the daily ingest workflow runs it after a successful ingest, and a ratings failure does not mark the ingest itself failed
And the existing revalidation call is extended (or a sibling call added) so pages that will show ratings in 7.2/7.3 can be purged; if the tag does not exist yet, add it as a no-op-safe tag and note it for 7.2

**AC5 — Tests and gates**
Given the existing Python gate
When all changes are applied
Then unit tests cover: single win, single loss, expected-score symmetry (both fighters' deltas sum to zero when `M` and `K` are equal), upset moves ratings more than a favorite win, draw, no-contest ignored, finish multiplier applied, chronological ordering with same-day bouts, repeat-run idempotency, and a fighter with one fight
And the TS schema tests (`schema.test.ts`, `migrations.test.ts`) pass with the new tables
And ruff, black, mypy strict, pytest, and the JS prettier/eslint/typecheck/test gates all pass with no regressions

---

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC2, AC5):** Pure engine, `packages/ingest/ingest/elo.py`
  - [x] 1a. Constants: `INITIAL_RATING`, `DEFAULT_K`, `FINISH_MULTIPLIER`, each with a comment.
  - [x] 1b. `expected_score(r_a, r_b) -> float`.
  - [x] 1c. A frozen dataclass for an input fight (`fight_id`, `fighter_a_id`, `fighter_b_id`, `winner_id`, `method`, `event_date`, `bout_order`) and for an output history row.
  - [x] 1d. `compute_ratings(fights) -> (history_rows, final_ratings)` — pure, no DB, sorts internally by the AC1 order so callers cannot get chronology wrong.
  - [x] 1e. Method classification helper (finish vs decision vs draw vs no-result). **Before writing it, query the real distinct `fights.method` values** and write the mapping against actual strings, not guesses; unit test it with those strings.
  - [x] 1f. `packages/ingest/tests/test_elo.py` covering the AC5 list.
- [x] **Task 2 (AC3):** Migration + schema
  - [x] 2a. Hand-authored SQL migration for both tables, indexes, trigger, RLS, policies, and REVOKEs.
  - [x] 2b. Add Drizzle definitions to `app/lib/db/schema.ts` following `baseColumns`/`factColumns`.
  - [x] 2c. Update migration journal consistent with prior hand-authored migrations, and extend the existing migration tests.
- [x] **Task 3 (AC2, AC4):** Persistence + CLI
  - [x] 3a. Repository methods in `ingest/db.py` (load completed fights for a league; replace a league's ratings atomically). If supabase-py cannot do the replace atomically, do it as a single Postgres function call (RPC) rather than delete-then-insert from the client.
  - [x] 3b. `packages/ingest/ingest/ratings.py` with the CLI, logging, Sentry capture, exit codes.
  - [x] 3c. Wire into the daily cron workflow after a successful ingest, non-fatal on failure.
  - [x] 3d. Revalidation tag/path hook per AC4.
- [x] **Task 4 (AC5):** Full regression pass — Python gate and JS gates; record counts in Dev Agent Record.
- [x] **Task 5:** Short README section in `packages/ingest/README.md`: what the ratings are, constants, how to re-run.

---

## Dev Notes

### Files to read first (do not assume — verify)

- `packages/ingest/ingest/run.py` — CLI shape, observability init, Sentry usage, revalidate call. Mirror it.
- `packages/ingest/ingest/db.py` — `IngestRepository` and `get_db()`; add ratings access in the same style.
- `app/lib/db/schema.ts` — `baseColumns`, `factColumns`, and the header warning that triggers live only in hand-authored SQL.
- `supabase/migrations/0009_model_calibration.sql` and `0015_lock_down_public_tables.sql` — the exact RLS/REVOKE/trigger patterns to copy.
- `packages/ml-service/ml_service/training/features.py` — Story 7.4 will consume point-in-time ratings, so `rating_before` must be the rating **before** that fight. Do not touch this file in 7.1.

### Key decisions (defaults — flag if you want different)

1. **Single pound-for-pound rating per fighter**, not one per weight class. Weight-class ranking in 7.2 filters by the weight class of a fighter's most recent rated fight.
2. **Full recompute, not incremental.** At current scale this is cheap and removes drift/late-correction bugs (a corrected historical result just works on the next run).
3. **No inactivity decay or K-factor schedule in v1.** Keep the engine simple; 7.2 handles "active" by an activity window at read time.
4. **Rated-fights threshold and activity window are read-time concerns (7.2/7.3)**, so the stored data stays complete.
5. **Ordering:** `event_date` then `bout_order` then `created_at`. `bout_order` is nullable in the schema, so null sorts last within an event.
6. **A/B ordering is not meaningful** for Elo (the fights natural key is order-sensitive, see schema comment), so the engine must never read anything into which fighter is A.

### Verified since this draft was written (2026-12-23)

The draft's own Task 1e said "before writing it, query the real distinct `fights.method` values" —
this has now been done against the live database (read-only, via a temporary script, deleted after;
no row was modified). Results, among the 9,038 real completed fights:

| `method`                    | count | `winner_id` set? | classification |
| ---------------------------- | ----: | ---------------- | --------------- |
| `Decision - Unanimous`       | 3,241 | 3,234 yes / 7 no  | decision (yes) / **draw** (no) |
| `KO/TKO`                     | 2,887 | all yes           | finish |
| `Submission`                 | 1,742 | all yes           | finish |
| `Decision - Split`           |   843 | 826 yes / 17 no   | decision (yes) / **draw** (no) |
| `Decision - Majority`        |   106 | 66 yes / 40 no    | decision (yes) / **draw** (no) |
| `TKO - Doctor's Stoppage`    |   100 | all yes           | finish (contains "TKO") |
| `Overturned`                 |    59 | all **no**        | no usable result — already excluded by `winner_id IS NULL` |
| `Could Not Continue`         |    34 | all **no**        | no usable result — already excluded by `winner_id IS NULL` |
| `DQ`                         |    24 | all **yes**       | decisive, but neither finish nor decision — **Open Question 2** |
| `Other`                      |     2 | all **no**        | no usable result — already excluded by `winner_id IS NULL` |

Two things this corrects or confirms relative to the original draft:

1. **No distinct `"Draw"` string exists.** A draw is `winner_id IS NULL AND method LIKE 'Decision - %'`
   — already folded into AC1 above. Every other `winner_id IS NULL` row (`Overturned`,
   `Could Not Continue`, `Other` — 95 rows total) is a genuine void result, and since all 95 already
   have `winner_id IS NULL`, the engine's existing `winner_id`-based branch handles them with **no
   additional method-specific "is this a no-contest" check needed** — one less case to get wrong.
2. **`DQ` is a real, non-trivial edge case** (24 fights, 100% with a `winner_id` set) that fits
   neither the "KO/TKO/Submission → finish" nor the "`Decision - %` → decision" bucket the original
   draft anticipated. It must be classified explicitly, not fall through a catch-all. See Open
   Question 2.

Also verified, to retire two implicit assumptions AC1's ordering rule depends on: **zero** completed
fights have a null `events.event_date` or a null `fights.bout_order` in live data today, even though
both columns are nullable in the schema. The engine should still sort nulls last defensively (the
schema permits them even though no row currently has one), but this is not a live-data risk to design
around urgently.

**The revalidation-tag precedent (AC4) already exists, harmlessly, in the exact file this story
extends.** `run.py`'s own `finally` block already calls
`revalidate_paths([], tags=["fighters", "events", "fights"], ...)` on a successful run — and
`"fights"` is **not** a tag any page query actually sets via `cacheTag()` anywhere in `app/`
(confirmed: only `"fighters"`, `"events"`, `"predictions"`, and the entity tags are real,
per `docs/admin-cache.md`'s own grep-verified `KNOWN_TAGS`). Revalidating an unused tag is a
confirmed, pre-existing, harmless no-op in this codebase today — which is exactly the shape AC4
asks `ratings.py` to reuse for a new `"ratings"` tag that 7.2/7.3 don't consume yet (Open Question 3).
Not a bug to fix, just useful precedent that this exact pattern is already proven safe here.

**The `0009`/`0015` migration patterns both check out** against the real files: `0009_model_calibration.sql`
is `ENABLE ROW LEVEL SECURITY` + a single `FOR SELECT USING (true)` policy + the `set_updated_at`
trigger, nothing else; `0015_lock_down_public_tables.sql` additionally does
`REVOKE ALL ON TABLE ... FROM anon, authenticated` (then selectively re-`GRANT SELECT` only where a
browser-side PostgREST caller legitimately needs it — none of `fighter_ratings`/
`fighter_rating_history` have such a caller, so no re-grant is needed for either new table). `0016`
is confirmed as the next free migration number (`0015` is the newest file in `supabase/migrations/`,
and `meta/_journal.json`'s last entry is `idx: 15`).

### Next.js note

`AGENTS.md` warns this is not the Next.js you know and to read `node_modules/next/dist/docs/` before writing Next code. Story 7.1 has no Next.js code beyond the Drizzle schema file, but 7.2/7.3 do; carry that instruction forward.

### Out of scope

Any page, component, nav change, sitemap change, or ML change. Those are 7.2–7.4.

---

## Open Questions — need Calvin's call before `dev-story`

1. **Where the computation lives** (carried over from the Scope Note, above): the Python ingest
   worker (`packages/ingest`), as this draft defaults to, or `packages/ml-service` so Story 7.4's
   feature code sits next to it? Recommended: **keep the default (ingest worker)** — it already owns
   writes to the fact tables via the service-role key and already runs right after new results land;
   the engine is a pure function (`elo.py`, no DB/IO) either way, so moving it later costs little if
   7.4 turns out to want it elsewhere.
2. **What multiplier does a `DQ` win get?** Real data confirms 24 completed fights have
   `method = 'DQ'` with a `winner_id` set — a real, decisive case that fits neither "finish"
   (KO/TKO/Submission) nor "decision" (`Decision - %`). Recommended: **`M = 1.0`**, the same as a
   decision — a disqualification win reflects "who the record credits as the winner," not a
   competitive finish, so it shouldn't move ratings as sharply as a true KO/submission would.
   Alternative: treat it as a finish (`M = FINISH_MULTIPLIER`) if Calvin considers "won by any means
   other than going the distance" the more meaningful line instead.
3. **The new cache tag's name for 7.2/7.3's eventual consumption.** Recommended: **`"ratings"`** — a
   new, dedicated tag (not reusing `"fighters"`, since not every fighter page changes when ratings
   recompute, and a dedicated tag lets 7.2's rankings page and 7.3's fighter/fight display purge
   independently of unrelated fighter-detail changes). This is a safe no-op today, following the
   exact precedent already present and harmless in `run.py` itself (see "Verified since this draft
   was written," above). Alternative: reuse `"fighters"` if Calvin would rather not grow the known-tag
   list before 7.2 exists to consume it.
4. **Exact RLS/REVOKE shape for the two new tables.** Recommended: `ENABLE ROW LEVEL SECURITY` +
   one `FOR SELECT USING (true)` policy (the `0009` pattern) **plus** an explicit
   `REVOKE ALL ... FROM anon, authenticated` (the `0015` belt-and-suspenders pattern), with **no**
   re-`GRANT` back to either role — unlike `fighters`/`fights`/`events`, nothing in this codebase
   needs direct PostgREST access to ratings data (the web app reads via server-side Drizzle, which
   bypasses RLS entirely). This does everything `0015` had to retrofit, from the very first
   migration, rather than leaving a window where only the SELECT policy (not a REVOKE) is the active
   defense.

---

## Dev Agent Record

**Open Questions resolved:** all four taken as recommended — ingest worker (not ml-service)
computes ratings; `DQ` wins get `M = 1.0` (decision weight, not finish); the new revalidation
tag is `"ratings"`; both new tables get RLS + a public SELECT policy + an explicit
`REVOKE ALL ... FROM anon, authenticated` with no re-`GRANT`.

**FINISH_MULTIPLIER chosen as `1.2`** (not specified by the draft): a deliberately modest bump
over a plain decision (`M = 1.0`) — finishes are a somewhat stronger signal than going to the
judges, but 7.1 ships no backtesting harness to justify a larger value. Documented in
`ingest/elo.py` as a named, commented constant; easy to retune later since `compute_ratings` is
a pure function of its inputs (changing the constant and re-running is the whole migration
path, by design — AC2).

**Engine design (`packages/ingest/ingest/elo.py`):** `method_multiplier()` classifies by
substring/equality against the real strings verified above (`"KO" in method` catches both
`KO/TKO` and `TKO - Doctor's Stoppage`; `method == "Submission"`); everything else decisive
(`Decision - %`, `DQ`) gets `M = 1.0`. `_is_draw()` is `winner_id IS NULL AND method.startswith("Decision - ")`.
`compute_ratings()` takes a flat list of `FightInput` (no DB types) and returns
`(history_rows, final_ratings)`; it sorts internally so a caller can't pass fights pre-sorted
wrong. `k_factor` stored in `fighter_rating_history` is the raw `DEFAULT_K` (not `K * M`) — the
method multiplier is recoverable by joining back to `fights.method` via `fight_id`, so no
separate `m` column was needed to satisfy AC3's column list as written.

**Persistence (`packages/ingest/ingest/db.py`):** `load_completed_fights()` does two plain
selects (fights, then that league's events) and merges event dates in Python, rather than a
PostgREST embedded join — keeps it testable against the existing `FakeDB` fixture, which has no
join support. `replace_ratings()` calls a single RPC, `replace_fighter_ratings(p_league_id,
p_data_source, p_history, p_ratings)` (migration `0016`), which does the per-league
delete-then-insert as one Postgres function invocation — atomic per AC2, and the one place in
this migration that needed a stored procedure rather than a plain upsert. `FakeDB` in
`tests/conftest.py` gained a minimal `rpc()` that mirrors the real function's semantics
in-memory, the same way it already fakes `.table(...)`.

**Scheduling:** a new standalone workflow, `.github/workflows/cron-ratings-daily.yml`
(09:15 UTC, 15 minutes after the 09:00 UTC ingest), mirroring the separation
`cron-predict-daily.yml` already uses — not a step inside `cron-ingest-daily.yml`. This gets
AC4's "a ratings failure does not mark the ingest itself failed" for free: they're different
GitHub Actions jobs entirely, so one's exit code can never affect the other's.

**Revalidation:** `ratings.py` makes its own sibling call to `revalidate_paths([], tags=["ratings"], ...)`
on success (AC4's "sibling call added" option) rather than extending `run.py`, since ratings
recompute is a wholly separate CLI/cron job from ingest. `docs/admin-cache.md`'s `KNOWN_TAGS`
allowlist (`app/lib/ingest/cachePurge.ts`) was deliberately **not** touched — that's the
`/admin/cache` manual-purge UI surface, out of scope per the Scope Note ("ships no UI"); the
`"ratings"` tag is a no-op today exactly like `run.py`'s existing unused `"fights"` tag, and
stays that way until 7.2/7.3 add a `cacheTag("ratings")` call site.

**Gate results:**
- Python: `ruff check .` clean, `black --check .` clean, `mypy ingest` (strict) clean, `pytest`
  — 117 passed (17 new in `test_elo.py`, 7 new in `test_db.py`, 7 new in `test_ratings.py`),
  0 failed.
- JS/TS: `npm run typecheck` clean, `npm run lint` clean, `npx prettier --write` then clean,
  `npm test -- --run` — 1821/1822 passed (the 1 failure is the pre-existing, unrelated
  `trackers.test.tsx` flake noted in Story 6.5's own gate; confirmed still present before this
  story's changes), `npm run build` — exit 0, no new routes (7.1 ships no UI, as scoped); the
  full route list is byte-identical to before this story.
- New/changed test files: `packages/ingest/tests/test_elo.py` (new), `test_ratings.py` (new),
  `test_db.py` (extended), `tests/conftest.py` (extended, `FakeDB.rpc`), `app/lib/db/schema.test.ts`
  (extended), `app/lib/db/migration-0016.test.ts` (new).

**Toolchain note:** this machine had neither `uv` nor Python 3.12 installed; `brew install uv`
was run once to get the real gate commands working (`uv venv --python 3.12`, `uv pip install
-e ".[dev]"`) rather than hand-verifying the engine's arithmetic by eye.

**Post-merge fix (same day, before Story 7.2 started):** an automated security review of the
pushed commit caught a real data-integrity bug in `load_completed_fights()` — a plain
`.select().eq(...).eq(...).execute()` silently truncates at PostgREST's (and Supabase's hosted
default) 1000-row cap, and the real UFC league already has 9,038 completed fights, well past
it. A full recompute that only sees the first ~1000 fights would have replaced every fighter's
rating with one computed from a fraction of their real history, with no error raised. Fixed by
adding a `_paginate()` helper to `ingest/db.py` that pages via `.range()` until a short page
comes back, mirroring the identical, already-proven fix in
`packages/ml-service/ml_service/training/build_dataset.py` (same monorepo, same underlying
PostgREST limit) rather than inventing a second pattern for the same problem. Both the fights
and events selects in `load_completed_fights()` now page, each with an explicit `.order("id")`
so pages are stable. `FakeDB` gained `.order()`/`.range()` support
(`packages/ingest/tests/conftest.py`), and a new regression test
(`test_load_completed_fights_pages_past_the_default_row_cap`) shrinks the page size and asserts
every row of a > 1-page fixture is still returned. Full gate re-run clean (118 Python tests, up
from 117; ruff/black/mypy strict clean).

### Code Review (review → done)

Medium-effort review of both commits (`6adbc0d` feat + `4117717` fix) found no issues in the
first pass over the migration/schema/CLI/workflow, and one **important** bug on a second pass
focused on `ratings.py`/`elo.py`/`db.py`: `main()`'s try/except wrapped the entire
multi-league loop, so a league that errored silently skipped every league processed after it —
contradicting the except clause's own comment ("a bad league must not take down the whole
run"). Fixed in `8c032df`: the try/except moved inside the per-league loop (each league caught,
logged, and reported to Sentry independently; overall run still exits non-zero and reports
`failed` if any league errored), plus a new regression test
(`test_a_failure_in_one_league_does_not_skip_the_others`) proving a later league still gets
rated when an earlier one fails. Full Python gate re-run clean (119 tests, up from 118;
ruff/black/mypy strict clean). Remaining nits (missing `search_path` hardening on
`replace_fighter_ratings()`, an events query that scales with total events rather than only the
fights in scope) were minor and left as-is.
