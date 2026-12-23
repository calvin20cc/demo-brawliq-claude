"""Tests for ml_service.training.features."""

from __future__ import annotations

import math
from datetime import date

import pytest

from ml_service.training.features import (
    FEATURE_SCHEMA,
    MIN_PRIOR_BOUTS,
    FighterHistory,
    FightRecord,
    InsufficientHistoryError,
    RoundRecord,
    build_features,
)

# ── Fixtures ──────────────────────────────────────────────────────────────────


def _round(
    *,
    round_number: int = 1,
    ssl: int = 10,
    ssa: int = 20,
    tdl: int = 1,
    tda: int = 2,
    ctrl: int = 60,
) -> RoundRecord:
    return RoundRecord(
        round_number=round_number,
        sig_strikes_landed=ssl,
        sig_strikes_attempted=ssa,
        takedowns_landed=tdl,
        takedowns_attempted=tda,
        control_time_seconds=ctrl,
    )


def _opp_round(*, round_number: int = 1) -> RoundRecord:
    return RoundRecord(
        round_number=round_number,
        sig_strikes_landed=5,
        sig_strikes_attempted=15,
        takedowns_landed=0,
        takedowns_attempted=1,
        control_time_seconds=0,
    )


def _fight(
    event_date: date,
    *,
    won: bool = True,
    draw: bool = False,
    no_contest: bool = False,
    method: str | None = "Decision - Unanimous",
    rounds: int = 3,
    fight_id: str = "fight-1",
    opp_id: str = "opp-1",
    opp_win_pct: float | None = 0.6,
) -> FightRecord:
    return FightRecord(
        fight_id=fight_id,
        event_date=event_date,
        opponent_id=opp_id,
        won=won,
        draw=draw,
        no_contest=no_contest,
        method=method,
        weight_class="Welterweight",
        rounds_data=[_round(round_number=i + 1) for i in range(rounds)],
        opponent_rounds_data=[_opp_round(round_number=i + 1) for i in range(rounds)],
        opponent_prior_win_pct=opp_win_pct,
    )


def _history_with_fights(fights: list[FightRecord]) -> FighterHistory:
    return FighterHistory(fighter_id="fighter-1", stance="Orthodox", fights=fights)


# Three fights before cutoff — the minimum needed to pass MIN_PRIOR_BOUTS
_CUTOFF = date(2023, 7, 1)
_BASE_FIGHTS = [
    _fight(date(2020, 1, 1), fight_id="f1", opp_id="opp-a", won=True),
    _fight(date(2021, 6, 15), fight_id="f2", opp_id="opp-b", won=False),
    _fight(date(2022, 12, 31), fight_id="f3", opp_id="opp-c", won=True),
]


# ── Tests ─────────────────────────────────────────────────────────────────────


class TestLeakagePrevention:
    def test_future_fights_do_not_affect_output(self) -> None:
        """build_features must ignore fights on or after as_of_date."""
        history_without_future = _history_with_fights(list(_BASE_FIGHTS))

        future_fight = _fight(
            date(2023, 9, 1),
            fight_id="future",
            opp_id="opp-future",
            won=True,
            method="KO/TKO",
        )
        history_with_future = _history_with_fights(list(_BASE_FIGHTS) + [future_fight])

        result_without = build_features(
            "fighter-1", _CUTOFF, history=history_without_future
        )
        result_with = build_features("fighter-1", _CUTOFF, history=history_with_future)

        # Every feature must be identical — future data must not leak in
        for key in FEATURE_SCHEMA:
            val_without = result_without[key]
            val_with = result_with[key]
            if math.isnan(val_without):
                assert math.isnan(val_with), f"{key}: expected NaN but got {val_with}"
            else:
                assert val_without == pytest.approx(val_with), (
                    f"{key}: leakage detected — got {val_with} with future data, "
                    f"expected {val_without}"
                )

    def test_same_date_fight_excluded(self) -> None:
        """A fight on exactly as_of_date must be excluded (strict < filter)."""
        same_day_fight = _fight(
            _CUTOFF,  # same day as cutoff
            fight_id="same-day",
            opp_id="opp-d",
            won=True,
        )
        history_with = _history_with_fights(list(_BASE_FIGHTS) + [same_day_fight])
        history_without = _history_with_fights(list(_BASE_FIGHTS))

        result_with = build_features("fighter-1", _CUTOFF, history=history_with)
        result_without = build_features("fighter-1", _CUTOFF, history=history_without)

        for key in FEATURE_SCHEMA:
            v1 = result_with[key]
            v2 = result_without[key]
            if math.isnan(v1):
                assert math.isnan(v2), f"{key}: same-day fight leaked"
            else:
                assert v1 == pytest.approx(v2), f"{key}: same-day fight leaked"


class TestSchemaStability:
    def test_keys_match_feature_schema_exactly(self) -> None:
        """Returned keys must exactly equal FEATURE_SCHEMA (order matters)."""
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert list(result.keys()) == FEATURE_SCHEMA

    def test_all_values_are_float(self) -> None:
        """Every value in the returned dict must be a Python float (including NaN)."""
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features("fighter-1", _CUTOFF, history=history)
        for key, val in result.items():
            assert isinstance(val, float), f"{key}: expected float, got {type(val)}"


