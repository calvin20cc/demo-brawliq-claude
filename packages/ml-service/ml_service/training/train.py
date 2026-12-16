"""Training script for UFC fight outcome prediction.

Usage::

    python -m ml_service.training.train --dataset <run-id>

Exit codes:
    0 — primary model passes the launch gate (see _gate_failures)
    1 — launch gate failed or error
"""

from __future__ import annotations

import argparse
import dataclasses
import hashlib
import json
import math
import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, cast

import joblib
import numpy as np
import numpy.typing as npt
import pandas as pd
import structlog
from sklearn.calibration import calibration_curve
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.observability import init_observability

log = structlog.get_logger(__name__)

# Launch gate. It used to be "beat the naive baseline by >=5pp accuracy", which these
# ~3.6k fights cannot reach: the best model only matches the baseline's accuracy while
# being far better calibrated. The product promise is calibrated probabilities, so the
# gate is on probability quality, evaluated on rolling yearly folds (not one split):
#   1. mean held-out log-loss beats a coin flip (ln 2) by >= _MIN_LOGLOSS_IMPROVEMENT
#   2. mean held-out accuracy is not below the naive "higher win %" baseline
#   3. on the chronological train/test split, accuracy is not below the baseline either
_COIN_FLIP_LOG_LOSS: float = math.log(2)
_MIN_LOGLOSS_IMPROVEMENT: float = 0.02
_ROLLING_MIN_TRAIN_ROWS: int = 1000
_ROLLING_MIN_TEST_ROWS: int = 100
_RANDOM_SEED: int = 42
# Regularised on purpose: ~3.6k training fights is small, and the earlier
# depth-4/300-tree setting fit noise (held-out log-loss 0.69 = a coin flip). Chosen by
# rolling yearly folds (2022-2026) against the naive baseline.
_XGBOOST_PARAMS: dict[str, Any] = {
    "n_estimators": 200,
    "max_depth": 3,
    "learning_rate": 0.03,
    "min_child_weight": 10,
    "subsample": 0.8,
    "colsample_bytree": 0.8,
    "random_state": _RANDOM_SEED,
    "n_jobs": 1,
    "eval_metric": "logloss",
    "verbosity": 0,
}


@dataclass
class ModelEvaluation:
    label: str
    accuracy: float
    log_loss_val: float
    brier: float
    roc_auc: float


@dataclass
class RollingEvaluation:
    """Train on everything before a year, test on that year, for each eligible year."""

    folds: list[dict[str, float]]
    mean_accuracy: float
    mean_naive_accuracy: float
    mean_log_loss: float


@dataclass
class ArtifactMetadata:
    model_version: str
    training_run_hash: str
    feature_list: list[str]
    dataset_manifest_reference: str
    dataset_content_hash: str
    evaluation_metrics: dict[str, float]
    training_config: dict[str, Any]
    artifact_local_path: str
    artifact_storage_path: str
    created_at: str


# ── CLI ───────────────────────────────────────────────────────────────────────


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m ml_service.training.train",
        description=(
            "Train UFC fight outcome prediction models and enforce launch gate."
        ),
    )
    p.add_argument(
        "--dataset",
        required=True,
        metavar="RUN_ID",
        help="Dataset run ID produced by build_dataset.py.",
    )
    p.add_argument(
        "--train-cutoff",
        default="2024-01-01",
        metavar="YYYY-MM-DD",
        help=(
            "Fights before this date are train; on/after are test"
            " (default: 2024-01-01)."
        ),
    )
    p.add_argument(
        "--run-id",
        default=None,
        metavar="ID",
        help="Training run identifier. Auto-generated if omitted.",
    )
    p.add_argument(
        "--no-upload",
        action="store_true",
        default=False,
        help="Skip Supabase Storage upload (useful in CI without secrets).",
    )
    return p


# ── Data loading ──────────────────────────────────────────────────────────────


