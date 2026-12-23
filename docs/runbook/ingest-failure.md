# Ingest Failure Runbook (Story 6.6)

What to do when the UFCStats ingest stops producing fresh, correct data. See
`docs/admin-ingest.md` for how the dashboard itself works and `docs/admin-cache.md` for the purge
page referenced below.

## Detection

Either of these means something is wrong:

- **Sentry**, tagged `service: ingest` (Story 6.4), routed to `#brawliq-alerts`. `run.py` has three
  capture points — a single target's scrape failing, a systemic (whole-run) failure, and a
  `finish_run` failure — all `sentry_sdk.capture_exception`, so a real exception always reaches
  Sentry. See `docs/alerting.md` for how that reaches Slack.
- **`/admin/ingest`** shows a source as **Failing** or **Stale**. The dashboard _derives_ this
  (`deriveJobStatus`, `app/lib/ingest/status.ts`) rather than reading a stored status directly:
  `running` for more than 45 minutes reads as Stale (the worker likely crashed without finishing),
  and no successful run in the last 36 hours reads as Stale even if the latest run itself
  "succeeded" with zero useful output. Don't wait for a Slack alert if you're already looking at the
  dashboard — Stale can appear without ever raising an exception.

## Immediate actions

1. Open `/admin/ingest`. Expand **Inspect** on the affected source to read its recent runs and the
   error text (already redacted and capped at 1000 characters — safe to read, never raw).
2. **Decide what kind of failure this is** before doing anything else:
   - A **parser break** — UFCStats changed the HTML structure of a page this scraper depends on.
     This is Journey 5's scenario (Priya's Sunday-morning incident) and the one worth a code fix.
   - A **transient failure** — a network blip, a timeout, a rate limit. The real precedent: during
     Story 6.3's own live verification, a dispatched run failed with
     `ConnectError('[Errno 104] Connection reset by peer')` — judged transient and out of scope to
     chase. Don't open a parser investigation for an error shape like this; re-running is usually
     enough.
3. **If it's a parser break**: patch the parser in `packages/ingest`, deploy the fix, then re-run
   (next step). Patching without re-running fixes nothing users can see yet.
4. **Re-run the source** from `/admin/ingest`'s Re-run button. It dispatches the scheduled
   `cron-ingest-daily.yml` GitHub Actions workflow (Story 6.3) rather than running anything
   synchronously. Two constraints to know before clicking it:
   - **5-minute cooldown**, derived from the `admin.ingest.rerun` audit trail — a second click
     inside that window is refused, not queued.
   - **Only sources in `INGEST_SOURCES`** (today: `ufcstats` alone) can actually be dispatched this
     way. A source that appears on the dashboard only because a manual run or a dev fixture wrote a
     row to `ingest_runs` is _visible_ but **not** re-runnable from this button — the button simply
     won't render for it.
5. Confirm success via the dashboard's own 30-second auto-refresh (visible tab) rather than
   refreshing by hand repeatedly.

## If pages still look stale after a successful re-run

Use `/admin/cache` to purge **only** the specific pages that changed — the affected
`event:<slug>`, `fighter:<slug>`, and/or `fight:<event-slug>:<matchup-slug>` entity tags — not
"Purge everything." This is Journey 5's own resolution: _"she triggers a targeted cache purge for
the affected event and fighter pages. Within five minutes, users see correct data."_ A mass purge
right now, on top of a fresh re-run, is exactly the kind of avoidable load spike
`docs/runbook/cache-stampede.md` warns about — it fixes nothing an entity-scoped purge wouldn't
already fix.

## Post-incident hygiene

1. Confirm the re-run was audited: `/admin/audit`, filter `action = admin.ingest.rerun`. It should
   be there regardless of whether the dispatch itself ultimately succeeded or failed (both outcomes
   are audited, Story 6.3).
2. **If the root cause was a parser/HTML change**: add a regression test against the new HTML
   pattern to `packages/ingest`'s test suite before closing the incident out. This is Journey 5's
   own resolution step, not optional polish — without it, the exact same break recurs the next time
   UFCStats changes that page again.
3. Update this file if the incident revealed something it didn't already cover.

## Related

- `docs/admin-ingest.md` — how the dashboard and derived status work.
- `docs/admin-cache.md` — the purge page referenced above.
- `docs/admin-audit.md` — the audit log viewer referenced above.
- `docs/alerting.md` — the Sentry → Slack pipeline this runbook's detection step relies on.
