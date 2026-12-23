# Running the ML predictions

Predictions are produced from a model published to the private `model-artifacts` Supabase bucket
(see `docs/runbook/model-retraining.md`). There are two ways to run them. If predictions have
stopped showing up, see `docs/runbook/ml-outage.md` first.

## Recommended: scheduled GitHub Action (free, no server)

`.github/workflows/cron-predict-daily.yml` runs `python -m ml_service.predict_upcoming` every day at
09:30 UTC (30 minutes after the daily ingest) and on demand (`workflow_dispatch`). It:

1. loads the newest published model from Supabase Storage;
2. finds scheduled fights on upcoming events that have no prediction for that model version;
3. stores one per eligible fight (both fighters need at least 3 prior fights) and exits.

It is idempotent (re-running only fills gaps) and also covers fights that already existed, which the
always-on poll loop below does not. Standard GitHub-hosted runners are free for public repositories.

- **Secrets:** `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (already used by the ingest workflow).
- **Dependencies** are installed with `uv sync --frozen --no-dev`, i.e. exactly the versions in
  `packages/ml-service/uv.lock`. The published model is a pickle; loading it under a different
  scikit-learn/xgboost than it was trained with gives invalid results (sklearn logs
  `InconsistentVersionWarning`). If you upgrade dependencies, retrain and republish.
- **Run it by hand** (from `packages/ml-service`, with `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and
  `BRAWLIQ_ENV` set): `uv run python -m ml_service.predict_upcoming [--since YYYY-MM-DD]`.
- **After publishing a new model** nothing needs restarting: the next run loads the newest artifact and
  predicts every upcoming fight that lacks a prediction for _that_ version.
- Fights with debutants (fewer than 3 prior fights) get no prediction, by design.

## Alternative: always-on service (Railway)

The FastAPI service (`packages/ml-service`, `Dockerfile`, `railway.toml`) downloads the model at startup
and polls every 5 minutes for fights created _after it started_, so new fights get a prediction within
minutes. It needs an always-on host, which is not free long term, and it never predicts fights that
existed before it started (use the command above for those).

```bash
cd packages/ml-service
npx @railway/cli login && npx @railway/cli init
npx @railway/cli add --service ml-service --variables "BRAWLIQ_ENV=production" ...   # see table
npx @railway/cli up --service ml-service --ci
```

| Variable              | Value                                                                 |
| --------------------- | --------------------------------------------------------------------- |
| `BRAWLIQ_ENV`         | `production`                                                          |
| `SUPABASE_URL`        | your project URL (same as `NEXT_PUBLIC_SUPABASE_URL`)                 |
| `SUPABASE_SECRET_KEY` | the `sb_secret_…` key (bypasses RLS — server only)                    |
| `ML_SERVICE_API_KEY`  | `openssl rand -hex 32` — guards `/v1/*`                               |
| `WEBHOOK_SECRET`      | `openssl rand -hex 32` — guards `/webhooks/fights`                    |
| `WEB_BASE_URL`        | _(optional)_ the Vercel URL; with the next line, refreshes site pages |
| `REVALIDATE_SECRET`   | _(optional)_ must equal the web app's `REVALIDATE_SECRET`             |

**The service refuses to start in production without `ML_SERVICE_API_KEY` and `WEBHOOK_SECRET`**: with
them unset `/v1/*` and the webhook would be unauthenticated on a public URL. The image installs from
`uv.lock` for the same pickle-compatibility reason as above. `/webhooks/fights` expects
`Authorization: Bearer <unix-ts>.<HMAC-SHA256 of "ts.body">` (60 s window); Supabase's built-in
database webhooks cannot sign requests that way and nothing in the repo sends it, so polling is what
works. After publishing a new model, redeploy (the service loads the newest artifact at startup) or pin
one with `ACTIVE_MODEL_PATH`.