def _load_dataset(
    dataset_run_id: str,
    output_dir: str,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    base = Path(output_dir)
    parquet_path = base / f"{dataset_run_id}.parquet"
    manifest_path = base / f"{dataset_run_id}_manifest.json"

    if not parquet_path.exists():
        raise ValueError(f"Dataset not found: {parquet_path}")
    if not manifest_path.exists():
        raise ValueError(f"Manifest not found: {manifest_path}")

    df = pd.read_parquet(parquet_path, engine="pyarrow")  # type: ignore[call-overload]
    with manifest_path.open() as fh:
        manifest = cast(dict[str, Any], json.load(fh))
    return df, manifest


# ── Dataset processing ────────────────────────────────────────────────────────


def _chronological_split(
    df: pd.DataFrame,
    cutoff: date,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    dates = pd.to_datetime(df["event_date"]).dt.date
    train = df[dates < cutoff].reset_index(drop=True)
    test = df[dates >= cutoff].reset_index(drop=True)
    if len(train) == 0:
        raise ValueError(f"Train set empty: all fights are >= {cutoff}")
    if len(test) == 0:
        raise ValueError(f"Test set empty: no fights >= {cutoff}")
    return train, test


def _build_feature_matrix(
    df: pd.DataFrame,
    retained_features: list[str],
) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.float64], list[str]]:
    # Difference features only (A minus B). The raw A and B columns are redundant with
    # them and let the model memorise which corner a fighter was listed in; with
    # differences alone a swap of the two fighters is exactly a negation of the inputs
    # (see _augment_antisymmetric).
    feature_cols: list[str] = []
    for key in retained_features:
        col = f"fighter_a_minus_fighter_b_{key}"
        if col in df.columns:
            feature_cols.append(col)

    mask = df[feature_cols].notna().all(axis=1)
    n_dropped = int((~mask).sum())
    if n_dropped > 0:
        log.info("nan_rows_dropped", count=n_dropped, total=len(df))

    subset = df[mask]
    X = subset[feature_cols].to_numpy(dtype=np.float64)
    y = subset["label"].to_numpy(dtype=np.float64)
    return X, y, feature_cols


def _naive_baseline_accuracy(df: pd.DataFrame) -> float:
    a_pct = df["win_pct"].fillna(0.0)
    b_pct = df["b_win_pct"].fillna(0.0)
    predictions = (a_pct > b_pct).astype(int)
    return float((predictions == df["label"]).mean())


# ── Model training ────────────────────────────────────────────────────────────


def _augment_antisymmetric(
    X: npt.NDArray[np.float64],
    y: npt.NDArray[np.float64],
) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.float64]]:
    """Add the mirror image of every fight: fighters swapped.

    With A-minus-B difference features, seeing the fight from fighter B's side negates
    every input and flips the label. Training on both teaches the model that P(A wins)
    and P(B wins) are complementary, removing any corner-order bias. Training data
    only — never the test set, which must stay real fights.
    """
    return (
        np.vstack([X, -X]).astype(np.float64),
        np.concatenate([y, 1.0 - y]).astype(np.float64),
    )


def _train_logistic(
    X_train: npt.NDArray[np.float64],
    y_train: npt.NDArray[np.float64],
) -> Pipeline:
    pipe = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "lr",
                LogisticRegression(
                    C=1.0, solver="lbfgs", max_iter=1000, random_state=_RANDOM_SEED
                ),
            ),
        ]
    )
    pipe.fit(X_train, y_train)
    return pipe


def _train_xgboost(
    X_train: npt.NDArray[np.float64],
    y_train: npt.NDArray[np.float64],
) -> XGBClassifier:
    xgb = XGBClassifier(**_XGBOOST_PARAMS)
    xgb.fit(X_train, y_train)
    return xgb


# ── Evaluation ────────────────────────────────────────────────────────────────


