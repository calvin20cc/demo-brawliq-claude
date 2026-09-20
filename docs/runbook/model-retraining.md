# Model Retraining Runbook

## Overview

The BrawlIQ prediction model (XGBoost) is retrained periodically and optionally
calibration-adjusted per weight class and gender bucket. Artifacts are stored in
the Supabase `model-artifacts` Storage bucket. The FastAPI ML service loads the
active artifact on startup.

---

## Retraining Cadence

| Phase          | Cadence                    | Trigger                    |
| -------------- | -------------------------- | -------------------------- |
| Initial launch | Every 2 weeks              | Manual                     |
| Post-launch    | Based on calibration drift | See Calibration Monitoring |

Review the `model_calibration` table after each retrain. If per-bucket deviation
exceeds ±5pp across multiple weight classes, shorten the cadence. If model accuracy
degrades (check `evaluation_metrics.accuracy` in the metadata JSON), consider
feature engineering improvements before retraining.

---

## Running a Retrain

```bash
cd packages/ml-service
UV_LINK_MODE=copy make train-and-publish
```

This chains three steps in order:

1. `build_dataset` — builds a fresh Parquet from the canonical DB
2. `train` — trains XGBoost + logistic baseline, enforces the 5pp launch gate, uploads artifact + metadata JSON to Storage
3. `calibrate` — computes per-bucket calibration, applies isotonic adjustment if any bucket deviates >10pp, re-uploads the artifact

The run ID is a timestamp like `training_20240615_120000`. Artifacts are named
`predictor-<run-id>.joblib` and `predictor-<run-id>.metadata.json` in the bucket.

### Environment variables required

| Variable              | Description                                |
| --------------------- | ------------------------------------------ |
| `SUPABASE_URL`        | Supabase project URL                       |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` key (bypasses RLS)           |
| `BRAWLIQ_ENV`         | `local`, `preview`, or `production`        |
| `UV_LINK_MODE`        | Set to `copy` on Windows/OneDrive machines |

---

## Deploying the New Model

After retraining, point the running service at the new artifact:

1. In Railway (or Fly.io), set the environment variable:
   ```
   ACTIVE_MODEL_PATH=predictor-<new-run-id>.joblib
   ```
2. Redeploy the ML service — the `lifespan` hook downloads and loads the new artifact on startup.
3. Verify with `GET /health` — returns `{"status": "ok"}` once the service is running.

If `ACTIVE_MODEL_PATH` is not set, the service automatically picks the most
recently created `.joblib` file in the `model-artifacts` bucket.

---

## Rollback Procedure

To roll back to a previous model:

1. Identify the run ID of the last good model. Artifact names follow
   `predictor-training_YYYYMMDD_HHMMSS.joblib`. Artifacts are retained
   indefinitely in Storage (no automatic TTL).

2. Set `ACTIVE_MODEL_PATH` to the previous artifact name:

   ```
   ACTIVE_MODEL_PATH=predictor-training_20240601_120000.joblib
   ```

3. Redeploy the service. It will load the older artifact.

4. Optionally: set `ACTIVE_MODEL_PATH` back to empty (`""`) once a corrected
   retrain is complete to resume automatic latest-artifact selection.

---

## Calibration Monitoring

Query the `model_calibration` table to inspect per-bucket accuracy:

```sql
SELECT
  model_version,
  weight_class,
  gender,
  bin_min,
  bin_max,
  predicted_mean,
  realized_rate,
  ROUND(ABS(predicted_mean - realized_rate)::numeric, 3) AS deviation,
  sample_size
FROM model_calibration
WHERE model_version = 'predictor-<run-id>'
ORDER BY deviation DESC
LIMIT 20;
```

Flag any bucket where `deviation > 0.10` for investigation. If many buckets
deviate post-launch (after new fight results land), schedule an early retrain.

---

## Artifact Storage Layout

```
model-artifacts/
  predictor-training_20240601_120000.joblib       ← XGBClassifier or CalibratedPredictor
  predictor-training_20240601_120000.metadata.json ← feature_list, eval metrics
  predictor-training_20240615_120000.joblib
  predictor-training_20240615_120000.metadata.json
  ...
```

The `metadata.json` contains `feature_list` (ordered column names the model
expects) and `evaluation_metrics` (accuracy, log-loss, brier, roc-auc).
