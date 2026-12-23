# Sentry → Slack alerting (Story 6.4)

How ingest failures and high-severity application errors reach `#brawliq-alerts` in Slack.

## What's code, what's configuration

Sentry is already wired into all three services — nothing here adds a new `capture_exception`/
`captureException` call site:

- **`packages/ingest`** (`run.py`): every target failure, systemic failure, and `finish_run` failure.
- **`packages/ml-service`** (`api.py`, `training/train.py`, `training/build_dataset.py`).
- **Web** (`instrumentation.node.ts`, `instrumentation.edge.ts`, consent-gated browser init in
  `app/lib/analytics/sentryClient.ts`): Next.js's own auto-instrumentation captures unhandled
  server/client exceptions.

The only code this story adds is an explicit **`service`** tag (`"ingest"` / `"ml-service"` / `"web"`)
on every Sentry event, set once per process at the existing `init_observability()`/`Sentry.init()`
call sites — so a Slack alert says which service raised it, whether or not all three land in the
same Sentry project.

**Routing those events to Slack, and rate-limiting the noise, is Sentry-dashboard configuration —
not application code.** Installing Sentry's Slack integration requires a one-time OAuth consent
inside the target Slack workspace, which can't be scripted. This doc is the durable record of that
configuration, since Sentry/Slack dashboard state isn't version-controlled.

## Configuration (performed by Calvin — see Completion Notes for status)

1. **Project topology**: confirm whether web/ingest/ml-service share one Sentry project or are
   three separate ones. This decides whether step 3 needs one alert rule or three.
2. **Slack integration**: Sentry org settings → Integrations → Slack → connect to the workspace that
   owns `#brawliq-alerts`.
3. **Alert rule(s)**, per project:
   - Condition: **a new issue is created**, scoped to `environment:production` (local/preview noise
     is excluded).
   - Action: **send a Slack notification** to `#brawliq-alerts`.
   - **Action Interval** (the anti-spam throttle): **once per hour per issue** — frequent enough that
     an ongoing outage still gets occasional reminders, rare enough that a flapping source doesn't
     spam the channel every cron run.
4. **Test**: use Sentry's "send a test notification" for each rule and confirm it lands in
   `#brawliq-alerts` before calling this done.

## Why not custom fingerprinting

Sentry already groups events into issues by stack trace (its own fingerprint), and the Action
Interval throttle above is already per-issue. Adding custom `set_fingerprint` grouping now, before
anyone has seen what real ingest failures actually group into, risks over- or under-merging distinct
problems with no data to guide the call. Revisit only if real alerts turn out poorly grouped.

## Runbook link

The epic's AC asks for the Sentry issue text to link to recovery steps. As of Story 6.6, the real
runbook files exist — point each alert rule's Slack-visible link (or Sentry's own "Resource Links")
at:

- **`service: ingest`** events → `docs/runbook/ingest-failure.md`
- **`service: web`** events tagged `ml_prediction_unavailable`, and **`service: ml-service`**
  events generally → `docs/runbook/ml-outage.md`

(Assuming this repository is public: `https://github.com/calvin20cc/demo-brawliq-claude/blob/main/docs/runbook/<file>.md`.)

This is a Sentry-dashboard edit — the alert rule(s) already exist (above); updating where they link
is not a code change, the same posture as creating them was. **Not done by Story 6.6's code** —
Calvin still has to make this edit and confirm it, the same way Task 3 of Story 6.4 was never
"done" by code alone.

There is no Sentry alert to repoint for a cache stampede or an auth incident
(`docs/runbook/cache-stampede.md`, `docs/runbook/auth-incident.md`) — neither has a Sentry capture
point today, so there is nothing here to link from. Both runbooks say so themselves rather than
pretending otherwise.

## Deliberately out of scope

No Slack SDK, webhook, or bot token lives in this repo — the integration is entirely between Sentry
and Slack's own apps. If the app ever needs to post to Slack directly (not via Sentry), that's a
different, new integration. Audit-log and operational runbook UX are 6.5/6.6, not this doc.