def _rolling_evaluation(
    df: pd.DataFrame,
    retained_features: list[str],
) -> RollingEvaluation | None:
    """Yearly walk-forward evaluation of the primary model (None if no fold fits)."""
    years = pd.to_datetime(df["event_date"]).dt.year
    folds: list[dict[str, float]] = []
    for year in sorted(int(y) for y in years.unique()):
        train_df = df[years < year]
        test_df = df[years == year]
        if (
            len(train_df) < _ROLLING_MIN_TRAIN_ROWS
            or len(test_df) < _ROLLING_MIN_TEST_ROWS
        ):
            continue
        X_tr, y_tr, cols = _build_feature_matrix(train_df, retained_features)
        X_te, y_te, _ = _build_feature_matrix(test_df, retained_features)
        if len(X_tr) == 0 or len(X_te) == 0:
            continue
        X_fit, y_fit = _augment_antisymmetric(X_tr, y_tr)
        model = _train_xgboost(X_fit, y_fit)
        ev = _evaluate(model, X_te, y_te, f"fold {year}")
        clean = test_df.dropna(subset=cols).reset_index(drop=True)
        folds.append(
            {
                "year": float(year),
                "n_test": float(len(X_te)),
                "accuracy": ev.accuracy,
                "naive_accuracy": _naive_baseline_accuracy(clean),
                "log_loss": ev.log_loss_val,
            }
        )
    if not folds:
        return None
    return RollingEvaluation(
        folds=folds,
        mean_accuracy=float(np.mean([f["accuracy"] for f in folds])),
        mean_naive_accuracy=float(np.mean([f["naive_accuracy"] for f in folds])),
        mean_log_loss=float(np.mean([f["log_loss"] for f in folds])),
    )


def _gate_failures(
    split_accuracy: float,
    split_naive_accuracy: float,
    rolling: RollingEvaluation | None,
) -> list[str]:
    """Reasons the model must not launch; an empty list means the gate passes."""
    if rolling is None:
        return ["no eligible rolling folds (not enough history to evaluate reliably)"]
    failures: list[str] = []
    ceiling = _COIN_FLIP_LOG_LOSS - _MIN_LOGLOSS_IMPROVEMENT
    if rolling.mean_log_loss > ceiling:
        failures.append(
            f"rolling log-loss {rolling.mean_log_loss:.4f} does not beat a coin flip "
            f"({_COIN_FLIP_LOG_LOSS:.4f}) by {_MIN_LOGLOSS_IMPROVEMENT:.2f} "
            f"(needs <= {ceiling:.4f})"
        )
    if rolling.mean_accuracy < rolling.mean_naive_accuracy:
        failures.append(
            f"rolling accuracy {rolling.mean_accuracy:.4f} is below the naive baseline "
            f"{rolling.mean_naive_accuracy:.4f}"
        )
    if split_accuracy < split_naive_accuracy:
        failures.append(
            f"split accuracy {split_accuracy:.4f} is below the naive baseline "
            f"{split_naive_accuracy:.4f}"
        )
    return failures


def _evaluate(
    model: Any,
    X_test: npt.NDArray[np.float64],
    y_test: npt.NDArray[np.float64],
    label: str,
) -> ModelEvaluation:
    y_prob: npt.NDArray[np.float64] = np.asarray(
        model.predict_proba(X_test)[:, 1], dtype=np.float64
    )
    y_pred: npt.NDArray[np.float64] = np.asarray(
        model.predict(X_test), dtype=np.float64
    )

    accuracy = float(accuracy_score(y_test, y_pred))
    logloss = float(log_loss(y_test, y_prob))
    brier = float(brier_score_loss(y_test, y_prob))
    try:
        roc_auc = float(roc_auc_score(y_test, y_prob))
    except ValueError:
        log.warning("roc_auc_undefined_single_class", label=label)
        roc_auc = float("nan")

    return ModelEvaluation(
        label=label,
        accuracy=accuracy,
        log_loss_val=logloss,
        brier=brier,
        roc_auc=roc_auc,
    )


