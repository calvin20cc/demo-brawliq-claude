"""Per-bucket calibration tracking and adjustment for the prediction model.

Usage::

    python -m ml_service.training.calibrate --model <run-id>

Exit codes:
    0 — calibration complete (adjustment applied or not needed)
    1 — error
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, cast

import joblib
import numpy as np
import numpy.typing as npt
import pandas as pd
import structlog
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression

from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.observability import init_observability

log = structlog.get_logger(__name__)

# Fixed-width 10pp bins: [0.0,0.1), [0.1,0.2), …, [0.9,1.0]
_BINS: list[tuple[float, float]] = [(i / 10, (i + 1) / 10) for i in range(10)]
_DEVIATION_THRESHOLD: float = 0.10
_REPORT_SUBDIR: str = "reports"


@dataclass
class CalibrationRow:
    model_version: str
    weight_class: str
    gender: str
    bin_min: float
    bin_max: float
    predicted_mean: float
    realized_rate: float
    sample_size: int


# ── CLI ───────────────────────────────────────────────────────────────────────


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m ml_service.training.calibrate",
        description=(
            "Compute per-(weight_class × gender) calibration for a trained prediction "
            "model and optionally apply Platt/isotonic adjustment."
        ),
    )
    p.add_argument(
        "--model",
        required=True,
        metavar="RUN_ID",
        help="Training run ID from Story 4.3.b (e.g. train_20240101_120000).",
    )
    p.add_argument(
        "--no-upload",
        action="store_true",
        default=False,
        help="Skip Supabase DB write and Storage re-upload (for local dev / CI).",
    )
    p.add_argument(
        "--method",
        choices=["isotonic", "platt"],
        default="isotonic",
        help="Calibration method to apply if adjustment needed (default: isotonic).",
    )
    return p


# ── Artifact loading ──────────────────────────────────────────────────────────


def _load_artifact(run_id: str, artifact_dir: str) -> tuple[Any, Path]:
    path = Path(artifact_dir) / f"predictor-{run_id}.joblib"
    if not path.exists():
        raise FileNotFoundError(f"Artifact not found: {path}")
    model = joblib.load(path)
    return model, path


def _load_metadata(run_id: str, artifact_dir: str) -> dict[str, Any]:
    path = Path(artifact_dir) / f"predictor-{run_id}.metadata.json"
    if not path.exists():
        raise FileNotFoundError(f"Metadata not found: {path}")
    with path.open() as fh:
        return cast(dict[str, Any], json.load(fh))


# ── Dataset loading ───────────────────────────────────────────────────────────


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


def _split_train_test(
    df: pd.DataFrame,
    cutoff: date,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    dates = pd.to_datetime(df["event_date"]).dt.date
    train = df[dates < cutoff].reset_index(drop=True)
    test = df[dates >= cutoff].reset_index(drop=True)
    return train, test


def _build_feature_matrix(
    df: pd.DataFrame,
    feature_cols: list[str],
) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.float64], list[str], pd.DataFrame]:
    """Build X, y arrays; return also the NaN-dropped subset df (aligned with X/y).

    ``feature_cols`` must be the exact columns, in order, the model was trained on (the
    artifact metadata's ``feature_list``). Never re-derive them from the dataset schema:
    that is how this drifted from train.py and fed the model the wrong layout.
    """
    missing = [c for c in feature_cols if c not in df.columns]
    if missing:
        raise ValueError(f"dataset is missing model feature columns: {missing}")

    mask = df[feature_cols].notna().all(axis=1)
    n_dropped = int((~mask).sum())
    if n_dropped > 0:
        log.info("nan_rows_dropped", count=n_dropped, total=len(df))

    subset = df[mask].reset_index(drop=True)
    X = subset[feature_cols].to_numpy(dtype=np.float64)
    y = subset["label"].to_numpy(dtype=np.float64)
    return X, y, feature_cols, subset


# ── Gender inference ──────────────────────────────────────────────────────────


def _infer_gender(weight_class: str) -> str:
    return "women" if "Women's" in weight_class else "men"


# ── Calibration computation ───────────────────────────────────────────────────


def _compute_bucket_calibration(
    df_test: pd.DataFrame,
    y_prob: npt.NDArray[np.float64],
    y_true: npt.NDArray[np.float64],
    model_version: str,
) -> list[CalibrationRow]:
    """Compute calibration per (weight_class × gender) bucket with fixed 10pp bins."""
    rows: list[CalibrationRow] = []

    for wc in sorted(df_test["weight_class"].unique()):
        wc_mask: npt.NDArray[np.bool_] = (df_test["weight_class"] == wc).to_numpy()
        gender = _infer_gender(str(wc))
        wc_prob = y_prob[wc_mask]
        wc_true = y_true[wc_mask]

        for bin_min, bin_max in _BINS:
            if bin_max == 1.0:
                bin_mask = (wc_prob >= bin_min) & (wc_prob <= bin_max)
            else:
                bin_mask = (wc_prob >= bin_min) & (wc_prob < bin_max)
            n = int(bin_mask.sum())
            if n == 0:
                continue
            rows.append(
                CalibrationRow(
                    model_version=model_version,
                    weight_class=str(wc),
                    gender=gender,
                    bin_min=bin_min,
                    bin_max=bin_max,
                    predicted_mean=float(wc_prob[bin_mask].mean()),
                    realized_rate=float(wc_true[bin_mask].mean()),
                    sample_size=n,
                )
            )
    return rows


def _needs_adjustment(rows: list[CalibrationRow]) -> bool:
    return any(
        abs(r.predicted_mean - r.realized_rate) > _DEVIATION_THRESHOLD for r in rows
    )


# ── Calibration application ───────────────────────────────────────────────────


@dataclass
class CalibratedPredictor:
    """Thin wrapper around a fitted base model + a 1-D calibration layer.

    Compatible with sklearn 1.3+ where ``cv='prefit'`` was removed from
    ``CalibratedClassifierCV``.  The calibration layer is fitted on the raw
    predicted probabilities of the base model rather than on features, so the
    base model itself is never refit.
    """

    base_model: Any
    calibrator: Any  # IsotonicRegression or LogisticRegression (1-D)

    def predict_proba(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        raw: npt.NDArray[np.float64] = np.asarray(
            self.base_model.predict_proba(X)[:, 1], dtype=np.float64
        )
        cal: npt.NDArray[np.float64] = np.clip(
            np.asarray(self.calibrator.predict(raw.reshape(-1, 1)), dtype=np.float64),
            0.0,
            1.0,
        )
        return np.column_stack([1.0 - cal, cal])

    def predict(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        return (self.predict_proba(X)[:, 1] >= 0.5).astype(np.float64)


def _apply_calibration(
    model: Any,
    X_cal: npt.NDArray[np.float64],
    y_cal: npt.NDArray[np.float64],
    method: str,
) -> CalibratedPredictor:
    """Fit a 1-D calibration layer on the model's raw output, return a wrapper.

    Calibration is fit on the raw predicted probabilities so the base model is
    never refit (replacing the removed ``cv='prefit'`` approach from sklearn < 1.3).
    """
    y_prob_raw: npt.NDArray[np.float64] = np.asarray(
        model.predict_proba(X_cal)[:, 1], dtype=np.float64
    )
    if method == "platt":
        # Platt scaling: logistic regression on the raw probabilities
        calibrator: Any = LogisticRegression(C=1.0, max_iter=1000)
        calibrator.fit(y_prob_raw.reshape(-1, 1), y_cal)
    else:
        # Isotonic regression: monotonic step function
        calibrator = IsotonicRegression(out_of_bounds="clip")
        calibrator.fit(y_prob_raw, y_cal)
    return CalibratedPredictor(base_model=model, calibrator=calibrator)


# ── DB write ──────────────────────────────────────────────────────────────────


def _write_calibration_rows(rows: list[CalibrationRow]) -> None:
    db = get_db()
    payload = [
        {
            "model_version": r.model_version,
            "weight_class": r.weight_class,
            "gender": r.gender,
            "bin_min": r.bin_min,
            "bin_max": r.bin_max,
            "predicted_mean": r.predicted_mean,
            "realized_rate": r.realized_rate,
            "sample_size": r.sample_size,
        }
        for r in rows
    ]
    db.table("model_calibration").insert(payload).execute()  # type: ignore[arg-type]
    log.info("calibration_rows_written", count=len(rows))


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
    log.info("calibrated_artifact_uploaded", bucket=bucket, path=storage_path)


# ── Report append ─────────────────────────────────────────────────────────────


def _append_to_report(
    run_id: str,
    reports_dir: Path,
    before_rows: list[CalibrationRow],
    after_rows: list[CalibrationRow] | None,
    adjusted: bool,
    method: str,
) -> None:
    report_path = reports_dir / f"{run_id}.md"
    if not report_path.exists():
        log.warning("training_report_not_found_skipping_append", path=str(report_path))
        return

    method_label = method if adjusted else "none (no adjustment needed)"
    lines: list[str] = [
        "",
        "## Calibration Report",
        "",
        f"Method: {method_label}",
        "",
        "### Before Calibration",
        "",
        "| Weight Class | Gender | Bin | Predicted Mean | Realized Rate | Deviation | N |",  # noqa: E501
        "|---|---|---|---|---|---|---|",
    ]
    for r in before_rows:
        dev = r.predicted_mean - r.realized_rate
        lines.append(
            f"| {r.weight_class} | {r.gender}"
            f" | {r.bin_min:.1f}–{r.bin_max:.1f}"
            f" | {r.predicted_mean:.3f}"
            f" | {r.realized_rate:.3f}"
            f" | {dev:+.3f}"
            f" | {r.sample_size} |"
        )

    if adjusted and after_rows:
        lines += [
            "",
            "### After Calibration",
            "",
            "| Weight Class | Gender | Bin | Predicted Mean | Realized Rate | Deviation | N |",  # noqa: E501
            "|---|---|---|---|---|---|---|",
        ]
        for r in after_rows:
            dev = r.predicted_mean - r.realized_rate
            lines.append(
                f"| {r.weight_class} | {r.gender}"
                f" | {r.bin_min:.1f}–{r.bin_max:.1f}"
                f" | {r.predicted_mean:.3f}"
                f" | {r.realized_rate:.3f}"
                f" | {dev:+.3f}"
                f" | {r.sample_size} |"
            )

    with report_path.open("a", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")

    log.info("calibration_report_appended", path=str(report_path))


# ── Main ──────────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    settings = get_settings()
    init_observability(settings)

    run_id: str = args.model
    model_version = f"predictor-{run_id}"

    log.info("calibration_started", run_id=run_id, method=args.method)

    try:
        model, artifact_path = _load_artifact(run_id, settings.ml_model_artifact_dir)
        metadata = _load_metadata(run_id, settings.ml_model_artifact_dir)

        dataset_run_id: str = str(metadata["dataset_manifest_reference"])
        train_cutoff = date.fromisoformat(
            str(metadata["training_config"]["train_cutoff"])
        )

        df, dataset_manifest = _load_dataset(
            dataset_run_id, settings.ml_dataset_output_dir
        )
        feature_cols: list[str] = cast(list[str], metadata["feature_list"])

        train_df, test_df = _split_train_test(df, train_cutoff)
        log.info("dataset_split", n_train=len(train_df), n_test=len(test_df))

        X_test, y_test, _, test_df_clean = _build_feature_matrix(test_df, feature_cols)

        y_prob: npt.NDArray[np.float64] = np.asarray(
            model.predict_proba(X_test)[:, 1], dtype=np.float64
        )

        before_rows = _compute_bucket_calibration(
            test_df_clean, y_prob, y_test, model_version
        )
        log.info("before_calibration_computed", n_rows=len(before_rows))

        adjusted = False
        after_rows: list[CalibrationRow] | None = None

        if _needs_adjustment(before_rows):
            log.info("calibration_adjustment_triggered", method=args.method)
            # AC: calibrator fit on test set (same set as calibration stats).
            calibrated_model = _apply_calibration(model, X_test, y_test, args.method)

            y_prob_cal: npt.NDArray[np.float64] = np.asarray(
                calibrated_model.predict_proba(X_test)[:, 1], dtype=np.float64
            )
            after_rows = _compute_bucket_calibration(
                test_df_clean, y_prob_cal, y_test, model_version
            )

            joblib.dump(calibrated_model, artifact_path)
            log.info("calibrated_artifact_serialized", path=str(artifact_path))

            if not args.no_upload:
                _upload_to_storage(
                    artifact_path, run_id, settings.ml_model_storage_bucket
                )

            adjusted = True
        else:
            log.info("calibration_within_threshold_no_adjustment")

        final_rows = after_rows if adjusted and after_rows is not None else before_rows

        if not args.no_upload:
            _write_calibration_rows(final_rows)

        reports_dir = Path(__file__).parent / _REPORT_SUBDIR
        _append_to_report(
            run_id=run_id,
            reports_dir=reports_dir,
            before_rows=before_rows,
            after_rows=after_rows,
            adjusted=adjusted,
            method=args.method,
        )

        log.info("calibration_complete", run_id=run_id, adjusted=adjusted)
        return 0

    except Exception:
        log.exception("calibration_failed", run_id=run_id)
        return 1


if __name__ == "__main__":
    sys.exit(main())
