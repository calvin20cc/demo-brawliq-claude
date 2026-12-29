"""Tests for ml_service.models.predictor."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any
from unittest.mock import MagicMock, patch

import numpy as np
import pytest

from ml_service.models.predictor import (
    ConfidenceBand,
    FeatureContribution,
    PredictionResult,
    _build_inference_vector,
    _compute_shap_contributions,
    _fetch_current_elo_rating,
    _fetch_most_recent_weight_class,
    _fill_opponent_prior_win_pct,
    _get_base_model,
    _lookup_calibration,
    compute_bin_min,
    predict,
    predict_matchup,
)
from ml_service.training.features import (
    FEATURE_SCHEMA,
    FighterHistory,
    FightRecord,
    InsufficientHistoryError,
)

# ── Fixtures ──────────────────────────────────────────────────────────────────


def _make_history(
    fighter_id: str,
    n_fights: int = 5,
    stance: str = "Orthodox",
) -> FighterHistory:
    """Build a FighterHistory with n synthetic fights (no rounds data)."""
    fights = [
        FightRecord(
            fight_id=f"fight-{i}",
            event_date=date(2023, 1 + i, 1),
            opponent_id=f"opp-{i}",
            won=bool(i % 2 == 0),
            draw=False,
            no_contest=False,
            method="KO" if i % 2 == 0 else "Decision - Unanimous",
            weight_class="Welterweight",
        )
        for i in range(n_fights)
    ]
    return FighterHistory(fighter_id=fighter_id, stance=stance, fights=fights)


# ── _get_base_model ───────────────────────────────────────────────────────────


def test_get_base_model_unwraps_calibrated_predictor() -> None:
    inner = MagicMock()
    wrapper = MagicMock()
    wrapper.base_model = inner
    assert _get_base_model(wrapper) is inner


def test_get_base_model_returns_bare_model() -> None:
    bare = MagicMock(spec=[])  # no base_model attribute
    assert _get_base_model(bare) is bare


# ── _compute_bin_min ──────────────────────────────────────────────────────────


def test_compute_bin_min_midpoint() -> None:
    assert compute_bin_min(0.55) == pytest.approx(0.5)


def test_compute_bin_min_boundary() -> None:
    assert compute_bin_min(0.0) == pytest.approx(0.0)
    assert compute_bin_min(0.9) == pytest.approx(0.9)
    assert compute_bin_min(0.99) == pytest.approx(0.9)


# ── _lookup_calibration ───────────────────────────────────────────────────────


def test_lookup_calibration_returns_realized_rate() -> None:
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.eq.return_value.eq.return_value.limit.return_value.execute.return_value.data = [  # noqa: E501
        {"realized_rate": 0.62}
    ]
    result = _lookup_calibration("v1", "Welterweight", "men", 0.65, mock_db)
    assert result == pytest.approx(0.62)


def test_lookup_calibration_returns_none_when_no_rows() -> None:
    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.eq.return_value.eq.return_value.limit.return_value.execute.return_value.data = (  # noqa: E501
        []
    )
    result = _lookup_calibration("v1", "Welterweight", "men", 0.65, mock_db)
    assert result is None


# ── _fetch_current_elo_rating ─────────────────────────────────────────────────


def _elo_rating_chain(mock_db: MagicMock) -> Any:
    return (
        mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    )


def test_fetch_current_elo_rating_returns_value() -> None:
    mock_db = MagicMock()
    chain = _elo_rating_chain(mock_db)
    chain.maybe_single.return_value.execute.return_value.data = {"rating": 1584.5}
    result = _fetch_current_elo_rating("fighter-1", "Welterweight", mock_db)
    assert result == pytest.approx(1584.5)


def test_fetch_current_elo_rating_returns_none_when_no_row() -> None:
    # postgrest's maybe_single().execute() returns None itself (not a response
    # object with data=None) when zero rows match — regression test for the
    # AttributeError this caused in predict_upcoming.py against live data
    # (a fighter with no fighter_ratings row, e.g. never had a rated fight).
    mock_db = MagicMock()
    chain = _elo_rating_chain(mock_db)
    chain.maybe_single.return_value.execute.return_value = None
    result = _fetch_current_elo_rating("fighter-1", "Welterweight", mock_db)
    assert result is None


def test_fetch_current_elo_rating_returns_none_when_data_is_none() -> None:
    mock_db = MagicMock()
    chain = _elo_rating_chain(mock_db)
    chain.maybe_single.return_value.execute.return_value.data = None
    result = _fetch_current_elo_rating("fighter-1", "Welterweight", mock_db)
    assert result is None


# ── _compute_shap_contributions ───────────────────────────────────────────────


def test_compute_shap_contributions_with_xgboost() -> None:
    from xgboost import XGBClassifier

    rng = np.random.default_rng(0)
    n = 100
    X = rng.standard_normal((n, 4)).astype(np.float64)
    y = (X[:, 0] > 0).astype(int)
    model = XGBClassifier(n_estimators=10, max_depth=2, verbosity=0, random_state=42)
    model.fit(X, y)

    feature_names = ["win_pct", "b_win_pct", "diff_win_pct", "slpm"]
    X_test = rng.standard_normal((1, 4)).astype(np.float64)
    contribs = _compute_shap_contributions(model, X_test, feature_names)

    assert len(contribs) <= 3
    assert all(isinstance(c, FeatureContribution) for c in contribs)
    assert all(c.feature_name in feature_names for c in contribs)


def test_compute_shap_contributions_returns_empty_on_non_xgboost() -> None:
    """Non-XGBoost models (no get_booster) silently return empty list."""
    from sklearn.linear_model import LogisticRegression

    rng = np.random.default_rng(0)
    X = rng.standard_normal((50, 3)).astype(np.float64)
    y = (X[:, 0] > 0).astype(int)
    model = LogisticRegression().fit(X, y)

    feature_names = ["a", "b", "c"]
    X_test = rng.standard_normal((1, 3)).astype(np.float64)
    contribs = _compute_shap_contributions(model, X_test, feature_names)
    assert contribs == []


# ── _fill_opponent_prior_win_pct ──────────────────────────────────────────────


def test_fill_opponent_prior_win_pct_computes_correctly() -> None:
    """A's fight against B gets B's pre-fight win_pct filled in."""
    a_id = "fighter-a"
    b_id = "fighter-b"

    # fighter_b has 3 fights: won 2, lost 1 before 2023-04-01
    history_b = FighterHistory(
        fighter_id=b_id,
        stance=None,
        fights=[
            FightRecord(
                "f1", date(2022, 1, 1), "opp", True, False, False, "KO", "Welterweight"
            ),  # noqa: E501
            FightRecord(
                "f2",
                date(2022, 6, 1),
                "opp2",
                True,
                False,
                False,
                "Decision - Unanimous",
                "Welterweight",
            ),  # noqa: E501
            FightRecord(
                "f3",
                date(2022, 12, 1),
                "opp3",
                False,
                False,
                False,
                "Decision - Unanimous",
                "Welterweight",
            ),  # noqa: E501
        ],
    )
    # fighter_a fought fighter_b on 2023-04-01
    history_a = FighterHistory(
        fighter_id=a_id,
        stance=None,
        fights=[
            FightRecord(
                "f4", date(2023, 4, 1), b_id, True, False, False, "KO", "Welterweight"
            ),  # noqa: E501
        ],
    )

    _fill_opponent_prior_win_pct(history_a, history_b)

    # B had 3 fights before 2023-04-01, won 2 → win_pct = 2/3
    assert history_a.fights[0].opponent_prior_win_pct == pytest.approx(2.0 / 3.0)


def test_fill_opponent_prior_win_pct_noop_for_other_opponents() -> None:
    """Fights against other opponents (not A or B) are left as None."""
    a_id = "fighter-a"
    b_id = "fighter-b"
    history_a = _make_history(a_id)  # fights are against opp-0..4, not fighter-b
    history_b = _make_history(b_id)
    _fill_opponent_prior_win_pct(history_a, history_b)
    for fight in history_a.fights:
        assert fight.opponent_prior_win_pct is None


# ── _build_inference_vector ───────────────────────────────────────────────────


def test_build_inference_vector_shape_and_dtype() -> None:
    history_a = _make_history("fa")
    history_b = _make_history("fb")
    feature_names = [
        col
        for key in FEATURE_SCHEMA
        for col in [key, f"b_{key}", f"fighter_a_minus_fighter_b_{key}"]
    ]
    as_of_date = date(2024, 1, 1)
    X = _build_inference_vector(history_a, history_b, as_of_date, feature_names)
    assert X.shape == (1, len(feature_names))
    assert X.dtype == np.float64


def test_build_inference_vector_no_nan_after_fill() -> None:
    """NaN features (missing stats) are filled with 0.0."""
    history_a = _make_history("fa")
    history_b = _make_history("fb")
    feature_names = [
        col
        for key in FEATURE_SCHEMA
        for col in [key, f"b_{key}", f"fighter_a_minus_fighter_b_{key}"]
    ]
    X = _build_inference_vector(history_a, history_b, date(2024, 1, 1), feature_names)
    assert not np.any(np.isnan(X))


def test_build_inference_vector_train_serve_parity() -> None:
    """Features at inference match build_features for same fighter+date."""
    from ml_service.training.features import build_features

    history_a = _make_history("fa")
    history_b = _make_history("fb")
    as_of_date = date(2024, 1, 1)
    feature_names = ["win_pct", "b_win_pct", "fighter_a_minus_fighter_b_win_pct"]

    X = _build_inference_vector(history_a, history_b, as_of_date, feature_names)

    feats_a = build_features("fa", as_of_date, history=history_a)
    feats_b = build_features("fb", as_of_date, history=history_b)

    # win_pct column (index 0) must match fighter_a's win_pct
    expected_win_pct = feats_a["win_pct"]
    assert X[0, 0] == pytest.approx(expected_win_pct)

    # b_win_pct column (index 1) must match fighter_b's win_pct
    assert X[0, 1] == pytest.approx(feats_b["win_pct"])

    # differential (index 2)
    assert X[0, 2] == pytest.approx(expected_win_pct - feats_b["win_pct"])


def test_build_inference_vector_raises_insufficient_history() -> None:
    """InsufficientHistoryError propagates when a fighter has <3 prior fights."""
    history_a = _make_history("fa", n_fights=1)  # only 1 fight
    history_b = _make_history("fb")
    feature_names = ["win_pct", "b_win_pct", "fighter_a_minus_fighter_b_win_pct"]
    with pytest.raises(InsufficientHistoryError):
        _build_inference_vector(history_a, history_b, date(2024, 1, 1), feature_names)


def test_build_inference_vector_uses_current_elo_ratings() -> None:
    """Story 7.4 — elo ratings passed in populate the elo_rating_before columns."""
    history_a = _make_history("fa")
    history_b = _make_history("fb")
    feature_names = [
        "elo_rating_before",
        "b_elo_rating_before",
        "fighter_a_minus_fighter_b_elo_rating_before",
    ]
    X = _build_inference_vector(
        history_a,
        history_b,
        date(2024, 1, 1),
        feature_names,
        elo_rating_a=1600.0,
        elo_rating_b=1500.0,
    )
    assert X[0, 0] == pytest.approx(1600.0)
    assert X[0, 1] == pytest.approx(1500.0)
    assert X[0, 2] == pytest.approx(100.0)


def test_build_inference_vector_missing_elo_rating_fills_zero() -> None:
    """A fighter with no current rating gets NaN -> filled to 0.0, not dropped."""
    history_a = _make_history("fa")
    history_b = _make_history("fb")
    feature_names = ["elo_rating_before", "b_elo_rating_before"]
    X = _build_inference_vector(
        history_a,
        history_b,
        date(2024, 1, 1),
        feature_names,
        elo_rating_a=None,
        elo_rating_b=1500.0,
    )
    assert X[0, 0] == pytest.approx(0.0)
    assert X[0, 1] == pytest.approx(1500.0)


# ── confident flag logic ──────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "cal_prob, raw_prob, expected_confident",
    [
        (0.50, 0.50, False),  # in uncertainty band
        (0.45, 0.45, False),  # at lower boundary
        (0.55, 0.55, False),  # at upper boundary
        (0.44, 0.44, True),  # just outside lower bound
        (0.56, 0.56, True),  # just outside upper bound
        (0.80, 0.80, True),  # clearly confident
        (0.20, 0.20, True),  # clearly confident (low probability)
    ],
)
def test_confident_flag_probability_band(
    cal_prob: float, raw_prob: float, expected_confident: bool
) -> None:
    """confident=False when calibrated_probability ∈ [0.45, 0.55]."""

    mock_model = MagicMock()
    mock_model.predict_proba.return_value = np.array([[1 - raw_prob, raw_prob]])

    metadata = {
        "model_version": "predictor-test",
        "feature_list": ["win_pct", "b_win_pct", "fighter_a_minus_fighter_b_win_pct"],
    }

    fa_id = str(uuid.uuid4())
    fb_id = str(uuid.uuid4())
    fight_id = uuid.uuid4()

    history_a = _make_history(fa_id)

    mock_db = MagicMock()

    with (
        patch("ml_service.models.predictor._fetch_fight_row") as mock_fight,
        patch("ml_service.models.predictor._fetch_fighter_history") as mock_hist,
        patch(
            "ml_service.models.predictor._fetch_current_elo_rating", return_value=None
        ),
        patch("ml_service.models.predictor._fill_opponent_prior_win_pct"),
        patch("ml_service.models.predictor._build_inference_vector") as mock_vec,
        patch("ml_service.models.predictor._lookup_calibration", return_value=cal_prob),
        patch(
            "ml_service.models.predictor._compute_shap_contributions", return_value=[]
        ),  # noqa: E501
    ):
        mock_fight.return_value = {
            "id": str(fight_id),
            "fighter_a_id": fa_id,
            "fighter_b_id": fb_id,
            "weight_class": "Welterweight",
            "events": {"event_date": "2024-06-01"},
        }
        mock_hist.return_value = history_a
        mock_vec.return_value = np.zeros((1, 3), dtype=np.float64)

        result = predict(fight_id, model=mock_model, metadata=metadata, db=mock_db)

    assert result.confident is expected_confident


def test_confident_false_when_high_variance() -> None:
    """confident=False when abs(raw - calibrated) >= variance_threshold (0.10)."""
    mock_model = MagicMock()
    # raw=0.75, calibrated lookup will return 0.60 → variance_proxy=0.15 ≥ 0.10
    raw_prob = 0.75
    mock_model.predict_proba.return_value = np.array([[1 - raw_prob, raw_prob]])

    metadata = {
        "model_version": "predictor-test",
        "feature_list": ["win_pct", "b_win_pct", "fighter_a_minus_fighter_b_win_pct"],
    }

    fight_id = uuid.uuid4()
    fa_id = str(uuid.uuid4())
    fb_id = str(uuid.uuid4())

    with (
        patch("ml_service.models.predictor._fetch_fight_row") as mock_fight,
        patch("ml_service.models.predictor._fetch_fighter_history"),
        patch(
            "ml_service.models.predictor._fetch_current_elo_rating", return_value=None
        ),
        patch("ml_service.models.predictor._fill_opponent_prior_win_pct"),
        patch("ml_service.models.predictor._build_inference_vector") as mock_vec,
        patch("ml_service.models.predictor._lookup_calibration", return_value=0.60),
        patch(
            "ml_service.models.predictor._compute_shap_contributions", return_value=[]
        ),  # noqa: E501
    ):
        mock_fight.return_value = {
            "id": str(fight_id),
            "fighter_a_id": fa_id,
            "fighter_b_id": fb_id,
            "weight_class": "Welterweight",
            "events": {"event_date": "2024-06-01"},
        }
        mock_vec.return_value = np.zeros((1, 3), dtype=np.float64)

        result = predict(fight_id, model=mock_model, metadata=metadata, db=MagicMock())

    # variance_proxy = |0.75 - 0.60| = 0.15 ≥ 0.10 → not confident
    assert result.confident is False
    assert result.raw_probability == pytest.approx(0.75)
    assert result.calibrated_probability == pytest.approx(0.60)


# ── Integration test ──────────────────────────────────────────────────────────


def test_predict_integration_returns_valid_result() -> None:
    """Full predict() path with a tiny fitted model and mocked DB."""
    from sklearn.linear_model import LogisticRegression

    rng = np.random.default_rng(42)
    n = 200
    X_syn = rng.standard_normal((n, 3)).astype(np.float64)
    y_syn = (X_syn[:, 0] > 0).astype(int)
    model = LogisticRegression(C=1.0, max_iter=500, random_state=42)
    model.fit(X_syn, y_syn)

    feature_names = [
        "win_pct",
        "b_win_pct",
        "fighter_a_minus_fighter_b_win_pct",
    ]
    metadata = {
        "model_version": "predictor-integration-test",
        "feature_list": feature_names,
    }

    fight_id = uuid.uuid4()
    fa_id = str(uuid.uuid4())
    fb_id = str(uuid.uuid4())

    history_a = _make_history(fa_id)
    history_b = _make_history(fb_id)

    # The vector is 3-element; the LogisticRegression expects 3 features
    X_inference = rng.standard_normal((1, 3)).astype(np.float64)

    with (
        patch("ml_service.models.predictor._fetch_fight_row") as mock_fight,
        patch("ml_service.models.predictor._fetch_fighter_history") as mock_hist,
        patch(
            "ml_service.models.predictor._fetch_current_elo_rating", return_value=None
        ),
        patch("ml_service.models.predictor._fill_opponent_prior_win_pct"),
        patch("ml_service.models.predictor._build_inference_vector") as mock_vec,
        patch("ml_service.models.predictor._lookup_calibration", return_value=None),
        patch(
            "ml_service.models.predictor._compute_shap_contributions", return_value=[]
        ),  # noqa: E501
    ):
        mock_fight.return_value = {
            "id": str(fight_id),
            "fighter_a_id": fa_id,
            "fighter_b_id": fb_id,
            "weight_class": "Lightweight",
            "events": {"event_date": "2024-06-01"},
        }
        mock_hist.side_effect = [history_a, history_b]
        mock_vec.return_value = X_inference

        result = predict(fight_id, model=model, metadata=metadata, db=MagicMock())

    assert isinstance(result, PredictionResult)
    assert 0.0 <= result.raw_probability <= 1.0
    assert 0.0 <= result.calibrated_probability <= 1.0
    # No calibration lookup → calibrated == raw
    assert result.calibrated_probability == pytest.approx(result.raw_probability)
    assert result.model_version == "predictor-integration-test"
    assert isinstance(result.confident, bool)
    assert isinstance(result.confidence_band, ConfidenceBand)
    assert result.confidence_band.low <= result.confidence_band.high


# ── _fetch_most_recent_weight_class ───────────────────────────────────────────


def test_fetch_most_recent_weight_class_returns_value() -> None:
    mock_db = MagicMock()
    chain = mock_db.table.return_value.select.return_value.eq.return_value
    chain.order.return_value.limit.return_value.execute.return_value.data = [
        {"rated_at": "2026-01-01", "weight_class": "Lightweight"}
    ]
    result = _fetch_most_recent_weight_class("fighter-1", mock_db)
    assert result == "Lightweight"


def test_fetch_most_recent_weight_class_returns_none_when_no_rows() -> None:
    mock_db = MagicMock()
    chain = mock_db.table.return_value.select.return_value.eq.return_value
    chain.order.return_value.limit.return_value.execute.return_value.data = []
    result = _fetch_most_recent_weight_class("fighter-1", mock_db)
    assert result is None


def test_fetch_most_recent_weight_class_returns_none_when_value_is_null() -> None:
    # A fighter_rating_history row with no weight_class recorded (shouldn't happen
    # post-migration-0017's NOT NULL, but the column read stays defensive).
    mock_db = MagicMock()
    chain = mock_db.table.return_value.select.return_value.eq.return_value
    chain.order.return_value.limit.return_value.execute.return_value.data = [
        {"rated_at": "2026-01-01", "weight_class": None}
    ]
    result = _fetch_most_recent_weight_class("fighter-1", mock_db)
    assert result is None


# ── predict_matchup ────────────────────────────────────────────────────────────


def test_predict_matchup_integration_returns_valid_result() -> None:
    """Full predict_matchup() path with a tiny fitted model and mocked DB —
    no fight_id, weight_class resolved from fighter A's most recent fight,
    never writes to the predictions table (the caller — the router — decides
    that, and this function never touches `db.table("predictions")`)."""
    from sklearn.linear_model import LogisticRegression

    rng = np.random.default_rng(7)
    n = 200
    X_syn = rng.standard_normal((n, 3)).astype(np.float64)
    y_syn = (X_syn[:, 0] > 0).astype(int)
    model = LogisticRegression(C=1.0, max_iter=500, random_state=7)
    model.fit(X_syn, y_syn)

    feature_names = [
        "win_pct",
        "b_win_pct",
        "fighter_a_minus_fighter_b_win_pct",
    ]
    metadata = {
        "model_version": "predictor-integration-test",
        "feature_list": feature_names,
    }

    fa_id = str(uuid.uuid4())
    fb_id = str(uuid.uuid4())
    history_a = _make_history(fa_id)
    history_b = _make_history(fb_id)
    X_inference = rng.standard_normal((1, 3)).astype(np.float64)

    with (
        patch(
            "ml_service.models.predictor._fetch_most_recent_weight_class",
            return_value="Welterweight",
        ) as mock_weight_class,
        patch("ml_service.models.predictor._fetch_fighter_history") as mock_hist,
        patch(
            "ml_service.models.predictor._fetch_current_elo_rating", return_value=None
        ),
        patch("ml_service.models.predictor._fill_opponent_prior_win_pct"),
        patch("ml_service.models.predictor._build_inference_vector") as mock_vec,
        patch("ml_service.models.predictor._lookup_calibration", return_value=None),
        patch(
            "ml_service.models.predictor._compute_shap_contributions", return_value=[]
        ),
    ):
        mock_hist.side_effect = [history_a, history_b]
        mock_vec.return_value = X_inference

        result = predict_matchup(
            fa_id, fb_id, model=model, metadata=metadata, db=MagicMock()
        )

    assert isinstance(result, PredictionResult)
    assert 0.0 <= result.calibrated_probability <= 1.0
    # Only fighter A's weight class was needed — the `or` fallback short-circuits.
    mock_weight_class.assert_called_once()
    assert mock_weight_class.call_args.args[0] == fa_id