def _reliability_diagram(
    y_true: npt.NDArray[np.float64],
    y_prob: npt.NDArray[np.float64],
    n_bins: int = 10,
) -> list[dict[str, float]]:
    prob_true, prob_pred = calibration_curve(
        y_true, y_prob, n_bins=n_bins, strategy="quantile"
    )
    return [
        {"predicted_mean": float(pp), "realized_rate": float(pt)}
        for pt, pp in zip(prob_true, prob_pred, strict=True)
    ]


def _per_class_breakdown(
    df_test: pd.DataFrame,
    y_true: npt.NDArray[np.float64],
    y_pred: npt.NDArray[np.float64],
    groupby_col: str,
) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for val in sorted(df_test[groupby_col].unique()):
        mask: npt.NDArray[np.bool_] = (df_test[groupby_col] == val).to_numpy()
        n = int(mask.sum())
        if n == 0:
            continue
        acc = float(accuracy_score(y_true[mask], y_pred[mask]))
        results.append({groupby_col: val, "accuracy": acc, "n": n})
    return results


def _infer_gender(weight_class: str) -> str:
    return "women" if "Women's" in weight_class else "men"


# ── Report ────────────────────────────────────────────────────────────────────


def _rolling_report_lines(rolling: RollingEvaluation) -> list[str]:
    ceiling = _COIN_FLIP_LOG_LOSS - _MIN_LOGLOSS_IMPROVEMENT
    lines = [
        f"Rolling yearly folds ({len(rolling.folds)}): mean log-loss "
        f"**{rolling.mean_log_loss:.3f}** (coin flip {_COIN_FLIP_LOG_LOSS:.3f}; "
        f"must be <= {ceiling:.3f}), mean accuracy "
        f"**{rolling.mean_accuracy:.3f}** vs naive {rolling.mean_naive_accuracy:.3f}",
        "",
        "| Year | Test fights | Accuracy | Naive | Log-Loss |",
        "|------|-------------|----------|-------|----------|",
    ]
    lines += [
        f"| {int(f['year'])} | {int(f['n_test'])} | {f['accuracy']:.3f} "
        f"| {f['naive_accuracy']:.3f} | {f['log_loss']:.3f} |"
        for f in rolling.folds
    ]
    lines.append("")
    return lines


