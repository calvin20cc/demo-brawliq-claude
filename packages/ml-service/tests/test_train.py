"""Tests for ml_service.training.train."""

from __future__ import annotations

from datetime import date
from typing import Any
from unittest.mock import MagicMock, patch

import numpy as np
import numpy.typing as npt
import pandas as pd
import pytest  # noqa: F401

from ml_service.training.train import (
    RollingEvaluation,
    _augment_antisymmetric,
    _build_feature_matrix,
    _chronological_split,
    _gate_failures,
    _infer_gender,
    _naive_baseline_accuracy,
    _reliability_diagram,
    _rolling_evaluation,
    main,
)

# ── Shared fixtures ───────────────────────────────────────────────────────────


def _make_df(n: int = 20) -> pd.DataFrame:
    rng = np.random.default_rng(0)
    return pd.DataFrame(
        {
            "fight_id": [str(i) for i in range(n)],
            "event_date": pd.date_range("2020-01-01", periods=n, freq="ME").strftime(
                "%Y-%m-%d"
            ),
            "weight_class": ["Welterweight"] * n,
            "label": rng.integers(0, 2, n),
            "win_pct": rng.uniform(0, 1, n),
            "b_win_pct": rng.uniform(0, 1, n),
            "fighter_a_minus_fighter_b_win_pct": rng.uniform(-1, 1, n),
        }
    )


# ── _naive_baseline_accuracy ──────────────────────────────────────────────────


def test_naive_baseline_accuracy_all_correct() -> None:
    """When A always has higher win_pct and always wins, accuracy = 1.0."""
    df = pd.DataFrame(
        {
            "win_pct": [0.8, 0.7, 0.9],
            "b_win_pct": [0.2, 0.3, 0.1],
            "label": [1, 1, 1],
        }
    )
    assert _naive_baseline_accuracy(df) == pytest.approx(1.0)


def test_naive_baseline_accuracy_all_wrong() -> None:
    """When A always has higher win_pct but B always wins, accuracy = 0.0."""
    df = pd.DataFrame(
        {
            "win_pct": [0.8, 0.7, 0.9],
            "b_win_pct": [0.2, 0.3, 0.1],
            "label": [0, 0, 0],
        }
    )
    assert _naive_baseline_accuracy(df) == pytest.approx(0.0)


def test_naive_baseline_accuracy_tie_predicts_zero() -> None:
    """Equal win_pct → predict 0; correct only when label == 0."""
    df = pd.DataFrame(
        {
            "win_pct": [0.5, 0.5],
            "b_win_pct": [0.5, 0.5],
            "label": [0, 1],
        }
    )
    assert _naive_baseline_accuracy(df) == pytest.approx(0.5)


def test_naive_baseline_accuracy_nan_treated_as_zero() -> None:
    """NaN win_pct/b_win_pct are filled with 0 before comparison."""
    df = pd.DataFrame(
        {
            "win_pct": [float("nan"), 0.8],
            "b_win_pct": [0.5, float("nan")],
            # NaN vs 0.5: 0 > 0.5 = False → predict 0, label 0 ✓
            # 0.8 vs NaN: 0.8 > 0 = True → predict 1, label 1 ✓
            "label": [0, 1],
        }
    )
    assert _naive_baseline_accuracy(df) == pytest.approx(1.0)


# ── _chronological_split ──────────────────────────────────────────────────────


def test_chronological_split_correct_partition() -> None:
    df = pd.DataFrame(
        {
            "fight_id": ["a", "b", "c", "d"],
            "event_date": ["2023-06-01", "2023-12-31", "2024-01-01", "2024-06-01"],
            "label": [1, 0, 1, 0],
        }
    )
    train, test = _chronological_split(df, date(2024, 1, 1))
    assert list(train["event_date"]) == ["2023-06-01", "2023-12-31"]
    assert list(test["event_date"]) == ["2024-01-01", "2024-06-01"]


def test_chronological_split_both_non_empty() -> None:
    df = _make_df(20)
    train, test = _chronological_split(df, date(2021, 1, 1))
    assert len(train) > 0
    assert len(test) > 0


def test_chronological_split_empty_test_raises() -> None:
    df = pd.DataFrame(
        {
            "fight_id": ["a", "b"],
            "event_date": ["2020-01-01", "2020-06-01"],
            "label": [1, 0],
        }
    )
    with pytest.raises(ValueError, match="Test set empty"):
        _chronological_split(df, date(2025, 1, 1))


def test_chronological_split_empty_train_raises() -> None:
    df = pd.DataFrame(
        {
            "fight_id": ["a", "b"],
            "event_date": ["2025-01-01", "2025-06-01"],
            "label": [1, 0],
        }
    )
    with pytest.raises(ValueError, match="Train set empty"):
        _chronological_split(df, date(2024, 1, 1))


# ── _infer_gender ─────────────────────────────────────────────────────────────


def test_infer_gender_womens_division() -> None:
    assert _infer_gender("Women's Strawweight") == "women"


def test_infer_gender_mens_division() -> None:
    assert _infer_gender("Welterweight") == "men"


