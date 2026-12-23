"""Point-in-time feature engineering for UFC fighter matchup prediction.

Call ``build_features(fighter_id, as_of_date, history=history)`` to get a
``dict[str, float]`` matching ``FEATURE_SCHEMA``.  The function is pure —
no DB calls; the caller (``build_dataset.py``) pre-loads the data.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date

MIN_PRIOR_BOUTS: int = 3

FEATURE_SCHEMA: list[str] = [
    # Record-based (career)
    "wins",
    "losses",
    "draws",
    "no_contests",
    "win_pct",
    "career_finish_rate",
    # Record-based (recent)
    "last5_wins",
    "last5_losses",
    "last5_finish_rate",
    "win_streak",
    "days_since_last_fight",
    "last_fight_result",
    # Striking (career)
    "career_slpm",
    "career_sapm",
    "career_striking_accuracy",
    "career_striking_defense",
    # Striking (last 5 fights)
    "last5_slpm",
    "last5_sapm",
    "last5_striking_accuracy",
    "last5_striking_defense",
    # Striking (last 10 minutes of fighting)
    "last10min_slpm",
    "last10min_sapm",
    "last10min_striking_accuracy",
    "last10min_striking_defense",
    # Grappling (career)
    "career_td_per_15",
    "career_td_accuracy",
    "career_td_defense",
    "career_sub_per_15",
    # Physical — available from DB
    "stance_orthodox",
    "stance_southpaw",
    "stance_switch",
    # Physical — NOT in current DB schema → always NaN → dropped by missingness filter
    "height_cm",
    "reach_cm",
    "age_days",
    # Quality of opposition
    "last3_opp_win_pct",
    # Elo rating (Story 7.4) — describes the fight being predicted, not prior fights;
    # passed into build_features() directly rather than aggregated from FighterHistory.
    "elo_rating_before",
]


class InsufficientHistoryError(Exception):
    """Raised when a fighter has fewer than MIN_PRIOR_BOUTS fights before as_of_date."""


@dataclass
class RoundRecord:
    round_number: int
    sig_strikes_landed: int | None
    sig_strikes_attempted: int | None
    takedowns_landed: int | None
    takedowns_attempted: int | None
    control_time_seconds: int | None


@dataclass
class FightRecord:
    fight_id: str
    event_date: date
    opponent_id: str
    won: bool
    draw: bool
    no_contest: bool
    method: str | None
    weight_class: str
    rounds_data: list[RoundRecord] = field(default_factory=list)
    opponent_rounds_data: list[RoundRecord] = field(default_factory=list)
    # Pre-computed in build_dataset.py; None means opponent history unavailable
    opponent_prior_win_pct: float | None = None


@dataclass
class FighterHistory:
    fighter_id: str
    stance: str | None
    # ALL fights, sorted ASC; build_features applies the as_of_date filter internally
    fights: list[FightRecord] = field(default_factory=list)


# ── Internal helpers ───────────────────────────────────────────────────────────


def _is_finish(method: str | None) -> bool:
    """True for KO/TKO, Submission, or DQ — anything that is not a Decision."""
    if method is None:
        return False
    return not method.startswith("Decision")


def _fight_minutes(fight: FightRecord) -> float:
    """Scheduled fight time in minutes (round count × 5 min per round)."""
    return float(len(fight.rounds_data)) * 5.0


def _safe_div(num: float, den: float) -> float:
    return 0.0 if den == 0.0 else num / den


def _sum_own_landed(fights: list[FightRecord]) -> float:
    return float(sum(r.sig_strikes_landed or 0 for f in fights for r in f.rounds_data))


def _sum_own_attempted(fights: list[FightRecord]) -> float:
    return float(
        sum(r.sig_strikes_attempted or 0 for f in fights for r in f.rounds_data)
    )


def _sum_opp_landed(fights: list[FightRecord]) -> float:
    return float(
        sum(r.sig_strikes_landed or 0 for f in fights for r in f.opponent_rounds_data)
    )


def _sum_opp_attempted(fights: list[FightRecord]) -> float:
    return float(
        sum(
            r.sig_strikes_attempted or 0 for f in fights for r in f.opponent_rounds_data
        )
    )


def _striking_stats(
    fights: list[FightRecord],
) -> tuple[float, float, float, float]:
    """Return (slpm, sapm, striking_accuracy, striking_defense) over fights."""
    total_min = sum(_fight_minutes(f) for f in fights)
    if total_min == 0.0:
        return math.nan, math.nan, math.nan, math.nan
    own_landed = _sum_own_landed(fights)
    own_attempted = _sum_own_attempted(fights)
    opp_landed = _sum_opp_landed(fights)
    opp_attempted = _sum_opp_attempted(fights)

    slpm = _safe_div(own_landed, total_min)
    sapm = _safe_div(opp_landed, total_min)
    accuracy = _safe_div(own_landed, own_attempted)
    defense = 1.0 - _safe_div(opp_landed, opp_attempted)
    return slpm, sapm, accuracy, defense


def _grappling_stats(
    fights: list[FightRecord],
) -> tuple[float, float, float, float]:
    """Return (td_per_15, td_accuracy, td_defense, sub_per_15) over fights."""
    total_min = sum(_fight_minutes(f) for f in fights)
    if total_min == 0.0:
        return math.nan, math.nan, math.nan, math.nan
    own_td_l = float(
        sum(r.takedowns_landed or 0 for f in fights for r in f.rounds_data)
    )
    own_td_a = float(
        sum(r.takedowns_attempted or 0 for f in fights for r in f.rounds_data)
    )
    opp_td_l = float(
        sum(r.takedowns_landed or 0 for f in fights for r in f.opponent_rounds_data)
    )
    opp_td_a = float(
        sum(r.takedowns_attempted or 0 for f in fights for r in f.opponent_rounds_data)
    )

    td_per_15 = _safe_div(own_td_l, total_min) * 15.0
    td_accuracy = _safe_div(own_td_l, own_td_a)
    td_defense = 1.0 - _safe_div(opp_td_l, opp_td_a)
    sub_per_15 = math.nan  # rounds table has no submission_attempts column
    return td_per_15, td_accuracy, td_defense, sub_per_15


def _last_n(fights: list[FightRecord], n: int) -> list[FightRecord]:
    return fights[-n:] if len(fights) >= n else list(fights)


def _last_10min_window(fights: list[FightRecord]) -> list[FightRecord]:
    """Most-recent fights covering ≥ 10 scheduled minutes of fighting time."""
    result: list[FightRecord] = []
    total = 0.0
    for fight in reversed(fights):
        result.append(fight)
        total += _fight_minutes(fight)
        if total >= 10.0:
            break
    return result


# ── Public API ─────────────────────────────────────────────────────────────────


def build_features(
    fighter_id: str,
    as_of_date: date,
    *,
    history: FighterHistory,
    elo_rating_before: float | None = None,
) -> dict[str, float]:
    """Compute point-in-time features for a fighter as of ``as_of_date``.

    Only fights with ``event_date < as_of_date`` are used — the leakage-prevention
    invariant.  Raises ``InsufficientHistoryError`` when fewer than ``MIN_PRIOR_BOUTS``
    qualifying fights exist.

    Args:
        fighter_id: UUID string (used only for the error message).
        as_of_date: Exclusive upper bound — fights on this date are excluded.
        history: Pre-loaded data assembled by ``build_dataset.py``.
        elo_rating_before: The fighter's Elo rating entering the fight being
            predicted (Story 7.1's ``fighter_rating_history.rating_before`` for a
            historical fight, or the fighter's current ``fighter_ratings.rating``
            for an upcoming one). Unlike every other feature this describes the
            fight being predicted, not an aggregate over ``history.fights``, so
            the caller computes and passes it in rather than it being derived
            here. ``None`` (no rating available yet) becomes ``NaN``, same as
            every other missing feature.

    Returns:
        Ordered ``dict`` whose keys exactly match ``FEATURE_SCHEMA``.

    Raises:
        InsufficientHistoryError: if prior fight count < ``MIN_PRIOR_BOUTS``.
    """
    prior = sorted(
        (f for f in history.fights if f.event_date < as_of_date),
        key=lambda f: f.event_date,
    )

    if len(prior) < MIN_PRIOR_BOUTS:
        raise InsufficientHistoryError(
            f"Fighter {fighter_id} has {len(prior)} prior fight(s) before "
            f"{as_of_date}; minimum is {MIN_PRIOR_BOUTS}."
        )

    # ── Record-based (career) ──────────────────────────────────────────────
    total = float(len(prior))
    wins = float(sum(1 for f in prior if f.won))
    losses = float(
        sum(1 for f in prior if not f.won and not f.draw and not f.no_contest)
    )
    draws = float(sum(1 for f in prior if f.draw))
    no_contests = float(sum(1 for f in prior if f.no_contest))
    win_pct = _safe_div(wins, total)
    career_finish_rate = _safe_div(
        float(sum(1 for f in prior if f.won and _is_finish(f.method))),
        wins,
    )

    # ── Record-based (recent) ─────────────────────────────────────────────
    last5 = _last_n(prior, 5)
    last5_wins = float(sum(1 for f in last5 if f.won))
    last5_losses = float(
        sum(1 for f in last5 if not f.won and not f.draw and not f.no_contest)
    )
    last5_finish_rate = _safe_div(
        float(sum(1 for f in last5 if f.won and _is_finish(f.method))),
        last5_wins,
    )

    win_streak = 0.0
    for fight in reversed(prior):
        if fight.won:
            win_streak += 1.0
        else:
            break

    last_fight = prior[-1]
    days_since_last_fight = float((as_of_date - last_fight.event_date).days)
    if last_fight.won:
        last_fight_result = 1.0
    elif last_fight.draw:
        last_fight_result = 0.5
    else:
        last_fight_result = 0.0

    # ── Striking ─────────────────────────────────────────────────────────
    c_slpm, c_sapm, c_acc, c_def = _striking_stats(prior)
    l5_slpm, l5_sapm, l5_acc, l5_def = _striking_stats(last5)
    last10min = _last_10min_window(prior)
    l10_slpm, l10_sapm, l10_acc, l10_def = _striking_stats(last10min)

    # ── Grappling ─────────────────────────────────────────────────────────
    c_td15, c_td_acc, c_td_def, c_sub15 = _grappling_stats(prior)

    # ── Physical — stance one-hot ─────────────────────────────────────────
    stance = (history.stance or "").lower()
    stance_orthodox = 1.0 if stance == "orthodox" else 0.0
    stance_southpaw = 1.0 if stance == "southpaw" else 0.0
    stance_switch = 1.0 if stance == "switch" else 0.0

    # ── Quality of opposition ─────────────────────────────────────────────
    last3 = _last_n(prior, 3)
    opp_pcts = [
        f.opponent_prior_win_pct for f in last3 if f.opponent_prior_win_pct is not None
    ]
    last3_opp_win_pct = (sum(opp_pcts) / len(opp_pcts)) if opp_pcts else math.nan

    return {
        "wins": wins,
        "losses": losses,
        "draws": draws,
        "no_contests": no_contests,
        "win_pct": win_pct,
        "career_finish_rate": career_finish_rate,
        "last5_wins": last5_wins,
        "last5_losses": last5_losses,
        "last5_finish_rate": last5_finish_rate,
        "win_streak": win_streak,
        "days_since_last_fight": days_since_last_fight,
        "last_fight_result": last_fight_result,
        "career_slpm": c_slpm,
        "career_sapm": c_sapm,
        "career_striking_accuracy": c_acc,
        "career_striking_defense": c_def,
        "last5_slpm": l5_slpm,
        "last5_sapm": l5_sapm,
        "last5_striking_accuracy": l5_acc,
        "last5_striking_defense": l5_def,
        "last10min_slpm": l10_slpm,
        "last10min_sapm": l10_sapm,
        "last10min_striking_accuracy": l10_acc,
        "last10min_striking_defense": l10_def,
        "career_td_per_15": c_td15,
        "career_td_accuracy": c_td_acc,
        "career_td_defense": c_td_def,
        "career_sub_per_15": c_sub15,
        "stance_orthodox": stance_orthodox,
        "stance_southpaw": stance_southpaw,
        "stance_switch": stance_switch,
        "height_cm": math.nan,
        "reach_cm": math.nan,
        "age_days": math.nan,
        "last3_opp_win_pct": last3_opp_win_pct,
        "elo_rating_before": (
            elo_rating_before if elo_rating_before is not None else math.nan
        ),
    }
