"""Tests for the pure Elo engine (Story 7.1, AC1/AC2/AC5)."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from ingest.elo import (
    DEFAULT_K,
    FINISH_MULTIPLIER,
    INITIAL_RATING,
    FightInput,
    compute_ratings,
    expected_score,
)


def _dt(day: int, *, month: int = 1, year: int = 2026) -> datetime:
    return datetime(year, month, day, tzinfo=UTC)


# Module-level singleton default (not a function call in the signature, per ruff B008).
_DEFAULT_DATE = _dt(1)


def _fight(
    fight_id: str,
    a: str,
    b: str,
    *,
    winner: str | None,
    method: str | None,
    weight_class: str = "Lightweight",
    event_date: datetime | None = _DEFAULT_DATE,
    bout_order: int | None = 1,
    created_at: datetime | None = None,
) -> FightInput:
    return FightInput(
        fight_id=fight_id,
        fighter_a_id=a,
        fighter_b_id=b,
        winner_id=winner,
        method=method,
        weight_class=weight_class,
        event_date=event_date,
        bout_order=bout_order,
        created_at=created_at if created_at is not None else _DEFAULT_DATE,
    )


# ── expected_score ────────────────────────────────────────────────────────────


def test_expected_score_is_half_for_equal_ratings() -> None:
    assert expected_score(1500, 1500) == 0.5


def test_expected_score_symmetry() -> None:
    a, b = expected_score(1600, 1400), expected_score(1400, 1600)
    assert abs((a + b) - 1.0) < 1e-9


def test_expected_score_favors_the_higher_rated_fighter() -> None:
    assert expected_score(1600, 1400) > 0.5


# ── single win / loss ─────────────────────────────────────────────────────────


def test_single_decision_win_moves_both_ratings_oppositely() -> None:
    fights = [_fight("f1", "a", "b", winner="a", method="Decision - Unanimous")]
    history, ratings = compute_ratings(fights)

    by_fighter = {r.fighter_id: r for r in ratings}
    assert by_fighter["a"].rating > INITIAL_RATING
    assert by_fighter["b"].rating < INITIAL_RATING
    # equal starting ratings + K=32, M=1.0, E=0.5 => winner +16, loser -16
    assert by_fighter["a"].rating == INITIAL_RATING + DEFAULT_K * 0.5
    assert by_fighter["b"].rating == INITIAL_RATING - DEFAULT_K * 0.5
    assert len(history) == 2


def test_expected_score_symmetry_within_a_decisive_fight() -> None:
    """Both fighters' deltas sum to zero when M and K are equal (AC5)."""
    fights = [_fight("f1", "a", "b", winner="a", method="Decision - Unanimous")]
    _, ratings = compute_ratings(fights)
    by_fighter = {r.fighter_id: r.rating for r in ratings}
    delta_a = by_fighter["a"] - INITIAL_RATING
    delta_b = by_fighter["b"] - INITIAL_RATING
    assert abs(delta_a + delta_b) < 1e-9


# ── upset vs favorite ─────────────────────────────────────────────────────────


def test_upset_moves_ratings_more_than_a_favorite_win() -> None:
    # Build a pre-existing rating gap: a (via two KO/TKO wins) ends up rated above b.
    warmup = [
        _fight("w1", "a", "x1", winner="a", method="KO/TKO"),
        _fight("w2", "a", "x2", winner="a", method="KO/TKO", bout_order=2),
    ]
    _, warm_ratings = compute_ratings(warmup)
    by_fighter = {r.fighter_id: r.rating for r in warm_ratings}
    rating_a, rating_b = by_fighter["a"], INITIAL_RATING  # b has no warmup fights
    assert rating_a > rating_b

    # Two branches from the identical pre-fight state: the favorite (a) wins as
    # expected, vs. the underdog (b) upsets. Same fighters, same K/M, opposite winner.
    favorite_wins, _ = compute_ratings(
        warmup
        + [
            _fight(
                "f3", "a", "b", winner="a", method="Decision - Unanimous", bout_order=3
            )
        ]
    )
    upset, _ = compute_ratings(
        warmup
        + [
            _fight(
                "f3", "a", "b", winner="b", method="Decision - Unanimous", bout_order=3
            )
        ]
    )

    favorite_gain = next(
        h.rating_after - h.rating_before
        for h in favorite_wins
        if h.fight_id == "f3" and h.fighter_id == "a"
    )
    upset_gain = next(
        h.rating_after - h.rating_before
        for h in upset
        if h.fight_id == "f3" and h.fighter_id == "b"
    )

    assert upset_gain > favorite_gain > 0


# ── draw ──────────────────────────────────────────────────────────────────────


def test_draw_scores_half_for_each_fighter_with_no_winner() -> None:
    fights = [_fight("f1", "a", "b", winner=None, method="Decision - Split")]
    history, ratings = compute_ratings(fights)

    by_fighter = {r.fighter_id: r.rating for r in ratings}
    # Equal starting ratings + a draw => no net change (E=0.5, S=0.5 for both).
    assert by_fighter["a"] == INITIAL_RATING
    assert by_fighter["b"] == INITIAL_RATING
    assert len(history) == 2