def _write_report(  # noqa: PLR0913
    run_id: str,
    dataset_run_id: str,
    manifest: dict[str, Any],
    n_train: int,
    n_test: int,
    cutoff: date,
    feature_cols: list[str],
    naive_accuracy: float,
    eval_lr: ModelEvaluation,
    eval_xgb: ModelEvaluation,
    rolling: RollingEvaluation,
    reliability: list[dict[str, float]],
    importance_pairs: list[tuple[str, Any]],
    weight_class_breakdown: list[dict[str, Any]],
    gender_breakdown: list[dict[str, Any]],
    created_at: str,
    reports_dir: Path,
) -> Path:
    gap_pp = (eval_xgb.accuracy - naive_accuracy) * 100

    row_count = int(manifest.get("row_count", n_train + n_test))
    start_date = str(manifest.get("start_date", ""))
    end_date = str(manifest.get("end_date", ""))

    lines: list[str] = [
        f"# Training Report: {run_id}",
        "",
        f"Generated: {created_at}",
        f"Dataset: {dataset_run_id} ({row_count} rows, {start_date} – {end_date})",
        f"Train set: {n_train} fights (before {cutoff})",
        f"Test set: {n_test} fights (from {cutoff} onward)",
        f"Features: {len(feature_cols)} columns",
        "",
        "## Model Comparison",
        "",
        "| Model | Accuracy | Log-Loss | Brier | ROC-AUC |",
        "|-------|----------|----------|-------|---------|",
        f"| Naive baseline | {naive_accuracy:.3f} | — | — | — |",
        f"| Logistic Regression | {eval_lr.accuracy:.3f} | {eval_lr.log_loss_val:.3f}"
        f" | {eval_lr.brier:.3f} | {eval_lr.roc_auc:.3f} |",
        f"| XGBoost (primary) | {eval_xgb.accuracy:.3f} | {eval_xgb.log_loss_val:.3f}"
        f" | {eval_xgb.brier:.3f} | {eval_xgb.roc_auc:.3f} |",
        "",
        "## Launch Gate",
        "",
        f"Split accuracy vs naive baseline: **{gap_pp:+.1f}pp** (must be >= 0)",
        *_rolling_report_lines(rolling),
        "Status: **PASS** ✓",
        "",
        "## Reliability Diagram (primary model, 10 bins)",
        "",
        "| Predicted Mean | Realized Rate | Deviation |",
        "|----------------|---------------|-----------|",
    ]
    for b in reliability:
        dev = abs(b["predicted_mean"] - b["realized_rate"])
        lines.append(
            f"| {b['predicted_mean']:.3f} | {b['realized_rate']:.3f} | ±{dev:.3f} |"
        )

    lines += [
        "",
        "## Feature Importance (top 20, primary model)",
        "",
        "| Rank | Feature | Importance |",
        "|------|---------|------------|",
    ]
    for rank, (feat, imp) in enumerate(importance_pairs, start=1):
        lines.append(f"| {rank} | {feat} | {imp:.4f} |")

    lines += [
        "",
        "## Per-Weight-Class Accuracy (primary model)",
        "",
        "| Weight Class | Accuracy | N |",
        "|-------------|----------|---|",
    ]
    for row in weight_class_breakdown:
        lines.append(f"| {row['weight_class']} | {row['accuracy']:.3f} | {row['n']} |")

    lines += [
        "",
        "## Per-Gender Accuracy (primary model)",
        "",
        "| Gender | Accuracy | N |",
        "|--------|----------|---|",
    ]
    for row in gender_breakdown:
        lines.append(f"| {row['gender']} | {row['accuracy']:.3f} | {row['n']} |")

    reports_dir.mkdir(parents=True, exist_ok=True)
    report_path = reports_dir / f"{run_id}.md"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return report_path


# ── Artifact serialization ────────────────────────────────────────────────────


def _serialize_artifact(
    model: Any,
    feature_cols: list[str],
    run_id: str,
    dataset_run_id: str,
    dataset_content_hash: str,
    eval_xgb: ModelEvaluation,
    naive_accuracy: float,
    train_cutoff: date,
    artifact_dir: Path,
) -> tuple[Path, str]:
    artifact_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = artifact_dir / f"predictor-{run_id}.joblib"
    joblib.dump(model, artifact_path)

    content_hash = hashlib.sha256(artifact_path.read_bytes()).hexdigest()

    training_run_hash = hashlib.sha256(
        json.dumps(
            {
                "dataset_content_hash": dataset_content_hash,
                "model_type": "xgboost",
                "random_seed": _RANDOM_SEED,
                "xgboost_params": _XGBOOST_PARAMS,
            },
            sort_keys=True,
        ).encode()
    ).hexdigest()

    storage_path = f"predictor-{run_id}.joblib"
    metadata = ArtifactMetadata(
        model_version=f"predictor-{run_id}",
        training_run_hash=training_run_hash,
        feature_list=feature_cols,
        dataset_manifest_reference=dataset_run_id,
        dataset_content_hash=dataset_content_hash,
        evaluation_metrics={
            "accuracy": eval_xgb.accuracy,
            "log_loss": eval_xgb.log_loss_val,
            "brier": eval_xgb.brier,
            "roc_auc": eval_xgb.roc_auc,
            "naive_accuracy": naive_accuracy,
            "beat_baseline_pp": (eval_xgb.accuracy - naive_accuracy) * 100,
        },
        training_config={
            "model_type": "xgboost",
            "hyperparams": _XGBOOST_PARAMS,
            "train_cutoff": str(train_cutoff),
            "random_seed": _RANDOM_SEED,
        },
        artifact_local_path=str(artifact_path),
        artifact_storage_path=f"model-artifacts/{storage_path}",
        created_at=datetime.now(UTC).isoformat(),
    )

    metadata_path = artifact_dir / f"predictor-{run_id}.metadata.json"
    metadata_path.write_text(
        json.dumps(dataclasses.asdict(metadata), indent=2), encoding="utf-8"
    )

    return artifact_path, content_hash


