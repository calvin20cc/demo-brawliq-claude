# ML Outage Runbook (Story 6.6)

What to do when fighter/fight/comparison pages stop getting fresh predictions. See
`docs/runbook/ml-service-deploy.md` for how predictions are actually produced and
`docs/runbook/model-retraining.md` for the model behind them.

## The architecture fact that shapes this whole runbook

**Fighter and fight pages never make a synchronous web → ml-service call** (confirmed in Story
4.10 by an exhaustive search of `app/` at the time: zero `fetch()`, zero `ML_SERVICE_URL`
reference). They only ever read `predictions`/`model_calibration`/`prediction_outcomes` rows via
plain Drizzle queries — never asking the ML service for anything in real time. Predictions for
those pages are written **ahead of time** by `cron-predict-daily.yml`
(`python -m ml_service.predict_upcoming`) — the actual, relied-on path; the always-on Railway
service described in `ml-service-deploy.md` is the explicitly non-default alternative for whoever
wants fights predicted within minutes of creation instead of by the next day's cron run.

**One exception, added after this runbook was first written:** the fighter-comparison tool
(`/compare/[league]/[fighterA]/[fighterB]`) _does_ make a live call —
`app/lib/ml/predictMatchup.ts` hits `GET /v1/predict/matchup` on every page view, never cached.
This exists because the comparison tool lets a user pick any two fighters, not just ones with a
real scheduled/completed fight between them, so there is no `fight_id` to pre-batch a prediction
for ahead of time the way the cron job does. It requires the always-on service (`ML_SERVICE_URL`

- `ML_SERVICE_API_KEY` configured in the web app's environment) — without it, or if the call
  fails/times out, the comparison page's prediction bar gracefully degrades to the same
  "temporarily unavailable" state described below (NFR-R3), not an error.

For fighter/fight pages, there is still **no live health check to fail** — every signal below for
those pages is a downstream proxy for "the pipeline that writes predictions stopped working," not
a direct observation of it. The comparison tool's live call is the one path in this codebase where
a request-time failure is directly observable (see Detection, below) rather than inferred.

## Detection

Two signals, in order of how fast they tell you something is wrong — neither is a dashboard:

1. **`cron-predict-daily.yml`'s own GitHub Actions run history — the primary signal.** If the
   predict job itself crashes, **this is the only place that shows it today.**
   `predict_upcoming.py`'s `main()` catches its own top-level exception, logs it
   (`log.error("predict_upcoming_failed", ...)`), and returns exit code 1 — it does **not** call
   `sentry_sdk.capture_exception`. A failed run shows red in Actions and nowhere else. (This is a
   known, accepted gap — see "What this runbook does not cover," below.)
2. **Sentry, tagged `service: web`, message `ml_prediction_unavailable`** (Story 4.10) — a lagging
   secondary signal. `fight.ts` captures this (non-fatal, `level: "warning"`) when it resolves a
   `scheduled`/non-`completed` fight with no `predictions` row. Because `getFightPageData()` is a
   `"use cache"` function, this only fires on a **cache miss** for that specific fight — it can
   trail the real failure by hours, bounded by `cacheLife("days")`, and only fires at all if someone
   actually requests an affected page. It will never fire for a fight nobody looks at.

Sentry events tagged `service: ml-service` (from `api.py`, `training/train.py`,
`training/build_dataset.py`) are a different signal again — they cover the **training/serving**
side of the Python service, not the scheduled predict job specifically. Check them for the upstream
root cause (e.g. a model failed to publish) once you already know something's wrong.

3. **Sentry, tagged `service: web`, message `ml_matchup_prediction_unavailable`** — the
   comparison tool's own signal, distinct from `ml_prediction_unavailable` above. Fires
   immediately on every failed live call (`app/lib/ml/predictMatchup.ts`'s `catch` block) —
   unlike the cache-miss-gated signal above, this is a direct, real-time observation, not a lagging
   proxy. It does **not** fire for a 422 (either fighter has <3 prior fights) — that's a real,
   expected "no confident pick" state, not an outage, so it's silently treated as unavailable with
   no Sentry report, same as `predict_upcoming.py`'s own insufficient-history skip.

## What this runbook does not cover (by design, not oversight)

`predict_upcoming.py`'s own crash not reaching Sentry is a real, verified gap in this codebase —
confirmed by reading its `except Exception` block directly. Story 6.6 chose to **document it
rather than fix it**: closing it is a one-line, low-risk change
(`sentry_sdk.capture_exception(exc)` in that same except block), but it's a behavior change, and a
documentation story doesn't get to make one unasked. If this gap causes a real incident, that's
the moment to close it — update this file alongside the fix.

## User-facing symptom during the outage

Nothing breaks — this is engineered in (NFR-R3), not something to react to:

- A fighter/fight/comparison page for a fight that should have a prediction but doesn't shows
  `NoConfidentPick` with **"Prediction temporarily unavailable"** instead of erroring or showing
  nothing.
- A page with an existing-but-aging prediction instead shows a small **"Prediction last updated
  {time} ago"** freshness kicker (computed from `prediction.generatedAt`), so a stale-but-present
  prediction is visibly dated rather than silently presented as current.

## Immediate actions

There is no `/admin/ml-service`-style dashboard and no table tracking predict-job runs — unlike
ingest, this pipeline has no in-repo operational surface at all today.

1. Check `cron-predict-daily.yml`'s run history directly on GitHub (Actions tab) for a failed or
   missing recent run.
2. Check Sentry for `service: ml-service` tagged events around the same time, for the upstream
   root cause (no published model to load, a Supabase write failure, etc.) — see
   `docs/runbook/model-retraining.md` if the issue traces back to the model artifact itself.
3. Once the pipeline is confirmed healthy again and has produced fresh predictions, go to
   `/admin/cache` and purge the **`predictions`** preset tag immediately. Without this step,
   affected pages only pick up the new predictions whenever their own `cacheLife("days")` window
   would have expired naturally anyway — potentially a multi-day wait for a page nobody happens to
   revisit. (This purge step is irrelevant to the comparison tool's `ml_matchup_prediction_unavailable`
   signal — that path is never cached, so once the live service/model is healthy again, the very
   next page view just works, with nothing to purge.)
4. If the alert is `ml_matchup_prediction_unavailable` specifically: confirm the always-on
   ml-service instance is actually up (it's the non-default deploy — see `ml-service-deploy.md`)
   and that `ML_SERVICE_URL`/`ML_SERVICE_API_KEY` are still correctly set in the web app's
   environment. A misconfigured or expired API key looks identical to the service being down from
   this signal alone — check the ml-service's own logs/Sentry for a 401 before assuming an outage.

## Post-incident hygiene

- No audit row is written for the outage signal itself — `captureMessage` is a Sentry event, not an
  admin action.
- If recovery included an `/admin/cache` purge (step 3 above), **that** is audited
  (`admin.cache.purge`) — confirm it on `/admin/audit` the same way `docs/runbook/ingest-failure.md`
  does for a re-run.
- A regression test, if the root cause warrants one, belongs in `packages/ml-service`'s own test
  suite and depends entirely on what actually broke — don't add a generic one for the sake of
  checking a box.

## Related

- `docs/runbook/ml-service-deploy.md` — how predictions are actually produced (cron vs. Railway).
- `docs/runbook/model-retraining.md` — the model artifact behind them.
- `docs/admin-cache.md` — the `predictions` tag purge referenced above.
- `docs/alerting.md` — the Sentry → Slack pipeline the secondary signal above relies on.