def test_draw_requires_decision_method_not_any_null_winner_method() -> None:
    """A null-winner, non-decision-method fight is a no-contest, not a draw."""
    fights = [_fight("f1", "a", "b", winner=None, method="Overturned")]
    history, ratings = compute_ratings(fights)
    assert history == []
    assert ratings == []


# ── no-contest ignored ────────────────────────────────────────────────────────


def test_no_contest_leaves_ratings_unchanged_and_writes_no_history() -> None:
    fights = [
        _fight("f1", "a", "b", winner=None, method="Could Not Continue"),
        _fight("f2", "a", "b", winner=None, method="Other", bout_order=2),
    ]
    history, ratings = compute_ratings(fights)
    assert history == []
    assert ratings == []


# ── finish multiplier ─────────────────────────────────────────────────────────


def test_finish_multiplier_applied_to_ko_tko() -> None:
    decision = compute_ratings(
        [_fight("f1", "a", "b", winner="a", method="Decision - Unanimous")]
    )[1]
    finish = compute_ratings([_fight("f2", "a", "b", winner="a", method="KO/TKO")])[1]

    decision_gain = (
        next(r.rating for r in decision if r.fighter_id == "a") - INITIAL_RATING
    )
    finish_gain = next(r.rating for r in finish if r.fighter_id == "a") - INITIAL_RATING

    assert finish_gain == pytest.approx(decision_gain * FINISH_MULTIPLIER)


def test_submission_and_doctors_stoppage_also_count_as_finishes() -> None:
    sub = compute_ratings([_fight("f1", "a", "b", winner="a", method="Submission")])[1]
    stoppage = compute_ratings(
        [_fight("f2", "a", "b", winner="a", method="TKO - Doctor's Stoppage")]
    )[1]
    decision_gain = DEFAULT_K * 0.5
    expected = decision_gain * FINISH_MULTIPLIER
    sub_gain = next(r.rating for r in sub if r.fighter_id == "a") - INITIAL_RATING
    stoppage_gain = (
        next(r.rating for r in stoppage if r.fighter_id == "a") - INITIAL_RATING
    )
    assert sub_gain == pytest.approx(expected)
    assert stoppage_gain == pytest.approx(expected)


def test_dq_win_is_treated_as_a_decision_not_a_finish() -> None:
    dq = compute_ratings([_fight("f1", "a", "b", winner="a", method="DQ")])[1]
    decision = compute_ratings(
        [_fight("f2", "a", "b", winner="a", method="Decision - Majority")]
    )[1]
    dq_rating = next(r.rating for r in dq if r.fighter_id == "a")
    decision_rating = next(r.rating for r in decision if r.fighter_id == "a")
    assert dq_rating == decision_rating


# ── chronological ordering with same-day bouts ───────────────────────────────


def test_same_day_bouts_are_ordered_by_bout_order_not_input_order() -> None:
    # Fed in reverse bout_order; the engine must still process bout_order=1 first.
    fights = [
        _fight("f2", "a", "c", winner="a", method="KO/TKO", bout_order=2),
        _fight("f1", "a", "b", winner="a", method="KO/TKO", bout_order=1),
    ]
    history, _ = compute_ratings(fights)
    # f1's history rows come before f2's.
    assert [h.fight_id for h in history] == ["f1", "f1", "f2", "f2"]
    # a's rating_before on f2 reflects f1 having already been applied.
    f2_a_row = next(h for h in history if h.fight_id == "f2" and h.fighter_id == "a")
    assert f2_a_row.rating_before > INITIAL_RATING


def test_null_event_date_and_bout_order_sort_last_defensively() -> None:
    fights = [
        _fight(
            "f1",
            "a",
            "b",
            winner="a",
            method="KO/TKO",
            event_date=None,
            bout_order=None,
        ),
        _fight(
            "f2", "a", "c", winner="a", method="KO/TKO", event_date=_dt(1), bout_order=1
        ),
    ]
    history, _ = compute_ratings(fights)
    assert [h.fight_id for h in history] == ["f2", "f2", "f1", "f1"]


# ── idempotency ───────────────────────────────────────────────────────────────


def test_repeat_run_on_unchanged_input_is_idempotent() -> None:
    fights = [
        _fight("f1", "a", "b", winner="a", method="KO/TKO"),
        _fight("f2", "b", "c", winner="c", method="Decision - Split", bout_order=2),
    ]
    history1, ratings1 = compute_ratings(fights)
    history2, ratings2 = compute_ratings(fights)
    assert history1 == history2
    assert ratings1 == ratings2


# ── a fighter with one fight ──────────────────────────────────────────────────


def test_fighter_with_a_single_fight_gets_rated_fights_one() -> None:
    fights = [_fight("f1", "a", "b", winner="a", method="KO/TKO")]
    _, ratings = compute_ratings(fights)
    by_fighter = {r.fighter_id: r for r in ratings}
    assert by_fighter["a"].rated_fights == 1
    assert by_fighter["b"].rated_fights == 1
    assert by_fighter["a"].last_fought_at == _dt(1)


def test_engine_has_no_cancelled_or_scheduled_branch_to_test() -> None:
    # The repository layer only loads status='completed' fights; this just documents
    # that the engine has no separate "is this cancelled/scheduled" branch to test.
    fights = [_fight("f1", "a", "b", winner="a", method="KO/TKO")]
    history, _ = compute_ratings(fights)
    assert len(history) == 2
