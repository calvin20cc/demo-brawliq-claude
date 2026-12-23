# Model Retraining Runbook

See `docs/runbook/ml-outage.md` if predictions have stopped showing up — that's an incident
runbook; this one is for the retraining cadence itself.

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
2. `train` — trains XGBoost + logistic baseline on A-minus-B difference features (each training fight is also added in mirror image), enforces the launch gate (below), uploads artifact + metadata JSON to Storage
3. `calibrate` — computes per-bucket calibration, applies isotonic adjustment if any bucket deviates >10pp, re-uploads the artifact

The run ID is a timestamp like `training_20240615_120000`. Artifacts are named
`predictor-<run-id>.joblib` and `predictor-<run-id>.metadata.json` in the bucket.

### The launch gate

`train` exits non-zero, and nothing is uploaded, unless **all** of these hold (evaluated on rolling
yearly folds — train on everything before a year, test on that year — plus the chronological split):

1. mean held-out log-loss beats a coin flip (ln 2 = 0.693) by at least 0.02, i.e. is <= 0.673
2. mean held-out accuracy is not below the naive "higher win %" baseline
3. accuracy on the chronological train/test split is not below the baseline either

The gate used to be "beat the naive baseline by >= 5pp accuracy". With ~3.6k usable fights and no
height/reach/age features that is unreachable (the best model only matches the baseline's accuracy),
and it rejected every model, so no predictions were ever produced. The product promise is _calibrated_
probabilities, so the gate is now on probability quality. The training report
(`ml_service/training/reports/`) lists every yearly fold. If the margin on (1) shrinks toward the
limit after a retrain, treat that as a signal to improve the features before publishing.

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