def test_infer_gender_empty_string() -> None:
    assert _infer_gender("") == "men"


# ── _build_feature_matrix ────────────────────────────────────────────────────


def test_build_feature_matrix_correct_shape() -> None:
    df = _make_df(10)
    X, y, cols = _build_feature_matrix(df, ["win_pct"])
    # Difference features only: one column per retained feature.
    assert X.shape == (10, 1)
    assert y.shape == (10,)
    assert cols == ["fighter_a_minus_fighter_b_win_pct"]


def test_build_feature_matrix_drops_nan_rows() -> None:
    df = _make_df(10)
    df.loc[0, "fighter_a_minus_fighter_b_win_pct"] = float("nan")
    X, y, cols = _build_feature_matrix(df, ["win_pct"])
    assert X.shape[0] == 9


def test_build_feature_matrix_no_nan_all_retained() -> None:
    df = _make_df(10)
    X, y, cols = _build_feature_matrix(df, ["win_pct"])
    assert X.shape[0] == 10


def test_build_feature_matrix_skips_missing_columns() -> None:
    """Columns not in the DataFrame are silently skipped."""
    df = _make_df(5)
    # "missing_feat" has no corresponding columns in df
    X, y, cols = _build_feature_matrix(df, ["win_pct", "missing_feat"])
    assert "missing_feat" not in cols
    assert cols == ["fighter_a_minus_fighter_b_win_pct"]
    assert X.shape[1] == 1


# ── _augment_antisymmetric ───────────────────────────────────────────────────


def test_augment_antisymmetric_adds_the_mirrored_fights() -> None:
    X = np.array([[0.2, -1.0], [3.0, 0.5]], dtype=np.float64)
    y = np.array([1.0, 0.0], dtype=np.float64)
    X2, y2 = _augment_antisymmetric(X, y)
    assert X2.shape == (4, 2)
    assert X2[:2].tolist() == X.tolist()  # originals first, unchanged
    assert X2[2:].tolist() == (-X).tolist()  # swapped fighters negate the differences
    assert y2.tolist() == [1.0, 0.0, 0.0, 1.0]  # and flip the outcome


def test_augment_antisymmetric_is_balanced_and_does_not_mutate_inputs() -> None:
    X = np.array([[1.0], [2.0], [3.0]], dtype=np.float64)
    y = np.array([1.0, 1.0, 1.0], dtype=np.float64)
    X_before, y_before = X.copy(), y.copy()
    _, y2 = _augment_antisymmetric(X, y)
    assert y2.mean() == 0.5  # no corner-order bias possible, whatever the input labels
    assert X.tolist() == X_before.tolist() and y.tolist() == y_before.tolist()


# ── _reliability_diagram ─────────────────────────────────────────────────────


def test_reliability_diagram_structure() -> None:
    rng = np.random.default_rng(42)
    n = 100
    y_true = rng.integers(0, 2, n).astype(np.float64)
    y_prob = rng.uniform(0.01, 0.99, n).astype(np.float64)
    result = _reliability_diagram(y_true, y_prob, n_bins=5)
    assert isinstance(result, list)
    assert len(result) > 0
    for b in result:
        assert "predicted_mean" in b
        assert "realized_rate" in b
        assert 0.0 <= b["predicted_mean"] <= 1.0
        assert 0.0 <= b["realized_rate"] <= 1.0


def test_reliability_diagram_values_are_floats() -> None:
    rng = np.random.default_rng(7)
    y_true = rng.integers(0, 2, 80).astype(np.float64)
    y_prob = rng.uniform(0.05, 0.95, 80).astype(np.float64)
    result = _reliability_diagram(y_true, y_prob, n_bins=4)
    for b in result:
        assert isinstance(b["predicted_mean"], float)
        assert isinstance(b["realized_rate"], float)


# ── Launch gate ───────────────────────────────────────────────────────────────


