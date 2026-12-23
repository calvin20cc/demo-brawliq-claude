# BrawlIQ Ingest Worker

Python worker that fetches MMA stats pages, archives the raw HTML, parses and
upserts canonical rows into Supabase, and runs daily on a GitHub Actions cron
(`.github/workflows/cron-ingest-daily.yml`). Standalone Python project — **not** a
Node workspace member.

## Status (Story 1.6 — foundation)

This story ships the **plumbing only**: the `IngestSource` contract, a
rate-limited HTTP client with a custom User-Agent, raw-HTML archival to Supabase
Storage, the supabase-py write client, JSON logging, and Sentry wiring. The
UFCStats source, HTML parsers, Pydantic record models, and DB upserts land in
**Story 1.7**.

## Toolchain

[`uv`](https://docs.astral.sh/uv/) manages the environment; Python **3.12+**.

```bash
cd packages/ingest
uv venv                       # create .venv
uv pip install -e ".[dev]"    # install runtime + dev deps
```

### Run

```bash
uv run python -m ingest.run --help
uv run python -m ingest.run --source example --since 2026-01-01
uv run python -m ingest.run --source ufcstats --since-days 7   # rolling window
```

(Story 1.6 `--source example` performs a **dry run** — it resolves the source and
logs the plan without fetching or writing.)

**Date window:** pass either `--since YYYY-MM-DD` (explicit lower bound) **or**
`--since-days N` (last N days; resolves to `today − N`). They are mutually
exclusive. With neither, the worker ingests everything (`date.min`) — useful for a
one-off full backfill, but **not** what the daily cron uses.

### Quality gate

```bash
uv run ruff check .
uv run black --check .
uv run mypy ingest
uv run pytest
```

## Configuration (environment variables)

Set these in `.env.local` (gitignored) / the deploy environment. Shapes are in
the repo-root `.env.example`.

| Var | Required | Purpose |
|---|---|---|
| `SUPABASE_URL` | ✅ | Supabase project URL (same value as `NEXT_PUBLIC_SUPABASE_URL`). |
| `SUPABASE_SECRET_KEY` | ✅ | Server-only secret key (`sb_secret_…`). **Not** the legacy `service_role`/`anon` key. |
| `BRAWLIQ_ENV` | ✅ | Environment tag for Sentry (`local` / `preview` / `production`). |
| `SENTRY_DSN` | — | Sentry DSN. Unset → Sentry is a no-op. |
| `INGEST_USER_AGENT` | — | Custom scrape User-Agent (sensible default in code). |
| `INGEST_RATE_LIMIT_RPS` | — | Upstream request rate cap (default `1.5`, AR5: 1–2 req/sec). |
| `RAW_SCRAPES_BUCKET` | — | Storage bucket name (default `raw-scrapes`). |

## One-time setup: the `raw-scrapes` Storage bucket

Raw HTML is archived to `raw-scrapes/{source}/{date}/{url-hash}.html` (AR10). The
bucket does **not** exist yet — create it once (Supabase dashboard → Storage →
New bucket → `raw-scrapes`, **private**). Retention is an operational policy
(90 days; indefinite for events) and is not enforced in code here.

## Scheduling & observability (Story 1.8)

The worker runs daily via `.github/workflows/cron-ingest-daily.yml`:

- **Schedule:** `0 9 * * *` (09:00 UTC daily). Also runnable on demand from the
  Actions tab via **Run workflow** (`workflow_dispatch`) — use this to test or to
  kick a backfill.
- **Window:** the cron runs `--since-days 7` (last 7 days). Future events present
  in the source listing are not filtered out (the date filter is a lower bound
  only), so upcoming cards are picked up too.
- **First full backfill is a manual one-off**, not the cron: dispatch the workflow
  (or run locally) with an explicit early `--since YYYY-MM-DD`. The daily cron
  stays on the small 7-day window to remain polite (AR5, 1.5 req/sec).
- **Anti-bot:** GitHub runners are datacenter IPs, so ufcstats.com serves its
  proof-of-work interstitial on the scheduled run; the worker clears it
  transparently (see `ingest/sources/_challenge.py`).

### Required GitHub Actions repository secrets

Settings → Secrets and variables → Actions → **New repository secret**:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Server-only secret key (`sb_secret_…`) — **not** a legacy `service_role` key |
| `SENTRY_DSN` | Sentry DSN for the worker project |

`BRAWLIQ_ENV` is set to `production` directly in the workflow. A missing required
secret makes the run fail fast (see `config.py`).

### Failure alerting

Each run records an `ingest_runs` row (`running` → `success`/`failed`) and returns
a non-zero exit on systemic failure, so a failed run shows red in Actions. Any
exception is sent to **Sentry**, tagged `service: ingest` and with the run's
`request_id` and `source`. Routing those Sentry events to the `#brawliq-alerts`
Slack channel (and rate-limiting them) is Sentry-dashboard configuration, not
worker code — see [`docs/alerting.md`](../../docs/alerting.md) for what's
actually configured, and
[`docs/runbook/ingest-failure.md`](../../docs/runbook/ingest-failure.md) for
what to do when one fires.

### Latest successful run (admin dashboard, Story 6.2)

```sql
select max(finished_at) from ingest_runs where status = 'success';
```
