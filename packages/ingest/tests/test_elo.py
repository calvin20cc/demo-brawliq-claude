"""Tests for the pure Elo engine (Story 7.1, AC1/AC2/AC5)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from ingest.elo import (
    DECAY_FLOOR_FRACTION,
    DECAY_GRACE_MONTHS,
    DECAY_MONTHLY_RATE,
    DEFAULT_K,
    DIVISION_MOVE_DAMPING,
    FINISH_MULTIPLIER,
    INITIAL_RATING,
    FighterRatingResult,
    FightInput,
    RatingHistoryRow,
    expected_score,
)
from ingest.elo import compute_ratings as _real_compute_ratings


def _dt(day: int, *, month: int = 1, year: int = 2026) -> datetime:
    return datetime(year, month, day, tzinfo=UTC)


# Module-level singleton default (not a function call in the signature, per ruff B008).
_DEFAULT_DATE = _dt(1)


def compute_ratings(
    fights: list[FightInput], *, as_of: datetime | None = None
) -> tuple[list[RatingHistoryRow], list[FighterRatingResult]]:
    """Thin wrapper pinning `as_of` to `_DEFAULT_DATE` by default.

    Nearly every test in this file fights are dated at/near `_DEFAULT_DATE` and
    asserts exact, decay-free rating math (Story 7.1 era) — without a fixed
    `as_of`, `compute_ratings()`'s real default (`datetime.now(UTC)`) would make
    those assertions silently time-dependent, passing today and failing once
    real wall-clock time crosses Story 7.5's 12-month decay grace period
    relative to these fixtures' dates. Tests that actually exercise decay pass
    `as_of` explicitly, overriding this default.
    """
    return _real_compute_ratings(
        fights, as_of=as_of if as_of is not None else _DEFAULT_DATE
    )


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


# ── per-weight-class segmentation (Story 7.5, Decision 1) ───────────────────────


def test_a_fighter_gets_one_rating_per_weight_class_they_compete_in() -> None:
    fights = [
        _fight("f1", "a", "x", winner="a", method="KO/TKO", weight_class="Lightweight"),
        _fight(
            "f2",
            "a",
            "y",
            winner="a",
            method="KO/TKO",
            weight_class="Welterweight",
            bout_order=2,
        ),
    ]
    _, ratings = compute_ratings(fights)
    a_rows = [r for r in ratings if r.fighter_id == "a"]
    assert {r.weight_class for r in a_rows} == {"Lightweight", "Welterweight"}
    assert len(a_rows) == 2


def test_a_cross_division_fight_does_not_touch_the_fighters_other_pools() -> None:
    fights = [
        _fight("f1", "a", "x", winner="a", method="KO/TKO", weight_class="Lightweight"),
        _fight(
            "f2",
            "a",
            "y",
            winner="b",
            method="KO/TKO",
            weight_class="Welterweight",
            bout_order=2,
        ),
    ]
    only_lw, _ = compute_ratings(fights[:1])
    both, _ = compute_ratings(fights)
    lw_rating_alone = next(r.rating_after for r in only_lw if r.fighter_id == "a")
    lw_rating_after_both = next(
        h.rating_after
        for h in both
        if h.fighter_id == "a" and h.weight_class == "Lightweight"
    )
    # a's Lightweight result is identical whether or not a later Welterweight fight
    # happened at all — the Welterweight loss never touches the Lightweight pool.
    assert lw_rating_alone == lw_rating_after_both


def test_first_fight_in_a_new_division_seeds_from_a_damped_prior_pool() -> None:
    warmup = [
        _fight("w1", "a", "x1", winner="a", method="KO/TKO", bout_order=1),
        _fight("w2", "a", "x2", winner="a", method="KO/TKO", bout_order=2),
    ]
    _, warm_ratings = compute_ratings(warmup)
    lw_rating = next(r.rating for r in warm_ratings if r.fighter_id == "a")
    assert lw_rating > INITIAL_RATING  # sanity: warmup actually built up a rating

    history, _ = compute_ratings(
        warmup
        + [
            _fight(
                "f3",
                "a",
                "z",
                winner="a",
                method="KO/TKO",
                weight_class="Welterweight",
                bout_order=3,
            )
        ]
    )
    entering_rating = next(
        h.rating_before for h in history if h.fight_id == "f3" and h.fighter_id == "a"
    )
    expected = INITIAL_RATING + DIVISION_MOVE_DAMPING * (lw_rating - INITIAL_RATING)
    assert entering_rating == pytest.approx(expected)


def test_a_fighters_very_first_fight_ever_seeds_at_initial_rating_not_damped() -> None:
    # No prior pool to damp from, regardless of which division it's in.
    fights = [
        _fight(
            "f1", "a", "b", winner="a", method="KO/TKO", weight_class="Featherweight"
        )
    ]
    history, _ = compute_ratings(fights)
    a_row = next(h for h in history if h.fighter_id == "a")
    assert a_row.rating_before == INITIAL_RATING


# ── recency decay (Story 7.5, Decision 3) ────────────────────────────────────────

_DAYS_PER_MONTH = 30.4375  # same average-month approximation the engine itself uses


def _months_later(start: datetime, months: float) -> datetime:
    return start + timedelta(days=months * _DAYS_PER_MONTH)


def test_rating_is_unchanged_within_the_grace_period() -> None:
    fights = [_fight("f1", "a", "b", winner="a", method="KO/TKO", event_date=_dt(1))]
    as_of = _months_later(_dt(1), DECAY_GRACE_MONTHS - 1)  # one month inside grace
    _, ratings = _real_compute_ratings(fights, as_of=as_of)
    _, raw = compute_ratings(fights)
    a_decayed = next(r.rating for r in ratings if r.fighter_id == "a")
    a_raw = next(r.rating for r in raw if r.fighter_id == "a")
    assert a_decayed == pytest.approx(a_raw)


def test_rating_decays_toward_1500_after_the_grace_period() -> None:
    fights = [_fight("f1", "a", "b", winner="a", method="KO/TKO", event_date=_dt(1))]
    _, raw = compute_ratings(fights)
    a_raw = next(r.rating for r in raw if r.fighter_id == "a")

    months_over_grace = 6.0  # well past grace, short of the floor
    as_of = _months_later(_dt(1), DECAY_GRACE_MONTHS + months_over_grace)
    _, decayed = _real_compute_ratings(fights, as_of=as_of)
    a_decayed = next(r.rating for r in decayed if r.fighter_id == "a")

    expected_fraction = 1.0 - DECAY_MONTHLY_RATE * months_over_grace
    expected = INITIAL_RATING + expected_fraction * (a_raw - INITIAL_RATING)
    assert a_raw > INITIAL_RATING  # sanity
    assert INITIAL_RATING < a_decayed < a_raw
    assert a_decayed == pytest.approx(expected, rel=1e-6)


def test_decay_floors_rather_than_collapsing_fully_to_initial_rating() -> None:
    fights = [_fight("f1", "a", "b", winner="a", method="KO/TKO", event_date=_dt(1))]
    _, raw = compute_ratings(fights)
    a_raw = next(r.rating for r in raw if r.fighter_id == "a")

    far_future = datetime(2100, 1, 1, tzinfo=UTC)  # decades of inactivity
    _, decayed = _real_compute_ratings(fights, as_of=far_future)
    a_decayed = next(r.rating for r in decayed if r.fighter_id == "a")

    expected_floor = INITIAL_RATING + DECAY_FLOOR_FRACTION * (a_raw - INITIAL_RATING)
    assert a_decayed == pytest.approx(expected_floor)


def test_a_comeback_fight_after_a_long_layoff_enters_at_the_decayed_rating() -> None:
    warmup = [_fight("w1", "a", "x", winner="a", method="KO/TKO", event_date=_dt(1))]
    _, warm_ratings = compute_ratings(warmup)
    a_raw = next(r.rating for r in warm_ratings if r.fighter_id == "a")

    comeback_date = datetime(2030, 1, 1, tzinfo=UTC)  # years later, same pool
    comeback = warmup + [
        _fight(
            "f2",
            "a",
            "y",
            winner="a",
            method="KO/TKO",
            event_date=comeback_date,
            bout_order=2,
        )
    ]
    history, _ = _real_compute_ratings(comeback, as_of=comeback_date)
    entering_rating = next(
        h.rating_before for h in history if h.fight_id == "f2" and h.fighter_id == "a"
    )
    assert INITIAL_RATING < entering_rating < a_raw
