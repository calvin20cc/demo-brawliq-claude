"""Pure Elo rating engine (Story 7.1 AC1/AC2; per-division + decay, Story 7.5).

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

# Every fighter starts here before their first rated fight, and is what a pool's
# rating decays toward during a long layoff.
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

# Story 7.5, Decision 2: when a fighter's first fight in a (fighter, weight_class)
# pool isn't their first fight ever, the pool is seeded from this fraction of their
# most recently active OTHER pool's rating (damped toward INITIAL_RATING), rather
# than a fresh 1500 start (0.0) or full carry-over (1.0). Chosen via Task 1's
# backtest against real division-change fighters (Volkanovski, Makhachev, GSP) — see
# the 7.5 story's "Task 1 — Backtest Results."
DIVISION_MOVE_DAMPING = 0.5

# Story 7.5, Decision 3: a (fighter, weight_class) pool's rating is undisturbed for
# this many months of inactivity in that pool, then drifts back toward INITIAL_RATING
# at an ACCELERATING pace the longer the layoff runs (DECAY_ACCEL_RATE times the
# square of months past grace — not a flat rate; see below), floored so it never
# retains less than DECAY_FLOOR_FRACTION of its distance from INITIAL_RATING (a
# long-idle former champion doesn't collapse to a replacement-level 1500). Originally
# a flat 2%/month after a 12-month grace (Task 1's backtest, against Georges
# St-Pierre/Khabib Nurmagomedov/Josh Barnett); re-tuned in Task 5 after comparing
# real cases against the UFC's own "Meta UFC Rankings" system (launched June 2026) —
# press coverage of that system describes an inactivity penalty that "accelerates"
# rather than stays flat, and an ~18-month grace period, though UFC has not published
# its exact formula (see the 7.5 story's "Task 5 — Real-World Verification").
DECAY_GRACE_MONTHS = 18.0

# Quadratic coefficient: fraction lost = DECAY_ACCEL_RATE * (months past grace) ** 2.
# Chosen so the floor is reached roughly 2 years past grace (a ~3.5-year total
# layoff) — long enough that a fighter back from a bad injury isn't crushed early,
# short enough that multi-year-retired fighters (GSP, Khabib — 10+ years inactive)
# are floored many times over, same real cases Task 1 validated against.
DECAY_ACCEL_RATE = 0.0035
DECAY_FLOOR_FRACTION = 0.5


@dataclass(frozen=True)
class FightInput:
    """One completed fight, as the engine needs to see it.

    `event_date`/`created_at` drive AC1's ordering rule; `method` drives the
    finish/decision/draw/no-result classification below. `weight_class` (Story 7.5)
    names the one `(fighter, weight_class)` pool this fight updates for each fighter
    — a fight never touches either fighter's other pools.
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
    """One row of `fighter_rating_history` (AC3): one fighter's delta on one fight,
    within that fight's `(fighter, weight_class)` pool (Story 7.5). `rating_before`
    is that pool's *effective* rating entering the fight — already seeded (a new
    pool) or decayed (a stale one) as needed, per Decisions 2/3 — not a raw stored
    value with the adjustment applied separately.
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
    """One `(fighter, weight_class)` pool's final state after a full recompute: one
    `fighter_ratings` row (Story 7.5). A fighter active across multiple divisions
    gets one `FighterRatingResult` per pool they've ever fought in, each
    independently rated — e.g. Islam Makhachev gets both a Lightweight and a
    Welterweight row. `rating` already has Decision 3's decay applied as of the
    recompute's `as_of` time, so it's the number a ranking/profile page should
    display as-is, with no further adjustment needed by the reader.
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


def _months_between(earlier: datetime, later: datetime) -> float:
    """Average-month approximation (365.25/12 days) — fine for a grace-period/decay
    curve; no calendar precision is needed here."""
    return (later - earlier).total_seconds() / (3600 * 24 * 30.4375)


def _retained_fraction(months_inactive: float) -> float:
    """Decision 3's shape: 1.0 (untouched) through the grace period, then
    accelerating decay of the fraction retained (quadratic in months past grace),
    floored at `DECAY_FLOOR_FRACTION`."""
    if months_inactive <= DECAY_GRACE_MONTHS:
        return 1.0
    months_over_grace = months_inactive - DECAY_GRACE_MONTHS
    lost = DECAY_ACCEL_RATE * months_over_grace**2
    return max(DECAY_FLOOR_FRACTION, 1.0 - lost)


