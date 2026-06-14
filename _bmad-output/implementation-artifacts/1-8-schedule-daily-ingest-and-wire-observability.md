# Story 1.8: Schedule Daily Ingest and Wire Observability

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer**,
I want **the ingest worker running daily on a GitHub Actions cron with failures captured in Sentry**,
so that **new fight results land in the database within 24 hours (FR2) without manual intervention**.

## Acceptance Criteria

[Source: epics.md#Story-1.8, lines 609–624]

1. **Given** the UFCStats ingest implementation (Story 1.7), **when** I commit `.github/workflows/cron-ingest-daily.yml`, **then** the workflow runs on a **daily cron schedule** (09:00 UTC) and is also manually runnable via `workflow_dispatch`. [Source: epics.md line 619; AR5 epics.md line 199]
2. **And** each run executes the ingest covering a **rolling recent window** via a new `--since-days` flag (e.g. `python -m ingest.run --source ufcstats --since-days 7`); the `--since` lower bound is the only date filter, so future events already present in the source listing are not excluded. [Source: epics.md line 620]
3. **And** **Sentry captures any exception** with the run's `request_id` and `source` context (the worker already calls `sentry_sdk.capture_exception`; this story verifies the DSN/secrets are wired in CI so capture actually happens in the scheduled run). [Source: epics.md line 621; observability.py lines 55–58; run.py lines 91–97]
4. **And** the **Sentry → Slack failure alert** is delivered (NFR-O/AR25). The Slack delivery is **Sentry-dashboard configuration**, not worker code; the code-side deliverable here is that failures reach Sentry with enough context to alert on. The alert-routing rules + `#brawliq-alerts` channel are formalized in **Story 6.4** — do not build Slack wiring in code. [Source: epics.md lines 622, 346; Story 6.4 lines 1401–1412; AR25 line 234]
5. **And** the **`ingest_runs` table records each run** (already implemented in 1.7); the latest successful run timestamp is queryable for the upcoming admin dashboard (Story 6.2) via `select max(finished_at) where status='success'`. No schema change. [Source: epics.md line 623; db.py lines 78–103; schema.ts lines 163–171]
6. **And** the workflow has access to the Supabase **secret key** via GitHub Actions repository secrets — `SUPABASE_SECRET_KEY` (`sb_secret_…`), **not** the legacy `service_role` key the epic's prose names. [Source: epics.md line 624; config.py lines 7–9, 32–33; README.md line 53; memory `supabase-new-api-keys`]

## Scope guardrails (read before coding)

- **In scope:** (a) the GitHub Actions workflow `.github/workflows/cron-ingest-daily.yml` (daily cron + `workflow_dispatch`, sets up `uv` + Python 3.12, runs the worker against `packages/ingest/`, injects secrets as env); (b) a new **`--since-days N`** CLI flag in `run.py` (computes `since = today − N days`) with tests; (c) extending the existing CI (`.github/workflows/ci.yml`) to run the **Python quality gate** (ruff/black/mypy/pytest) on PRs touching `packages/ingest/` — explicitly deferred to this story by 1.6. [Source: 1-6 story deferred note; README.md lines 37–43]
- **OUT of scope — Story 6.4:** Sentry **alert-routing rules**, the `#brawliq-alerts` Slack channel wiring, and per-fingerprint rate-limiting. 1.8 only ensures exceptions reach Sentry with `request_id`/`source`. [Source: epics.md lines 1401–1412]
- **OUT of scope — Story 1.9:** the HMAC `POST /api/revalidate` call. `revalidate.py` stays the `NotImplementedError` stub; the cron does not invoke it. [Source: epics.md lines 626–640; 1-7 scope]
- **OUT of scope — Story 6.2/6.3:** the admin dashboard, the "latest successful timestamp" UI, and manual re-run/cache-purge actions. This story only guarantees the data is queryable. [Source: epics.md lines 1376–1399]
- **No new DB migrations.** `ingest_runs` already has every column the AC needs. [Source: schema.ts lines 163–171]
- **No production scrape in CI tests.** The Python-gate CI job runs the existing offline test suite only (no live network / no live Supabase) — exactly as the 1.6/1.7 gate does. [Source: 1-7 AC#5 testing standards]

## Tasks / Subtasks

- [x] **Task 1: Add the `--since-days` CLI flag — `ingest/run.py`** (AC: 1, 2)
  - [x] 1.1: Add `--since-days N` (positive int) to `build_parser()`. It is mutually exclusive with `--since` (use an `argparse` mutually exclusive group); supplying both is an error. [Source: run.py lines 33–50]
  - [x] 1.2: In `main()`, resolve the effective `since`: if `--since-days N` is given, `since = <today-UTC> − N days`; else fall back to `args.since or date.min` (unchanged). Compute "today" from `datetime.now(UTC).date()` to stay tz-correct. [Source: run.py lines 61, 24–30]
  - [x] 1.3: Keep the existing `ingest_run_start` log line truthful — log the resolved `since` (and `since_days` when used). Do not change the run-loop, upsert, or `ingest_runs` logic. [Source: run.py lines 62–68]
- [x] **Task 2: CLI tests — `tests/test_run.py`** (AC: 2)
  - [x] 2.1: `--since-days 7` resolves `since` to seven days before today (assert via a frozen/﻿injected "today" — pass a fixed reference rather than calling the real clock in the assertion; mirror the existing `_parse_since` test style). [Source: tests/test_run.py lines 49–71]
  - [x] 2.2: `--since` and `--since-days` together exits non-zero (argparse error); neither given keeps the `date.min` default. No live network/Supabase (reuse `ingest_env`, `httpx_mock`, `FakeDB`). [Source: tests/test_run.py lines 59–71]
- [x] **Task 3: Daily cron workflow — `.github/workflows/cron-ingest-daily.yml`** (AC: 1, 2, 3, 6)
  - [x] 3.1: Triggers: `schedule: - cron: "0 9 * * *"` (09:00 UTC daily) **and** `workflow_dispatch` (manual runs / testing). `permissions: contents: read`. A `concurrency` group prevents overlapping runs. [Source: epics.md line 619; ci.yml lines 8–13 for the existing concurrency pattern]
  - [x] 3.2: Job on `ubuntu-latest`, `timeout-minutes: 30`. Steps: `actions/checkout@v4` → install uv (`astral-sh/setup-uv@v3`, pin Python 3.12) → `uv sync` in `packages/ingest` → run `uv run python -m ingest.run --source ufcstats --since-days 7`. Set `working-directory: packages/ingest` for the uv steps. [Source: README.md lines 18–31; pyproject.toml Python 3.12]
  - [x] 3.3: Inject secrets as env on the run step: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BRAWLIQ_ENV` (set to `production`), `SENTRY_DSN` — all from `${{ secrets.* }}`. Use `SUPABASE_SECRET_KEY` (the new secret key), **never** a `service_role` secret. [Source: config.py lines 28–40; AC#6]
  - [x] 3.4: The run step must **fail the job on a non-zero exit** (the worker returns `1` on systemic failure — 1.7) so the run shows red and Sentry/GitHub surface it. Do not swallow the exit code. [Source: run.py lines 53–54, 108]
- [x] **Task 4: Extend CI with the Python gate — `.github/workflows/ci.yml`** (AC: in-scope per 1.6 deferral)
  - [x] 4.1: Add a separate `ingest` job (parallel to the existing Node `ci` job) that runs only when `packages/ingest/**` changes (path filter) — or always, if a path filter complicates the required-check setup; prefer a dedicated job so the Node check stays independent. [Source: ci.yml; 1-6 deferred note]
  - [x] 4.2: Steps: checkout → `astral-sh/setup-uv@v3` (Python 3.12) → `uv sync` → `uv run ruff check .` · `uv run black --check .` · `uv run mypy ingest` · `uv run pytest`, all with `working-directory: packages/ingest`. Mirror the gate in README.md exactly. [Source: README.md lines 37–43]
  - [x] 4.3: Do not alter the existing Node `ci` job's steps. Keep `permissions`, `concurrency`, and trigger branches consistent with the current file. [Source: ci.yml lines 1–13]
- [x] **Task 5: Operational documentation — `packages/ingest/README.md`** (AC: 1, 3, 5, 6)
  - [x] 5.1: Document the daily cron (when it runs, what window, how to trigger manually via `workflow_dispatch`), the required GitHub Actions **repository secrets** (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BRAWLIQ_ENV`, `SENTRY_DSN`), and the `--since-days` flag.
  - [x] 5.2: Note the **first full backfill is a manual one-off** (`--since <early-date>`), NOT the cron — the daily cron deliberately uses a 7-day window so it stays small and polite (AR5). [Source: run.py default `date.min` caveat; deferred-work 1.6]
  - [x] 5.3: Note the queryable "latest successful run" SQL for the admin dashboard (Story 6.2): `select max(finished_at) from ingest_runs where status = 'success'`. [Source: schema.ts lines 163–171]
- [x] **Task 6: Gate green** (AC: all)
  - [x] 6.1: Python gate run locally from `packages/ingest/`: `ruff check` ✅, `black --check` ✅ (25 files), `pytest` ✅ (51 passed). ⚠️ `mypy` could **not** be executed — the compiled mypy binary access-violates (exit 0xC0000005 / SIGSEGV) on *any* input on this machine (reproduced on `x: int = 1` across mypy 1.20.2 and 2.1.0, original and fresh temp venvs) — a local environment crash unrelated to this story's code. Enforced on Linux by the new CI `ingest` job. See Debug Log. [Source: README.md lines 37–43]
  - [x] 6.2: Validate the two workflow YAMLs parse (e.g. `python -c "import yaml,sys; yaml.safe_load(open(p))"` for each, or an equivalent linter). No secrets are committed; only `${{ secrets.* }}` references. [Source: AC#6]

## Dev Notes

### Architecture compliance (guardrails the dev MUST follow)

- **Reuse the run loop — do NOT rebuild ingestion.** The fetch→parse→validate→upsert pipeline, `ingest_runs` lifecycle, Sentry capture, and exit-code contract are all done in Story 1.7. Net-new code is tiny: one CLI flag (`--since-days`), two YAML workflows, and README prose. Resist adding retry/scheduling logic in Python — scheduling is the cron's job. [Source: run.py; 1-7 File List]
- **Secret key, not service_role (CRITICAL).** The epic AC says "service-role key" — that is legacy terminology. This project authenticates with the **new secret key** `SUPABASE_SECRET_KEY` (`sb_secret_…`), enforced in `config.py` and documented in the README. The GitHub Actions secret MUST be named/sourced accordingly. Using a legacy `service_role` JWT will work against PostgREST but violates the project's key standard and the env contract. [Source: config.py lines 7–9, 32–33; memory `supabase-new-api-keys`]
- **Anti-bot solver is load-bearing in CI.** GitHub-hosted runners use datacenter IPs, so ufcstats.com serves the SHA-256 proof-of-work interstitial on the scheduled run — exactly the case Story 1.7's `sources/_challenge.py` solves transparently in `IngestSource._get`. No extra work, but know that a green local run (residential IP, no challenge) and a green cron run (datacenter IP, challenge solved) exercise different paths. [Source: 1-7 Task 0; sources/_challenge.py; sources/base.py lines 123–135]
- **Sentry capture already exists; this story makes it fire in prod.** `init_observability` binds `request_id` + sets it as a Sentry tag; `run.py` calls `sentry_sdk.capture_exception` on per-target and systemic failures. The only reason it wouldn't alert today is a missing `SENTRY_DSN` — so the deliverable is wiring the secret, not new capture code. Sentry init is a no-op when the DSN is unset (local dev stays quiet). [Source: observability.py lines 39–59; run.py lines 90–97; config.py lines 39–40]
- **Worker stays synchronous & polite.** Do not parallelize or raise the rate limit to "fit the cron window." A 7-day window is a handful of events; the 30-minute timeout is ample at 1.5 rps. [Source: base.py lines 9–11, 57–75; config.py lines 47–48]
- **`updated_at` is trigger-owned; no DDL.** This story writes no new columns and no migrations. [Source: schema.ts lines 19–25]

### `--since-days` semantics & the "30 days forward" clause

- `--since-days N` sets `since = today(UTC) − N days`. The discover filter in `UFCStatsSource.discover` skips only events with `event_date < since`; it has **no upper bound**, so future/upcoming events in the source listing are already included. The epic's "plus 30 days forward" is satisfied by *not* filtering future events — not by a separate forward query. [Source: sources/ufcstats.py discover; epics.md line 620]
- **Reality of the source listing:** `statistics/events/completed?page=all` lists past events plus the **single next upcoming event** (the `_type_first` row, now captured after the 1.7 review patch). A multi-event "next 30 days" forward calendar would need a separate upcoming-events discovery source — that is **not** in scope here; the AC is met by the lower-bound-only filter. Flag for a future growth story if richer forward coverage is wanted. [Source: 1-7 Review Findings (type_first patch); parsers/ufcstats.py parse_events_list]

### GitHub Actions specifics (verify exact action versions at impl time)

- **uv on the runner (recommended) over the Dockerfile.** `astral-sh/setup-uv@v3` installs uv and can provision Python 3.12; then `uv sync` + `uv run …` from `packages/ingest`. This matches the local gate commands and avoids an image build per cron tick. The repo's `packages/ingest/Dockerfile` exists for containerized deploys but is **not required** by this story — its header comment ("Built/deployed by Story 1.8's CI") predates this decision; running uv directly is simpler and faster for a cron. Mention the chosen approach in the workflow header. [Source: packages/ingest/Dockerfile; README.md lines 18–31]
- **Existing CI conventions to mirror** (`.github/workflows/ci.yml`): `permissions: contents: read`, a `concurrency` group with `cancel-in-progress`, triggers on `[main, dev]`, `actions/checkout@v4`. Keep the new cron file consistent (though the cron should **not** `cancel-in-progress` against itself across days — use a distinct concurrency group or omit cancel). [Source: ci.yml lines 1–18]
- **Secrets are repo-level** (Settings → Secrets and variables → Actions). The workflow references `${{ secrets.SUPABASE_URL }}`, `${{ secrets.SUPABASE_SECRET_KEY }}`, `${{ secrets.SENTRY_DSN }}`; `BRAWLIQ_ENV` can be a literal `production` env value or a secret. Never echo secrets in logs. [Source: AC#6; config.py]
- **Cron caveat:** GitHub Actions scheduled workflows can be delayed under load and are disabled automatically after 60 days of repo inactivity — fine for active development; note it in the README. [Source: GitHub Actions docs — verify at impl time]

### Testing standards

- Python gate unchanged in spirit: `ruff check` · `black --check` · `mypy ingest` (strict) · `pytest`, via `uv run`, from `packages/ingest/`. New `--since-days` logic gets unit tests in `tests/test_run.py`; **no live network / no live Supabase** (reuse `ingest_env`, `httpx_mock`, `FakeDB`, `FakeStorage`). [Source: tests/conftest.py; tests/test_run.py; pyproject.toml]
- Do not assert against the real wall clock in `--since-days` tests — inject/parametrize a fixed reference date or assert the delta, so the test is deterministic. `Date.now()`-style nondeterminism is a flaky-test trap. [Source: tests/test_run.py existing patterns]
- Workflow YAML is validated by parse-check + review, not by executing the cron in CI (you cannot run a real scheduled scrape in the test job). [Source: AC#6]

### Previous-story intelligence (Story 1.7 — the direct predecessor)

- **Story 1.7 is `done`; the worker is end-to-end and green** (ruff/black/mypy-strict/46 pytest). The CLI entrypoint, `ingest_runs` lifecycle, Sentry capture, exit codes, and the anti-bot solver all exist — 1.8 schedules and observes them, it does not re-implement them. [Source: 1-7 Completion Notes + Review Findings]
- **`run.py` currently exposes only `--source` and `--since`** (`build_parser`, lines 33–50). `--since` parses `YYYY-MM-DD`; default effective `since` is `date.min`. Add `--since-days` alongside, mutually exclusive with `--since`. [Source: run.py lines 24–50, 61]
- **The worker returns exit `0`/`1`** (`main` returns `1` on systemic failure; per-target failures are logged+skipped and still exit `0`). The cron must propagate this. [Source: run.py lines 88–108]
- **`raw-scrapes` Storage bucket (private) must exist before the first live cron run** — carried forward unresolved from 1.6/1.7. The scheduled run archives raw HTML and will fail to archive without it. Create it in the Supabase dashboard before enabling the schedule (or before the first `workflow_dispatch`). Tests fake Storage and don't need it. [Source: 1-6/1-7 carry-forward; README.md lines 60–65]
- **supabase-py uses `SUPABASE_URL` + secret key over PostgREST/HTTP** — it does NOT use `DATABASE_URL`/`DIRECT_URL`. The cron needs only the Supabase URL + secret key (+ Sentry DSN + env tag). [Source: 1-7 Dev Notes; deferred-work story-1.3]

### Project Structure Notes — known discrepancies

- **Repo uses `npm`, not `pnpm`; `packages/ingest/` is a standalone `uv` project**, not a JS workspace member. The cron and CI jobs operate on it with `working-directory: packages/ingest` + uv, independent of the Node toolchain. Don't add it to a JS workspace. [Source: 1-6/1-7 Project Structure Notes; memory `arch-docs-vs-repo-reality`]
- **Workflow files live at repo root** under `.github/workflows/`. The existing `ci.yml` is the only one today; add `cron-ingest-daily.yml` beside it and edit `ci.yml` in place. Do not touch `app/`. [Source: ci.yml location]

### References

- [Source: epics.md#Story-1.8 lines 609–624] — story + acceptance criteria
- [Source: epics.md line 199 (AR5 cron), line 234 (AR25 Sentry→Slack), line 346 (FR4 alerts = Epic 6), lines 1401–1412 (Story 6.4 Slack wiring)]
- [Source: epics.md lines 148 (NFR-R2 ≥99% success/30d), 175 (NFR-O5 ≥30d log retention), 54 (FR1 schedule), 344 (FR2 24h freshness)]
- [Source: packages/ingest/ingest/run.py] — CLI entrypoint to extend (`--since-days`)
- [Source: packages/ingest/ingest/config.py lines 7–9, 28–51] — env contract; secret-key standard
- [Source: packages/ingest/ingest/observability.py lines 26–59] — Sentry init + `request_id` binding
- [Source: packages/ingest/ingest/db.py lines 78–103] — `ingest_runs` start/finish lifecycle (queryable timestamp)
- [Source: app/lib/db/schema.ts lines 163–171] — `ingest_runs` columns + status enum
- [Source: packages/ingest/README.md lines 37–65] — gate commands, env table, `raw-scrapes` bucket setup
- [Source: packages/ingest/Dockerfile] — existing container image (not required by this story)
- [Source: .github/workflows/ci.yml] — existing CI conventions to mirror / extend
- [Source: _bmad-output/implementation-artifacts/1-7-implement-ufcstats-ingest-source.md] — predecessor story (worker end-to-end, exit codes, solver, carry-forwards)
- [Source: memory `supabase-new-api-keys`, `arch-docs-vs-repo-reality`] — secret-key standard; npm/uv reality

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context)

### Debug Log References

- **Runnable gate (from `packages/ingest/`, via `uv run`):** `ruff check .` ✅ (exit 0) · `black --check .` ✅ (25 files, exit 0) · `pytest` ✅ (**51 passed**, exit 0; was 46 + 5 new `--since-days` tests).
- **mypy could not be executed — local environment crash (NOT a code defect).** `uv run mypy ingest` exits with an access violation (Windows `0xC0000005` / `-1073741819`; SIGSEGV `139` via the bash path). Reproduced on the trivial snippet `x: int = 1` (no project code, no pydantic plugin) across **both mypy 2.1.0 and mypy 1.20.2**, in the original `.venv` **and** a fresh venv created outside OneDrive in `%TEMP%`. The compiled (`mypyc`) mypy binary faults on load in this environment — consistent with the OneDrive-synced-`.venv` instability seen all session (uv repeatedly hit `Access is denied` on `*/sboms` dirs and `os error 396` cloud-file hardlink failures; worked around with `UV_LINK_MODE=copy`). This machine cannot currently run mypy regardless of version/venv. **The new CI `ingest` job runs `mypy` on a clean Ubuntu runner**, which is the authoritative typecheck. The `run.py` changes are trivial and statically sound by inspection (`_parse_since_days: str → int`; `_resolve_since(date|None, int|None, date) → date`; `datetime.now(UTC).date()` is `date`).

### Completion Notes List

- **AC1** ✅ `.github/workflows/cron-ingest-daily.yml` — daily `schedule: 0 9 * * *` (09:00 UTC) + `workflow_dispatch`; `permissions: contents: read`; dedicated `cron-ingest-daily` concurrency group with `cancel-in-progress: false` (don't cancel a run across days).
- **AC2** ✅ New `--since-days N` flag in `run.py`, mutually exclusive with `--since` (argparse group). Resolution extracted to a pure, clock-injected helper `_resolve_since(since, since_days, today)` so it is deterministically testable; `main()` passes `datetime.now(UTC).date()`. The cron runs `--since-days 7`; future events are not filtered (lower-bound-only). 5 new unit tests.
- **AC3** ✅ No code change needed — Sentry capture (`sentry_sdk.capture_exception` with `request_id` + `source`) already exists from 1.7. The cron wires `SENTRY_DSN` so capture actually fires in the scheduled run; `init_observability` no-ops when the DSN is unset (local stays quiet).
- **AC4** ✅ Slack delivery is left to Sentry-dashboard config / Story 6.4 as specified — **no Slack code added**. The worker only ensures failures reach Sentry with context and the job exits non-zero (job shows red).
- **AC5** ✅ No schema change. Documented the queryable `select max(finished_at) from ingest_runs where status='success'` in the README for the Story 6.2 admin dashboard.
- **AC6** ✅ Workflow injects `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SENTRY_DSN` from `${{ secrets.* }}` and `BRAWLIQ_ENV=production`. Used the **secret key** (`SUPABASE_SECRET_KEY`), explicitly **not** a legacy `service_role` key (epic prose vs. project standard). No secrets committed.
- **CI gate (1.6 deferral)** ✅ Added a parallel `ingest` job to `.github/workflows/ci.yml` running `uv sync --extra dev` then ruff/black/mypy/pytest with `working-directory: packages/ingest`. Always-runs (no path filter) so a required check never silently skips. Node `ci` job untouched.
- **Verification:** both workflow YAMLs parse (`yaml.safe_load` OK). Runtime cron uses `uv sync` (runtime only); CI uses `uv sync --extra dev` (dev is a PEP 621 extra, not installed by default).
- **Carry-forward (operational):** create the private `raw-scrapes` Supabase Storage bucket and add the three GitHub Actions repository secrets before enabling the schedule / first live `workflow_dispatch`.
- **⚠️ Open caveat for review:** local mypy is unverified (machine crash, above) — confirm via the CI `ingest` job on the PR, or a working local mypy, before merge.

### File List

NEW:
- .github/workflows/cron-ingest-daily.yml

EDIT:
- .github/workflows/ci.yml
- packages/ingest/ingest/run.py
- packages/ingest/tests/test_run.py
- packages/ingest/README.md

## Change Log

| Date | Change |
|---|---|
| 2026-06-13 | Story 1.8 implemented: daily cron workflow (`cron-ingest-daily.yml`), new `--since-days` CLI flag + `_resolve_since` helper (5 tests), Python quality-gate job added to `ci.yml`, README scheduling/secrets/backfill docs. Sentry capture reused (Slack routing → 6.4); no migrations. Runnable gate green (ruff/black/**51 pytest**); mypy unrunnable locally due to a machine-level mypyc crash (enforced by the new CI job). Status → review. |
