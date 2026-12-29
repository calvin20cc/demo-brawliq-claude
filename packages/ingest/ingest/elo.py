"""Pure Elo rating engine (Story 7.1, AC1/AC2).

No DB, no I/O: takes every completed fight for a league and returns the full
history of rating changes plus each fighter's final rating. Callers (`ratings.py`)
own persistence; this module owns only the math, so it is trivially unit-testable
and can move to another service later (see the 7.1 story's Open Question 1)
without carrying any DB dependency with it.

Classification is grounded in a live query of the real `fights.method` strings
(see the 7.1 story's "Verified since this draft was written" Dev Notes) rather
than guessed values — there is no distinct "Draw" string; a draw is a completed
fight with no `winner_id` whose method is still a `Decision - %` label.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

# Every fighter starts here before their first rated fight.
INITIAL_RATING = 1500.0

# Standard Elo K-factor. Larger K means a single fight moves a rating more;
# 32 is the conventional "volatile" setting (vs. 16-24 used for established,
# high-sample populations like top chess) — appropriate here since most
# fighters have few rated fights.
DEFAULT_K = 32.0

# Finishes (KO/TKO, submission) end a fight more decisively than a judges'
# scorecard does, so they move ratings a bit more than a plain decision.
# 1.2 is a deliberately modest bump (not a doubling): the win/loss signal is
# the dominant term either way, and 7.1 ships no tuning/backtesting harness to
# justify a larger multiplier than "finishes count somewhat more."
FINISH_MULTIPLIER = 1.2


@dataclass(frozen=True)
class FightInput:
    """One completed fight, as the engine needs to see it.

    `event_date`/`created_at` drive AC1's ordering rule; `method` drives the
    finish/decision/draw/no-result classification below. `weight_class` is carried
    through (Story 7.5, Task 2) for the ratings tables' new column — not yet used by
    `compute_ratings()`'s math, which still computes one global rating per fighter
    until Task 3 adds per-division segmentation.
    """

    fight_id: str
    fighter_a_id: str
    fighter_b_id: str
    winner_id: str | None
    method: str | None
    weight_class: str
    event_date: datetime | None
    bout_order: int | None
    created_at: datetime


@dataclass(frozen=True)
class RatingHistoryRow:
    """One row of `fighter_rating_history` (AC3): one fighter's delta on one fight.

    `weight_class` is the fight's own division — a pure denormalization, not a
    computed value, since one fight belongs to exactly one weight class.
    """

    fight_id: str
    fighter_id: str
    rating_before: float
    rating_after: float
    k_factor: float
    rated_at: datetime | None
    weight_class: str


@dataclass(frozen=True)
class FighterRatingResult:
    """One fighter's final state after a full recompute: one `fighter_ratings` row.

    `weight_class` is the division of the fighter's most recently rated fight (Story
    7.5, Task 2) — an interim value until Task 3's segmentation makes this genuinely
    per-division (at which point a fighter active in two divisions gets two separate
    `FighterRatingResult`s, not one with a single "current" division).
    """

    fighter_id: str
    rating: float
    rated_fights: int
    last_fought_at: datetime | None
    weight_class: str


def expected_score(rating_a: float, rating_b: float) -> float:
    """Standard Elo expected score for A facing B (symmetric: E(a,b) + E(b,a) == 1)."""
    return 1.0 / (1.0 + float(10.0 ** ((rating_b - rating_a) / 400.0)))


def _is_finish(method: str | None) -> bool:
    """KO/TKO (incl. "TKO - Doctor's Stoppage") and Submission are finishes.

    Matched by substring/equality against the real distinct strings seen in
    live data, not a guess: "KO/TKO", "TKO - Doctor's Stoppage" (both contain
    "KO"), and "Submission".
    """
    if method is None:
        return False
    return "KO" in method or method == "Submission"


def _is_draw(method: str | None) -> bool:
    """A draw is a decision-method fight with no winner (no distinct "Draw" string)."""
    return method is not None and method.startswith("Decision - ")


def method_multiplier(method: str | None) -> float:
    """`M` for a decisive (non-draw) fight.

    A `DQ` win is decisive but is neither a finish nor a judged decision (Open
    Question 2 in the 7.1 story); it falls through to the `1.0` "not a finish"
    bucket here deliberately — a disqualification credits a winner without
    being a competitive finish, so it shouldn't move ratings as sharply as a
    real KO/submission would.
    """
    return FINISH_MULTIPLIER if _is_finish(method) else 1.0


def _sort_key(fight: FightInput) -> tuple[datetime, int, datetime]:
    """AC1 ordering: `event_date`, then `bout_order`, then `created_at` — nulls last.

    No completed fight has a null `event_date` or `bout_order` in live data
    today (verified), but both columns are nullable in the schema, so this
    sorts defensively rather than assuming that holds forever.
    """
    event_date = fight.event_date or datetime.max.replace(tzinfo=UTC)
    bout_order = fight.bout_order if fight.bout_order is not None else 2**31 - 1
    return (event_date, bout_order, fight.created_at)


def compute_ratings(
    fights: list[FightInput],
) -> tuple[list[RatingHistoryRow], list[FighterRatingResult]]:
    """Full recompute (AC2): replay every fight in order from `INITIAL_RATING`.

    Deterministic and idempotent by construction — there is no persisted
    intermediate state to drift, so running this twice on unchanged input
    produces byte-identical output.
    """
    ratings: dict[str, float] = {}
    rated_fights: dict[str, int] = {}
    last_fought_at: dict[str, datetime] = {}
    # Interim "current division" (Task 2) — the weight_class of the most recently
    # replayed fight, same heuristic `rankings.ts` already uses for display. Tracked
    # unconditionally (every fight updates it), unlike last_fought_at which only
    # updates when event_date is known — a fight's division is always known.
    last_division: dict[str, str] = {}
    history: list[RatingHistoryRow] = []

    for fight in sorted(fights, key=_sort_key):
        is_draw = fight.winner_id is None and _is_draw(fight.method)
        if fight.winner_id is None and not is_draw:
            # No-contest, overturned, or any other void result: every such row in
            # live data already has winner_id IS NULL, so this one branch covers
            # all of them without any method-specific "is this a no-contest" check.
            continue

        rating_a = ratings.get(fight.fighter_a_id, INITIAL_RATING)
        rating_b = ratings.get(fight.fighter_b_id, INITIAL_RATING)
        expected_a = expected_score(rating_a, rating_b)
        expected_b = 1.0 - expected_a

        if is_draw:
            score_a = score_b = 0.5
            multiplier = 1.0
        else:
            score_a = 1.0 if fight.winner_id == fight.fighter_a_id else 0.0
            score_b = 1.0 - score_a
            multiplier = method_multiplier(fight.method)

        new_rating_a = rating_a + DEFAULT_K * multiplier * (score_a - expected_a)
        new_rating_b = rating_b + DEFAULT_K * multiplier * (score_b - expected_b)

        history.append(
            RatingHistoryRow(
                fight_id=fight.fight_id,
                fighter_id=fight.fighter_a_id,
                rating_before=rating_a,
                rating_after=new_rating_a,
                k_factor=DEFAULT_K,
                rated_at=fight.event_date,
                weight_class=fight.weight_class,
            )
        )
        history.append(
            RatingHistoryRow(
                fight_id=fight.fight_id,
                fighter_id=fight.fighter_b_id,
                rating_before=rating_b,
                rating_after=new_rating_b,
                k_factor=DEFAULT_K,
                rated_at=fight.event_date,
                weight_class=fight.weight_class,
            )
        )

        ratings[fight.fighter_a_id] = new_rating_a
        ratings[fight.fighter_b_id] = new_rating_b
        rated_fights[fight.fighter_a_id] = rated_fights.get(fight.fighter_a_id, 0) + 1
        rated_fights[fight.fighter_b_id] = rated_fights.get(fight.fighter_b_id, 0) + 1
        last_division[fight.fighter_a_id] = fight.weight_class
        last_division[fight.fighter_b_id] = fight.weight_class
        if fight.event_date is not None:
            last_fought_at[fight.fighter_a_id] = fight.event_date
            last_fought_at[fight.fighter_b_id] = fight.event_date

    final_ratings = [
        FighterRatingResult(
            fighter_id=fighter_id,
            rating=rating,
            rated_fights=rated_fights[fighter_id],
            last_fought_at=last_fought_at.get(fighter_id),
            weight_class=last_division[fighter_id],
        )
        for fighter_id, rating in ratings.items()
    ]
    return history, final_ratings
