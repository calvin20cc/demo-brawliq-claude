# Admin ingest dashboard (`/admin/ingest`, Story 6.2)

Admin-only (see `docs/runbook/admin-access.md`). Shows, per ingest source, whether the worker is
healthy and what its recent runs did, and lets an admin manually re-run a failing/stale source
(Story 6.3). Cache purge is a separate page, `/admin/cache` (see `docs/admin-cache.md`).

## Statuses

`ingest_runs.status` only stores `running | success | failed`. The dashboard **derives** the status
(`deriveJobStatus`, `app/lib/ingest/status.ts`) from the newest run and the last successful run:

| Latest run                         | Dashboard status                |
| ---------------------------------- | ------------------------------- |
| none recorded                      | **Stale** ("No runs recorded")  |
| `running`, started ≤ 45 min ago    | **Running**                     |
| `running`, started > 45 min ago    | **Stale** ("never finished")    |
| `failed`                           | **Failing**                     |
| `success`, last success ≤ 36 h ago | **Healthy**                     |
| `success`, last success > 36 h ago | **Stale** ("No successful run") |

- **Why "running" has an age limit:** a worker that crashes (or whose `finish_run` call fails) leaves
  its row `running` forever. A days-old `running` row must never read as Running.
- **Thresholds** live in `status.ts` (`STALE_AFTER_HOURS = 36`, `RUNNING_MAX_MINUTES = 45`). The cron
  is daily at 09:00 UTC but observed start times drift by ~6 h, and the workflow's timeout is 30 min.
  Tighten them only if the schedule changes.
- The newest information wins: a failed latest run is **Failing** even if an older success is recent
  (the success time is still shown); a fresh in-flight run shows **Running** even after a failure.

## Which sources appear

`INGEST_SOURCES` in `app/lib/ingest/sources.ts` (currently `["ufcstats"]`) **plus** any other source
name present in `ingest_runs`, so a manual run is never hidden. A scheduled source that has never run
still appears (as Stale).

**Adding a source = two places:** the Python registry (`packages/ingest/ingest/sources/__init__.py`,
`SOURCES`) and `INGEST_SOURCES` if it is scheduled. `example` is a dev fixture and is not listed.

## How it works

- Server-rendered and **uncached** (live operational data). `getIngestDashboard()`
  (`app/lib/db/queries/ingestRuns.ts`) is one bounded query: the last 10 runs per source via a window
  function. It uses the plain `db` (role `postgres`), so every caller must have passed
  `requireAdmin()` first — the page does (`IngestDashboardContent`).
- **Refresh:** `IngestAutoRefresh` calls `router.refresh()` every 30 s while the tab is visible
  (paused when hidden) and has a manual **Refresh** button. No ingest data is fetched by the client.
- **Inspect:** each row is a native `<details>`; it opens to the last 10 runs (started, duration,
  outcome, records, error). Open/closed state survives the auto-refresh.
- **Error text** (`ingest_runs.error` = the worker's `repr(exc)`) can embed URLs, hosts and ids. It is
  run through `redact()` and capped at 1,000 characters **in the query layer** (the row preview is
  160), and rendered as escaped text only. It is never logged.
- All times are UTC.

## Trust

`ingest_runs` is closed to the publishable-key roles (`anon`/`authenticated`) since migration `0015`;
only the worker (secret key) and the app (Drizzle as `postgres`) can write it. Before `0015` (applied
2026-12-20) the table was anon-writable, so rows from before that date were not tamper-proof.

## When it says Stale or Failing

Open the row, read the error, and check the `cron-ingest-daily` workflow run. A runbook
(`docs/runbook/ingest-failure.md`) arrives with Story 6.6. A **Re-run** button appears on
Failing/Stale cards — see below.

## Re-run (Story 6.3)

**Scope cut:** there is no per-event re-run. The ingest CLI has no `--event-id` flag — a re-run just
dispatches the same scheduled job (`cron-ingest-daily.yml`'s `workflow_dispatch`), which re-ingests
the same rolling window the cron job already uses (`--since-days`). This is the whole reason the
button only appears for `failing`/`stale` sources: a healthy source has nothing to gain from
replaying the same window.

**Why GitHub Actions, not a direct call:** the Python worker (`packages/ingest/`) is not deployed
anywhere that can run synchronously from a Vercel Server Action — it only runs in GitHub Actions.
`rerunIngestSource` (`app/actions/adminIngest.ts`) calls `triggerIngestWorkflow()`
(`app/lib/ingest/githubDispatch.ts`), which POSTs to GitHub's
`workflows/{file}/dispatches` REST endpoint using a fine-grained PAT
(`GITHUB_ACTIONS_TOKEN`, see `.env.example`) scoped to `Actions: write` on this repo only. GitHub's
`dispatches` endpoint returns `204` with no run id, so the dashboard does **not** try to correlate a
specific Actions run to a specific click — `ingest_runs` (already polled every 30 s) is the ground
truth for whether it worked. If `GITHUB_ACTIONS_TOKEN` is unset, the action fails closed with a
"not configured" message instead of calling GitHub.

**Cooldown:** re-run is refused for 5 minutes after a successful dispatch of the same source
(`wasRecentlyDispatched()`, `app/lib/ingest/rerun.ts`), derived from the `admin.ingest.rerun` rows
already written to `audit_log` on every dispatch (success or failure) — no new table. This covers the
gap between a successful dispatch and the worker's own `ingest_runs` row appearing (which can take
minutes: runner provisioning, `uv sync`, anti-bot solve), during which the dashboard would otherwise
still show the source as `failing`/`stale` and let an admin fire off repeated dispatches.

**Concurrency:** the underlying workflow already guards against overlap — a second dispatch while one
is in flight queues rather than cancelling or racing (`concurrency.cancel-in-progress: false` in
`cron-ingest-daily.yml`).

**Auditing:** only an actual dispatch attempt writes an `admin.ingest.rerun` audit row
(`payload_jsonb: {source, status: "dispatched" | "failed"}`) — a refusal before that point (not
admin, source not failing/stale, within cooldown) is not audited, since nothing was dispatched and
there is nothing new to record.