class TestInsufficientHistoryError:
    def test_zero_prior_fights(self) -> None:
        history = _history_with_fights([])
        with pytest.raises(InsufficientHistoryError):
            build_features("fighter-1", _CUTOFF, history=history)

    def test_exactly_min_minus_one_prior_fights(self) -> None:
        fights = [
            _fight(date(2022, 1, i + 1), fight_id=f"f{i}", opp_id=f"opp-{i}")
            for i in range(MIN_PRIOR_BOUTS - 1)
        ]
        history = _history_with_fights(fights)
        with pytest.raises(InsufficientHistoryError):
            build_features("fighter-1", _CUTOFF, history=history)

    def test_exactly_min_prior_fights_succeeds(self) -> None:
        fights = [
            _fight(date(2022, 1, i + 1), fight_id=f"f{i}", opp_id=f"opp-{i}")
            for i in range(MIN_PRIOR_BOUTS)
        ]
        history = _history_with_fights(fights)
        # Should not raise
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert isinstance(result, dict)

    def test_all_fights_are_future(self) -> None:
        future_fights = [
            _fight(date(2024, i + 1, 1), fight_id=f"f{i}", opp_id=f"opp-{i}")
            for i in range(MIN_PRIOR_BOUTS + 2)
        ]
        history = _history_with_fights(future_fights)
        with pytest.raises(InsufficientHistoryError):
            build_features("fighter-1", _CUTOFF, history=history)


class TestFeatureValues:
    def test_win_pct_calculation(self) -> None:
        fights = [
            _fight(date(2020, 1, 1), won=True, fight_id="f1", opp_id="o1"),
            _fight(date(2021, 1, 1), won=True, fight_id="f2", opp_id="o2"),
            _fight(date(2022, 1, 1), won=False, fight_id="f3", opp_id="o3"),
        ]
        history = _history_with_fights(fights)
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert result["wins"] == pytest.approx(2.0)
        assert result["losses"] == pytest.approx(1.0)
        assert result["win_pct"] == pytest.approx(2.0 / 3.0)

    def test_stance_one_hot_orthodox(self) -> None:
        history = FighterHistory(
            fighter_id="f1", stance="Orthodox", fights=list(_BASE_FIGHTS)
        )
        result = build_features("f1", _CUTOFF, history=history)
        assert result["stance_orthodox"] == 1.0
        assert result["stance_southpaw"] == 0.0
        assert result["stance_switch"] == 0.0

    def test_stance_one_hot_null(self) -> None:
        history = FighterHistory(
            fighter_id="f1", stance=None, fights=list(_BASE_FIGHTS)
        )
        result = build_features("f1", _CUTOFF, history=history)
        assert result["stance_orthodox"] == 0.0
        assert result["stance_southpaw"] == 0.0
        assert result["stance_switch"] == 0.0

    def test_nan_physical_features(self) -> None:
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert math.isnan(result["height_cm"])
        assert math.isnan(result["reach_cm"])
        assert math.isnan(result["age_days"])

    def test_career_sub_per_15_is_nan(self) -> None:
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert math.isnan(result["career_sub_per_15"])

    def test_win_streak_consecutive(self) -> None:
        fights = [
            _fight(date(2020, 1, 1), won=False, fight_id="f1", opp_id="o1"),
            _fight(date(2021, 1, 1), won=True, fight_id="f2", opp_id="o2"),
            _fight(date(2022, 1, 1), won=True, fight_id="f3", opp_id="o3"),
        ]
        history = _history_with_fights(fights)
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert result["win_streak"] == pytest.approx(2.0)

    def test_days_since_last_fight(self) -> None:
        last_date = date(2023, 1, 1)
        fights = list(_BASE_FIGHTS[:-1]) + [
            _fight(last_date, fight_id="last", opp_id="opp-last")
        ]
        history = _history_with_fights(fights)
        cutoff = date(2023, 4, 1)
        result = build_features("fighter-1", cutoff, history=history)
        expected_days = float((cutoff - last_date).days)
        assert result["days_since_last_fight"] == pytest.approx(expected_days)

    def test_last3_opp_win_pct_averages_correctly(self) -> None:
        fights = [
            _fight(
                date(2020, 1, 1),
                fight_id="f1",
                opp_id="o1",
                opp_win_pct=0.5,
            ),
            _fight(
                date(2021, 1, 1),
                fight_id="f2",
                opp_id="o2",
                opp_win_pct=0.7,
            ),
            _fight(
                date(2022, 1, 1),
                fight_id="f3",
                opp_id="o3",
                opp_win_pct=0.6,
            ),
        ]
        history = _history_with_fights(fights)
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert result["last3_opp_win_pct"] == pytest.approx((0.5 + 0.7 + 0.6) / 3)

    def test_last3_opp_win_pct_nan_when_all_none(self) -> None:
        fights = [
            _fight(
                date(2020, 1, i + 1),
                fight_id=f"f{i}",
                opp_id=f"o{i}",
                opp_win_pct=None,
            )
            for i in range(3)
        ]
        history = _history_with_fights(fights)
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert math.isnan(result["last3_opp_win_pct"])


class TestEloRatingBefore:
    """Story 7.4 — elo_rating_before is passed in directly, not derived from history."""

    def test_passed_through_value(self) -> None:
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features(
            "fighter-1", _CUTOFF, history=history, elo_rating_before=1584.5
        )
        assert result["elo_rating_before"] == pytest.approx(1584.5)

    def test_none_becomes_nan(self) -> None:
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features("fighter-1", _CUTOFF, history=history)
        assert math.isnan(result["elo_rating_before"])

    def test_zero_is_not_treated_as_missing(self) -> None:
        """0.0 is a real (if unusual) rating value — only None means missing."""
        history = _history_with_fights(list(_BASE_FIGHTS))
        result = build_features(
            "fighter-1", _CUTOFF, history=history, elo_rating_before=0.0
        )
        assert result["elo_rating_before"] == 0.0
