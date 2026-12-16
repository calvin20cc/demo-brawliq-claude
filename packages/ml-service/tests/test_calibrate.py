"""Tests for ml_service.training.calibrate."""

from __future__ import annotations

from datetime import date
from typing import Any
from unittest.mock import MagicMock, patch

import numpy as np
import numpy.typing as npt
import pandas as pd
import pytest

from ml_service.training.calibrate import (
    CalibrationRow,
    _apply_calibration,
    _compute_bucket_calibration,
    _infer_gender,
    _needs_adjustment,
    _split_train_test,
)

# ── Fixtures ──────────────────────────────────────────────────────────────────


def _make_df(
    n: int = 60,
    weight_class: str = "Welterweight",
    seed: int = 0,
) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    return pd.DataFrame(
        {
            "fight_id": [str(i) for i in range(n)],
            "event_date": pd.date_range("2020-01-01", periods=n, freq="ME").strftime(
                "%Y-%m-%d"
            ),
            "weight_class": [weight_class] * n,
            "label": rng.integers(0, 2, n).astype(float),
            "win_pct": rng.uniform(0, 1, n),
            "b_win_pct": rng.uniform(0, 1, n),
        }
    )


# ── _infer_gender ─────────────────────────────────────────────────────────────


def test_infer_gender_womens() -> None:
    assert _infer_gender("Women's Strawweight") == "women"


def test_infer_gender_womens_flyweight() -> None:
    assert _infer_gender("Women's Flyweight") == "women"


def test_infer_gender_mens() -> None:
    assert _infer_gender("Welterweight") == "men"


def test_infer_gender_empty() -> None:
    assert _infer_gender("") == "men"


# ── _split_train_test ─────────────────────────────────────────────────────────


def test_split_train_test_separates_by_cutoff() -> None:
    df = pd.DataFrame(
        {
            "event_date": ["2023-06-01", "2023-12-31", "2024-01-01", "2024-06-01"],
            "label": [1, 0, 1, 0],
        }
    )
    train, test = _split_train_test(df, date(2024, 1, 1))
    assert len(train) == 2
    assert len(test) == 2
    assert all(pd.to_datetime(train["event_date"]).dt.date < date(2024, 1, 1))
    assert all(pd.to_datetime(test["event_date"]).dt.date >= date(2024, 1, 1))


def test_split_train_test_returns_empty_if_all_before_cutoff() -> None:
    df = pd.DataFrame({"event_date": ["2023-01-01", "2023-06-01"], "label": [1, 0]})
    train, test = _split_train_test(df, date(2024, 1, 1))
    assert len(train) == 2
    assert len(test) == 0


# ── _needs_adjustment ─────────────────────────────────────────────────────────


def _make_row(predicted: float, realized: float) -> CalibrationRow:
    return CalibrationRow(
        model_version="v-test",
        weight_class="Welterweight",
        gender="men",
        bin_min=0.5,
        bin_max=0.6,
        predicted_mean=predicted,
        realized_rate=realized,
        sample_size=20,
    )


def test_needs_adjustment_true_when_deviation_exceeds_10pp() -> None:
    rows = [_make_row(0.80, 0.65), _make_row(0.30, 0.28)]
    assert _needs_adjustment(rows) is True


def test_needs_adjustment_false_when_all_within_10pp() -> None:
    rows = [_make_row(0.80, 0.75), _make_row(0.30, 0.28)]
    assert _needs_adjustment(rows) is False


def test_needs_adjustment_false_empty_rows() -> None:
    assert _needs_adjustment([]) is False


# ── _compute_bucket_calibration ───────────────────────────────────────────────


