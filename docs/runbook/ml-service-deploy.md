# Deploying the ML service to Railway

The service (`packages/ml-service`) is a FastAPI app. At startup it downloads the newest model from
the private `model-artifacts` Supabase bucket; every 5 minutes it predicts scheduled fights that were
created since it started and upserts them into `predictions`.

## One-time setup

```bash
cd packages/ml-service
npx @railway/cli login            # opens a browser
npx @railway/cli init             # create a project (or `link` to an existing one)
```

Generate the two shared secrets (keep them out of git):

```bash
openssl rand -hex 32   # ML_SERVICE_API_KEY
openssl rand -hex 32   # WEBHOOK_SECRET
```

Set the variables on the service (Railway dashboard → Variables, or `railway variables --set`):

| Variable              | Value                                                                 |
| --------------------- | --------------------------------------------------------------------- |
| `BRAWLIQ_ENV`         | `production`                                                          |
| `SUPABASE_URL`        | your project URL (same as `NEXT_PUBLIC_SUPABASE_URL`)                 |
| `SUPABASE_SECRET_KEY` | the `sb_secret_…` key (bypasses RLS — server only)                    |
| `ML_SERVICE_API_KEY`  | generated above — guards `/v1/*`                                      |
| `WEBHOOK_SECRET`      | generated above — guards `/webhooks/fights`                           |
| `WEB_BASE_URL`        | _(optional)_ the Vercel URL; with the next line, refreshes site pages |
| `REVALIDATE_SECRET`   | _(optional)_ must equal the web app's `REVALIDATE_SECRET`             |
| `SENTRY_DSN`          | _(optional)_                                                          |

**The service refuses to start in production without `ML_SERVICE_API_KEY` and `WEBHOOK_SECRET`.**
Without them `/v1/*` and the webhook would be unauthenticated on a public URL.

Deploy and expose it:

```bash
npx @railway/cli up --service <service-name>     # builds packages/ml-service/Dockerfile
npx @railway/cli domain                          # public URL
curl https://<domain>/health                     # {"status":"ok","service":"ml-service"}
```

The image installs the exact versions in `uv.lock`. Keep it that way: the published model is a pickle, and
loading it under a different scikit-learn/xgboost than it was trained with gives invalid results
(sklearn logs `InconsistentVersionWarning`). If you upgrade dependencies, retrain and republish.

The poll loop does not need a public URL, so none has to be generated; add one (`railway domain`) only
if something needs to call `/v1/*`.

`railway.toml` sets the Dockerfile builder, the `/health` check (180 s: the model is downloaded at
startup) and restart-on-failure. The container listens on Railway's `$PORT`.

## What keeps predictions flowing

- **New fights:** the poll loop (every 5 min) predicts scheduled fights created _after the service
  started_. The daily ingest inserts new fights, so they are picked up within minutes.
- **Fights that already existed before the first start, or were created while the service was down,
  are not picked up.** Backfill them once (see below).
- **`/webhooks/fights` is not wired up.** It expects `Authorization: Bearer <unix-ts>.<HMAC-SHA256 of
"ts.body">` (60 s window). Supabase's built-in database webhooks cannot sign requests that way, and
  nothing in the repo sends it yet. Polling covers new fights, so this is optional.
- A fighter needs at least 3 prior fights; fights with debutants get no prediction (by design).

## Backfilling existing fights

Run from `packages/ml-service` with `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `BRAWLIQ_ENV` set. For
every upcoming scheduled fight, call `_generate_and_store_prediction(fight_id, model, metadata)` from
`ml_service.routers.webhooks` (idempotent upsert on `fight_id, model_version`), using the model from
`ml_service.api._load_model`. This was done once on 2026-12-16 for the Jan 16 2027 card.

## Publishing a new model

See `docs/runbook/model-retraining.md`. The service loads the newest `.joblib` at startup, so
**redeploy (or restart) the service after publishing**, or pin one with `ACTIVE_MODEL_PATH`.