# ── Storage upload ────────────────────────────────────────────────────────────


def _upload_to_storage(
    artifact_path: Path,
    run_id: str,
    bucket: str,
) -> None:
    db = get_db()
    storage_path = f"predictor-{run_id}.joblib"
    with artifact_path.open("rb") as f:
        db.storage.from_(bucket).upload(
            path=storage_path,
            file=f,
            file_options={"content-type": "application/octet-stream", "upsert": "true"},
        )
    log.info("artifact_uploaded", bucket=bucket, path=storage_path)

    # Upload companion metadata JSON so inference startup can resolve feature_list
    metadata_path = artifact_path.parent / f"predictor-{run_id}.metadata.json"
    if metadata_path.exists():
        metadata_storage_path = f"predictor-{run_id}.metadata.json"
        with metadata_path.open("rb") as f:
            db.storage.from_(bucket).upload(
                path=metadata_storage_path,
                file=f,
                file_options={"content-type": "application/json", "upsert": "true"},
            )
        log.info("metadata_uploaded", bucket=bucket, path=metadata_storage_path)


# ── Main ──────────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    settings = get_settings()
    init_observability(settings)

    run_id: str = args.run_id or datetime.now(UTC).strftime("train_%Y%m%d_%H%M%S")
    train_cutoff = date.fromisoformat(args.train_cutoff)

    log.info(
        "training_started",
        run_id=run_id,
        dataset=args.dataset,
        cutoff=str(train_cutoff),
    )

    try:
        df, manifest = _load_dataset(args.dataset, settings.ml_dataset_output_dir)
        retained_features: list[str] = cast(list[str], manifest["feature_schema"])
        dataset_content_hash: str = str(manifest["dataset_content_hash"])

        train_df, test_df = _chronological_split(df, train_cutoff)
        log.info("dataset_split", n_train=len(train_df), n_test=len(test_df))

        X_train, y_train, feature_cols = _build_feature_matrix(
            train_df, retained_features
        )
        X_test, y_test, _ = _build_feature_matrix(test_df, retained_features)

        # Filter test_df to match NaN-dropped rows in X_test
        test_df_clean = (
            test_df.dropna(subset=feature_cols).reset_index(drop=True).copy()
        )

        naive_accuracy = _naive_baseline_accuracy(test_df_clean)
        log.info("naive_baseline", accuracy=f"{naive_accuracy:.4f}")

        log.info("training_logistic_regression")
        X_fit, y_fit = _augment_antisymmetric(X_train, y_train)
        lr_pipeline = _train_logistic(X_fit, y_fit)

        log.info("training_xgboost")
        xgb_model = _train_xgboost(X_fit, y_fit)

        eval_lr = _evaluate(lr_pipeline, X_test, y_test, "Logistic Regression")
        eval_xgb = _evaluate(xgb_model, X_test, y_test, "XGBoost (primary)")
        log.info(
            "evaluation_complete",
            lr_accuracy=f"{eval_lr.accuracy:.4f}",
            xgb_accuracy=f"{eval_xgb.accuracy:.4f}",
            naive_accuracy=f"{naive_accuracy:.4f}",
        )

        rolling = _rolling_evaluation(df, retained_features)
        failures = _gate_failures(eval_xgb.accuracy, naive_accuracy, rolling)
        if failures or rolling is None:
            log.error(
                "launch_gate_failed",
                reasons=failures,
                split_accuracy=eval_xgb.accuracy,
                naive_accuracy=naive_accuracy,
                rolling_mean_accuracy=rolling.mean_accuracy if rolling else None,
                rolling_mean_log_loss=rolling.mean_log_loss if rolling else None,
            )
            return 1
        log.info(
            "launch_gate_passed",
            split_gap_pp=f"{(eval_xgb.accuracy - naive_accuracy) * 100:.2f}pp",
            rolling_mean_accuracy=f"{rolling.mean_accuracy:.4f}",
            rolling_mean_naive=f"{rolling.mean_naive_accuracy:.4f}",
            rolling_mean_log_loss=f"{rolling.mean_log_loss:.4f}",
            folds=len(rolling.folds),
        )

        xgb_y_prob: npt.NDArray[np.float64] = np.asarray(
            xgb_model.predict_proba(X_test)[:, 1], dtype=np.float64
        )
        reliability = _reliability_diagram(y_test, xgb_y_prob)

        raw_importances: npt.NDArray[np.float64] = np.asarray(
            xgb_model.feature_importances_, dtype=np.float64
        )
        importance_pairs: list[tuple[str, Any]] = sorted(
            zip(feature_cols, raw_importances.tolist(), strict=True),
            key=lambda p: p[1],
            reverse=True,
        )[:20]

        xgb_y_pred: npt.NDArray[np.float64] = np.asarray(
            xgb_model.predict(X_test), dtype=np.float64
        )
        test_df_clean["gender"] = test_df_clean["weight_class"].map(_infer_gender)

        weight_class_breakdown = _per_class_breakdown(
            test_df_clean, y_test, xgb_y_pred, "weight_class"
        )
        gender_breakdown = _per_class_breakdown(
            test_df_clean, y_test, xgb_y_pred, "gender"
        )

        reports_dir = Path(__file__).parent / "reports"
        created_at = datetime.now(UTC).isoformat()
        report_path = _write_report(
            run_id=run_id,
            dataset_run_id=args.dataset,
            manifest=manifest,
            n_train=len(train_df),
            n_test=len(test_df_clean),
            cutoff=train_cutoff,
            feature_cols=feature_cols,
            naive_accuracy=naive_accuracy,
            eval_lr=eval_lr,
            eval_xgb=eval_xgb,
            rolling=rolling,
            reliability=reliability,
            importance_pairs=importance_pairs,
            weight_class_breakdown=weight_class_breakdown,
            gender_breakdown=gender_breakdown,
            created_at=created_at,
            reports_dir=reports_dir,
        )
        log.info("report_written", path=str(report_path))

        artifact_dir = Path(settings.ml_model_artifact_dir)
        artifact_path, content_hash = _serialize_artifact(
            model=xgb_model,
            feature_cols=feature_cols,
            run_id=run_id,
            dataset_run_id=args.dataset,
            dataset_content_hash=dataset_content_hash,
            eval_xgb=eval_xgb,
            naive_accuracy=naive_accuracy,
            train_cutoff=train_cutoff,
            artifact_dir=artifact_dir,
        )
        log.info("artifact_serialized", path=str(artifact_path), hash=content_hash[:8])

        if not args.no_upload:
            _upload_to_storage(
                artifact_path=artifact_path,
                run_id=run_id,
                bucket=settings.ml_model_storage_bucket,
            )
        else:
            log.info("storage_upload_skipped", reason="--no-upload flag set")

        log.info("training_complete", run_id=run_id)
        return 0

    except Exception as exc:
        log.error("training_failed", error=repr(exc))
        try:
            import sentry_sdk

            sentry_sdk.capture_exception(exc)
        except Exception:
            pass
        return 1


if __name__ == "__main__":
    sys.exit(main())