def _decay(rating: float, last_fought_at: datetime | None, at: datetime) -> float:
    """`rating` drifted toward `INITIAL_RATING` per Decision 3, as of `at`.

    `last_fought_at` is None only for a pool that has never been fought in yet
    (nothing to decay — callers only reach that case via a fresh `INITIAL_RATING`,
    which this returns unchanged either way).
    """
    if last_fought_at is None:
        return rating
    fraction = _retained_fraction(_months_between(last_fought_at, at))
    return INITIAL_RATING + fraction * (rating - INITIAL_RATING)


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
    fights: list[FightInput], *, as_of: datetime | None = None
) -> tuple[list[RatingHistoryRow], list[FighterRatingResult]]:
    """Full recompute (AC2): replay every fight in order from `INITIAL_RATING`,
    segmented per `(fighter, weight_class)` pool (Story 7.5, Decision 1).

    A fight updates exactly one pool per fighter — the one its own `weight_class`
    names — never a fighter's other pools (this falls out of the design with no
    special case: every fight has exactly one division). A pool's rating entering a
    fight is:

    - `INITIAL_RATING`, if the fighter has never fought in any pool before;
    - a damped fraction (`DIVISION_MOVE_DAMPING`) of their most recently active
      OTHER pool's (decayed) rating, if this is their first fight in THIS pool but
      not their first ever (Decision 2);
    - otherwise, that pool's own rating, decayed for any inactivity since it was
      last touched (Decision 3) — so a long-dormant pool a fighter returns to after
      a layoff is read as rusty, not frozen at its pre-layoff number.

    `as_of` is "now" for the final decay pass (a pool's displayed rating reflects
    inactivity up to the moment this recompute runs, even if the fighter never
    fights in it again) — injectable for deterministic tests; defaults to the
    actual current time in production.

    Deterministic and idempotent by construction given a fixed `as_of` — there is
    no persisted intermediate state to drift, so running this twice on unchanged
    input (and `as_of`) produces byte-identical output.
    """
    if as_of is None:
        as_of = datetime.now(UTC)

    ratings: dict[tuple[str, str], float] = {}
    rated_fights: dict[tuple[str, str], int] = {}
    last_fought_at: dict[tuple[str, str], datetime] = {}
    # Each fighter's most recently fought pool overall, regardless of division —
    # used to seed a brand-new pool via Decision 2's damped carry-over.
    last_pool: dict[str, tuple[str, str]] = {}
    history: list[RatingHistoryRow] = []

    def effective_rating(pool: tuple[str, str], at: datetime) -> float:
        return _decay(ratings.get(pool, INITIAL_RATING), last_fought_at.get(pool), at)

    def entering_rating(fighter_id: str, weight_class: str, at: datetime) -> float:
        pool = (fighter_id, weight_class)
        if pool in ratings:
            return effective_rating(pool, at)
        prior_pool = last_pool.get(fighter_id)
        if prior_pool is None:
            return INITIAL_RATING
        prior_rating = effective_rating(prior_pool, at)
        return INITIAL_RATING + DIVISION_MOVE_DAMPING * (prior_rating - INITIAL_RATING)

    for fight in sorted(fights, key=_sort_key):
        is_draw = fight.winner_id is None and _is_draw(fight.method)
        if fight.winner_id is None and not is_draw:
            # No-contest, overturned, or any other void result: every such row in
            # live data already has winner_id IS NULL, so this one branch covers
            # all of them without any method-specific "is this a no-contest" check.
            continue

        weight_class = fight.weight_class
        pool_a = (fight.fighter_a_id, weight_class)
        pool_b = (fight.fighter_b_id, weight_class)
        # Decay/seeding is relative to when the fight happened, not "now" — a fight
        # with an unknown date (defensive only; none exist in live data today) falls
        # back to `as_of` rather than under- or over-decaying arbitrarily.
        fight_at = fight.event_date or as_of

        rating_a = entering_rating(fight.fighter_a_id, weight_class, fight_at)
        rating_b = entering_rating(fight.fighter_b_id, weight_class, fight_at)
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
                weight_class=weight_class,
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
                weight_class=weight_class,
            )
        )

        ratings[pool_a] = new_rating_a
        ratings[pool_b] = new_rating_b
        rated_fights[pool_a] = rated_fights.get(pool_a, 0) + 1
        rated_fights[pool_b] = rated_fights.get(pool_b, 0) + 1
        last_pool[fight.fighter_a_id] = pool_a
        last_pool[fight.fighter_b_id] = pool_b
        if fight.event_date is not None:
            last_fought_at[pool_a] = fight.event_date
            last_fought_at[pool_b] = fight.event_date

    final_ratings = []
    for pool, rating in ratings.items():
        fighter_id, weight_class = pool
        pool_last_fought_at = last_fought_at.get(pool)
        final_ratings.append(
            FighterRatingResult(
                fighter_id=fighter_id,
                rating=_decay(rating, pool_last_fought_at, as_of),
                rated_fights=rated_fights[pool],
                last_fought_at=pool_last_fought_at,
                weight_class=weight_class,
            )
        )
    return history, final_ratings