def test_compute_bucket_calibration_basic() -> None:
    """Rows in a known bin produce correct predicted_mean and realized_rate."""
    n = 40
    # All predictions in the 0.5–0.6 bin; half win, half lose
    y_prob = np.full(n, 0.55, dtype=np.float64)
    y_true = np.array([1.0, 0.0] * (n // 2), dtype=np.float64)
    df = pd.DataFrame({"weight_class": ["Welterweight"] * n, "label": y_true})

    rows = _compute_bucket_calibration(df, y_prob, y_true, "v-test")

    assert len(rows) == 1
    r = rows[0]
    assert r.weight_class == "Welterweight"
    assert r.gender == "men"
    assert r.bin_min == pytest.approx(0.5)
    assert r.bin_max == pytest.approx(0.6)
    assert r.predicted_mean == pytest.approx(0.55)
    assert r.realized_rate == pytest.approx(0.5)
    assert r.sample_size == n


def test_compute_bucket_calibration_multiple_weight_classes() -> None:
    """Each weight class yields its own rows."""
    n = 20
    y_prob = np.full(n * 2, 0.55, dtype=np.float64)
    y_true = np.zeros(n * 2, dtype=np.float64)
    df = pd.DataFrame(
        {
            "weight_class": (["Welterweight"] * n) + (["Women's Strawweight"] * n),
            "label": y_true,
        }
    )
    rows = _compute_bucket_calibration(df, y_prob, y_true, "v-test")

    wcs = {r.weight_class for r in rows}
    assert "Welterweight" in wcs
    assert "Women's Strawweight" in wcs
    genders = {r.gender for r in rows}
    assert "men" in genders
    assert "women" in genders


def test_compute_bucket_calibration_skips_empty_bins() -> None:
    """Bins with no predictions are excluded."""
    n = 20
    # All in 0.2–0.3 bin
    y_prob = np.full(n, 0.25, dtype=np.float64)
    y_true = np.zeros(n, dtype=np.float64)
    df = pd.DataFrame({"weight_class": ["Welterweight"] * n, "label": y_true})

    rows = _compute_bucket_calibration(df, y_prob, y_true, "v-test")

    assert len(rows) == 1
    assert rows[0].bin_min == pytest.approx(0.2)
    assert rows[0].bin_max == pytest.approx(0.3)


def test_compute_bucket_calibration_last_bin_inclusive_of_1() -> None:
    """A prediction of exactly 1.0 falls in the [0.9, 1.0] bin."""
    n = 10
    y_prob = np.full(n, 1.0, dtype=np.float64)
    y_true = np.ones(n, dtype=np.float64)
    df = pd.DataFrame({"weight_class": ["Heavyweight"] * n, "label": y_true})

    rows = _compute_bucket_calibration(df, y_prob, y_true, "v-test")

    assert len(rows) == 1
    assert rows[0].bin_min == pytest.approx(0.9)
    assert rows[0].bin_max == pytest.approx(1.0)
    assert rows[0].sample_size == n


# ── _apply_calibration + integration ─────────────────────────────────────────


def test_apply_calibration_returns_fitted_wrapper() -> None:
    """_apply_calibration wraps and fits the model without errors."""
    from sklearn.linear_model import LogisticRegression

    rng = np.random.default_rng(42)
    n = 100
    X = rng.standard_normal((n, 3)).astype(np.float64)
    y = (X[:, 0] > 0).astype(np.float64)

    raw_model = LogisticRegression(C=1.0, random_state=42)
    raw_model.fit(X, y)

    calibrated = _apply_calibration(raw_model, X, y, "isotonic")
    probs: npt.NDArray[np.float64] = np.asarray(
        calibrated.predict_proba(X)[:, 1], dtype=np.float64
    )
    assert probs.shape == (n,)
    assert float(probs.min()) >= 0.0
    assert float(probs.max()) <= 1.0


def test_integration_calibration_adjustment_brings_buckets_within_5pp() -> None:
    """After isotonic calibration, each populated bucket deviates < 5pp."""
    from sklearn.linear_model import LogisticRegression

    rng = np.random.default_rng(0)
    n = 300

    # Synthetic features: 5 random columns
    X = rng.standard_normal((n, 5)).astype(np.float64)
    # Label determined by first feature + noise
    y = (X[:, 0] + rng.standard_normal(n) * 0.3 > 0).astype(np.float64)

    # Fit model on full data (same data used for calibration: worst case, not realistic)
    raw_model = LogisticRegression(C=0.01, max_iter=500, random_state=42)
    raw_model.fit(X, y)

    calibrated = _apply_calibration(raw_model, X, y, "isotonic")

    y_prob_cal: npt.NDArray[np.float64] = np.asarray(
        calibrated.predict_proba(X)[:, 1], dtype=np.float64
    )

    df = pd.DataFrame({"weight_class": ["Welterweight"] * n, "label": y})
    after_rows = _compute_bucket_calibration(df, y_prob_cal, y, "v-integration")

    for r in after_rows:
        if r.sample_size < 5:
            continue
        deviation = abs(r.predicted_mean - r.realized_rate)
        assert (
            deviation <= 0.05
        ), f"Bucket {r.bin_min:.1f}–{r.bin_max:.1f}: deviation {deviation:.3f} > 0.05"


# ── _write_calibration_rows (mocked) ─────────────────────────────────────────


def test_write_calibration_rows_calls_insert() -> None:
    """_write_calibration_rows sends the correct payload to supabase-py."""
    from ml_service.training.calibrate import _write_calibration_rows

    rows = [
        CalibrationRow(
            model_version="predictor-run1",
            weight_class="Welterweight",
            gender="men",
            bin_min=0.5,
            bin_max=0.6,
            predicted_mean=0.55,
            realized_rate=0.50,
            sample_size=30,
        )
    ]

    mock_db = MagicMock()
    mock_db.table.return_value.insert.return_value.execute.return_value = MagicMock()

    with patch("ml_service.training.calibrate.get_db", return_value=mock_db):
        _write_calibration_rows(rows)

    mock_db.table.assert_called_once_with("model_calibration")
    call_args = mock_db.table.return_value.insert.call_args[0][0]
    assert len(call_args) == 1
    assert call_args[0]["model_version"] == "predictor-run1"
    assert call_args[0]["weight_class"] == "Welterweight"
    assert call_args[0]["gender"] == "men"
    assert call_args[0]["sample_size"] == 30


# ── main(): calibrates with the model's own feature_list (regression) ────────
# calibrate once re-derived the feature columns from the dataset schema (raw A, raw B
# and difference columns) while train.py had moved to difference-only features, so the
# model got the wrong number of inputs and every calibration run failed. It must use
# the artifact's feature_list.


def test_build_feature_matrix_uses_exactly_the_given_columns() -> None:
    from ml_service.training.calibrate import _build_feature_matrix

    df = _make_df(10)
    df["fighter_a_minus_fighter_b_win_pct"] = np.linspace(-1, 1, 10)
    X, y, cols, subset = _build_feature_matrix(
        df, ["fighter_a_minus_fighter_b_win_pct"]
    )
    assert cols == ["fighter_a_minus_fighter_b_win_pct"]
    assert X.shape == (10, 1)  # not the raw win_pct / b_win_pct columns
    assert len(subset) == 10 and y.shape == (10,)


def test_build_feature_matrix_rejects_a_missing_model_column() -> None:
    from ml_service.training.calibrate import _build_feature_matrix

    with pytest.raises(ValueError, match="missing model feature columns"):
        _build_feature_matrix(_make_df(5), ["fighter_a_minus_fighter_b_win_pct"])


def test_main_calibrates_a_difference_only_model(tmp_path: Any) -> None:
    import json

    import joblib
    from xgboost import XGBClassifier

    from ml_service.training.calibrate import main

    rng = np.random.default_rng(1)
    n = 400
    d = rng.normal(size=n)
    df = pd.DataFrame(
        {
            "fight_id": [str(i) for i in range(n)],
            "event_date": ["2022-06-01"] * (n // 2) + ["2024-06-01"] * (n // 2),
            "weight_class": ["Welterweight"] * n,
            "label": (d + rng.normal(scale=1.5, size=n) > 0).astype(float),
            "win_pct": rng.uniform(0, 1, n),
            "b_win_pct": rng.uniform(0, 1, n),
            "fighter_a_minus_fighter_b_win_pct": d,
        }
    )
    ds_dir, art_dir, report_dir = tmp_path / "ds", tmp_path / "art", tmp_path / "rep"
    for p in (ds_dir, art_dir, report_dir):
        p.mkdir()
    df.to_parquet(ds_dir / "ds1.parquet")
    (ds_dir / "ds1_manifest.json").write_text(
        json.dumps({"feature_schema": ["win_pct"]})
    )

    cols = ["fighter_a_minus_fighter_b_win_pct"]
    model = XGBClassifier(n_estimators=20, max_depth=2, verbosity=0).fit(
        df[cols].to_numpy(), df["label"].to_numpy()
    )
    joblib.dump(model, art_dir / "predictor-run1.joblib")
    (art_dir / "predictor-run1.metadata.json").write_text(
        json.dumps(
            {
                "feature_list": cols,
                "dataset_manifest_reference": "ds1",
                "training_config": {"train_cutoff": "2024-01-01"},
            }
        )
    )
    settings = MagicMock()
    settings.ml_dataset_output_dir = str(ds_dir)
    settings.ml_model_artifact_dir = str(art_dir)
    settings.ml_model_storage_bucket = "model-artifacts"

    with (
        patch("ml_service.training.calibrate.get_settings", return_value=settings),
        patch("ml_service.training.calibrate.init_observability"),
        patch("ml_service.training.calibrate._REPORT_SUBDIR", str(report_dir)),
    ):
        assert main(["--model", "run1", "--no-upload"]) == 0


# ── the pickled wrapper must be importable by the running service (regression) ─


def test_calibrated_predictor_lives_in_an_importable_module() -> None:
    import inspect

    import ml_service.training.calibrate as calibrate_module
    from ml_service.models.calibrated import CalibratedPredictor

    # calibrate.py runs as `python -m ...`, so a class defined there pickles as
    # `__main__.CalibratedPredictor` and the service cannot load the artifact.
    assert CalibratedPredictor.__module__ == "ml_service.models.calibrated"
    assert calibrate_module.CalibratedPredictor is CalibratedPredictor
    assert "class CalibratedPredictor" not in inspect.getsource(calibrate_module)


def test_calibrated_predictor_loads_in_a_fresh_interpreter(tmp_path: Any) -> None:
    import subprocess
    import sys

    import joblib
    from sklearn.isotonic import IsotonicRegression
    from xgboost import XGBClassifier

    from ml_service.models.calibrated import CalibratedPredictor

    rng = np.random.default_rng(0)
    X = rng.normal(size=(200, 1))
    y = (X[:, 0] + rng.normal(scale=1.0, size=200) > 0).astype(float)
    base = XGBClassifier(n_estimators=10, max_depth=2, verbosity=0).fit(X, y)
    raw = base.predict_proba(X)[:, 1]
    iso = IsotonicRegression(out_of_bounds="clip").fit(raw, y)
    path = tmp_path / "artifact.joblib"
    joblib.dump(CalibratedPredictor(base_model=base, calibrator=iso), path)

    # What the service does at startup: a brand-new process that only imports joblib.
    # (joblib/pickle executes code on load: safe here because the file was just
    # written by this test; in production the artifact comes from the private
    # model-artifacts bucket: no storage policies, writable only with the
    # server-side secret key.)
    code = (
        "import joblib, numpy as np;"
        f"m = joblib.load(r'{path}');"
        "p = m.predict_proba(np.zeros((1, 1)));"
        "assert p.shape == (1, 2) and abs(p.sum() - 1) < 1e-9"
    )
    result = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