class _AlwaysZeroClassifier:
    """Stub classifier that always predicts class 0 — forces gate failure."""

    def __init__(self) -> None:
        self.feature_importances_: npt.NDArray[np.float64] = np.array(
            [1.0, 0.5, 0.3], dtype=np.float64
        )

    def predict(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        return np.zeros(len(X), dtype=np.float64)

    def predict_proba(self, X: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
        return np.column_stack([np.ones(len(X)), np.zeros(len(X))]).astype(np.float64)


def _gate_dataset() -> tuple[pd.DataFrame, dict[str, Any]]:
    """Dataset where naive accuracy = 1.0 on the test set (A always wins)."""
    n_train, n_test = 30, 20
    n = n_train + n_test
    df = pd.DataFrame(
        {
            "fight_id": [str(i) for i in range(n)],
            "event_date": ["2022-01-01"] * n_train + ["2024-06-01"] * n_test,
            "weight_class": ["Welterweight"] * n,
            "label": [1] * n,
            "win_pct": [0.9] * n,
            "b_win_pct": [0.1] * n,
            "fighter_a_minus_fighter_b_win_pct": [0.8] * n,
        }
    )
    manifest: dict[str, Any] = {
        "feature_schema": ["win_pct"],
        "dataset_content_hash": "abc123",
        "row_count": n,
        "start_date": "2022-01-01",
        "end_date": "2024-06-01",
    }
    return df, manifest


def test_launch_gate_fires_when_primary_does_not_beat_naive() -> None:
    """main() returns 1 when the model fails the launch gate."""
    df, manifest = _gate_dataset()

    mock_settings = MagicMock()
    mock_settings.ml_dataset_output_dir = "."
    mock_settings.ml_model_artifact_dir = "."
    mock_settings.ml_model_storage_bucket = "model-artifacts"

    # LR pipeline stub — also predicts 0 (doesn't affect gate, just needs valid shape)
    mock_lr: MagicMock = MagicMock()
    mock_lr.predict.side_effect = lambda X: np.zeros(len(X), dtype=np.float64)
    mock_lr.predict_proba.side_effect = lambda X: np.column_stack(
        [np.ones(len(X)), np.zeros(len(X))]
    ).astype(np.float64)

    with (
        patch("ml_service.training.train.get_settings", return_value=mock_settings),
        patch("ml_service.training.train.init_observability"),
        patch("ml_service.training.train._load_dataset", return_value=(df, manifest)),
        patch("ml_service.training.train._train_logistic", return_value=mock_lr),
        patch(
            "ml_service.training.train._train_xgboost",
            return_value=_AlwaysZeroClassifier(),
        ),
    ):
        result = main(["--dataset", "test_run", "--no-upload"])

    assert result == 1


# ── launch gate (probability quality, rolling yearly folds) ──────────────────


def _rolling(acc: float, naive: float, ll: float) -> RollingEvaluation:
    return RollingEvaluation(
        folds=[
            {
                "year": 2024.0,
                "n_test": 300.0,
                "accuracy": acc,
                "naive_accuracy": naive,
                "log_loss": ll,
            }
        ],
        mean_accuracy=acc,
        mean_naive_accuracy=naive,
        mean_log_loss=ll,
    )


def test_gate_passes_when_calibrated_and_not_worse_than_baseline() -> None:
    # log-loss 0.65 beats a coin flip (0.693) by > 0.02; accuracy >= baseline.
    assert _gate_failures(0.644, 0.626, _rolling(0.613, 0.606, 0.65)) == []


def test_gate_does_not_require_a_5pp_accuracy_margin_any_more() -> None:
    assert _gate_failures(0.63, 0.626, _rolling(0.61, 0.606, 0.655)) == []


def test_gate_fails_for_a_coin_flip_model_even_if_accuracy_looks_fine() -> None:
    # The pre-fix XGBoost: log-loss 0.693 (no probability skill).
    failures = _gate_failures(0.64, 0.626, _rolling(0.62, 0.606, 0.693))
    assert len(failures) == 1 and "coin flip" in failures[0]


def test_gate_fails_when_log_loss_improvement_is_too_small() -> None:
    # 0.685 is better than a coin flip but not by the required 0.02.
    assert _gate_failures(0.64, 0.626, _rolling(0.62, 0.606, 0.685))


def test_gate_fails_when_rolling_accuracy_is_below_baseline() -> None:
    failures = _gate_failures(0.64, 0.626, _rolling(0.59, 0.606, 0.65))
    assert len(failures) == 1 and "rolling accuracy" in failures[0]


def test_gate_fails_when_split_accuracy_is_below_baseline() -> None:
    failures = _gate_failures(0.60, 0.626, _rolling(0.613, 0.606, 0.65))
    assert len(failures) == 1 and "split accuracy" in failures[0]


def test_gate_reports_every_failing_criterion() -> None:
    assert len(_gate_failures(0.55, 0.626, _rolling(0.55, 0.606, 0.70))) == 3


def test_gate_fails_closed_without_any_rolling_fold() -> None:
    failures = _gate_failures(0.9, 0.5, None)
    assert len(failures) == 1 and "rolling" in failures[0]


def _years_df(per_year: int, years: list[int], seed: int = 0) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for year in years:
        for i in range(per_year):
            d = rng.normal()
            rows.append(
                {
                    "fight_id": f"{year}-{i}",
                    "event_date": f"{year}-06-{1 + i % 28:02d}",
                    "weight_class": "Welterweight",
                    "label": int(d + rng.normal(scale=1.5) > 0),
                    "win_pct": 0.5 + d / 10,
                    "b_win_pct": 0.5,
                    "fighter_a_minus_fighter_b_win_pct": d,
                }
            )
    return pd.DataFrame(rows)


def test_rolling_evaluation_uses_only_past_years_and_skips_small_folds() -> None:
    df = _years_df(600, [2020, 2021, 2022, 2023])
    result = _rolling_evaluation(df, ["win_pct"])
    assert result is not None
    # 2020 has no history, 2021 has 600 (< 1000) prior rows: only 2022 and 2023 qualify.
    assert [int(f["year"]) for f in result.folds] == [2022, 2023]
    assert 0.0 < result.mean_log_loss < 1.0


def test_rolling_evaluation_returns_none_without_enough_history() -> None:
    assert _rolling_evaluation(_years_df(50, [2022, 2023]), ["win_pct"]) is None
