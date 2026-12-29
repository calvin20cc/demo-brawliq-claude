"""Inference module — predict(fight_id) -> PredictionResult.

Loaded into the FastAPI service at startup (api.py lifespan); the model and
metadata are injected from ``app.state`` by the endpoint layer.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import UTC, date, datetime
from typing import TYPE_CHECKING, Any, cast
from uuid import UUID

import numpy as np
import numpy.typing as npt
import structlog
import xgboost as xgb
from pydantic import BaseModel, Field

from ml_service.config import get_settings
from ml_service.training.features import (
    FEATURE_SCHEMA,
    FighterHistory,
    FightRecord,
    RoundRecord,
    build_features,
)

if TYPE_CHECKING:
    from supabase import Client

log = structlog.get_logger(__name__)

Row = dict[str, Any]

# ── Response models ───────────────────────────────────────────────────────────


class FeatureContribution(BaseModel):
    feature_name: str
    signed_contribution: float


class ConfidenceBand(BaseModel):
    low: float
    high: float


class PredictionResult(BaseModel):
    raw_probability: float = Field(ge=0.0, le=1.0)
    calibrated_probability: float = Field(ge=0.0, le=1.0)
    confidence_band: ConfidenceBand
    top_contributions: list[FeatureContribution]
    confident: bool
    model_version: str
    generated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


# ── Model helpers ─────────────────────────────────────────────────────────────


def _get_base_model(model: Any) -> Any:
    """Return the underlying base estimator, unwrapping CalibratedPredictor if needed."""  # noqa: E501
    if hasattr(model, "base_model"):
        return model.base_model
    return model


def _compute_shap_contributions(
    base_model: Any,
    X: npt.NDArray[np.float64],
    feature_names: list[str],
) -> list[FeatureContribution]:
    """Compute top-3 feature contributions using XGBoost native Tree SHAP."""
    try:
        booster = base_model.get_booster()
        dmat = xgb.DMatrix(X, feature_names=feature_names)
        # pred_contribs=True → shape (n, n_features+1); last col is bias term
        raw: npt.NDArray[np.float64] = np.asarray(
            booster.predict(dmat, pred_contribs=True), dtype=np.float64
        )
        row = raw[0, :-1]  # first sample, exclude bias
        top3_idx = np.argsort(np.abs(row))[-3:][::-1]
        return [
            FeatureContribution(
                feature_name=feature_names[int(i)],
                signed_contribution=float(row[int(i)]),
            )
            for i in top3_idx
        ]
    except Exception:
        log.warning("shap_contributions_unavailable")
        return []


# ── Calibration lookup ────────────────────────────────────────────────────────


def compute_bin_min(probability: float) -> float:
    """Return the lower bound of the fixed 10pp bin containing probability.

    Round the intermediate product to avoid IEEE 754 floor artifacts
    (e.g. 0.3 * 10 = 2.9999...16 in floating point, which floors to 2).
    """
    return round(math.floor(round(probability * 10, 8)) / 10, 1)


def _lookup_calibration(
    model_version: str,
    weight_class: str,
    gender: str,
    raw_probability: float,
    db: Client,
) -> float | None:
    """Return realized_rate for the calibration bin containing raw_probability, or None."""  # noqa: E501
    bin_min = compute_bin_min(min(raw_probability, 0.9))
    result = (
        db.table("model_calibration")
        .select("realized_rate")
        .eq("model_version", model_version)
        .eq("weight_class", weight_class)
        .eq("gender", gender)
        .eq("bin_min", bin_min)
        .limit(1)
        .execute()
    )
    data: list[Row] = cast(list[Row], result.data or [])
    if data:
        return float(data[0]["realized_rate"])
    return None


# ── DB helpers ────────────────────────────────────────────────────────────────


def _build_round(row: Row) -> RoundRecord:
    return RoundRecord(
        round_number=int(row["round_number"]),
        sig_strikes_landed=row.get("sig_strikes_landed"),
        sig_strikes_attempted=row.get("sig_strikes_attempted"),
        takedowns_landed=row.get("takedowns_landed"),
        takedowns_attempted=row.get("takedowns_attempted"),
        control_time_seconds=row.get("control_time_seconds"),
    )


def _fetch_fight_row(fight_id: UUID, db: Client) -> Row:
    """Fetch a single fight row with its event_date via the events join."""
    result = (
        db.table("fights")
        .select(
            "id, fighter_a_id, fighter_b_id, weight_class, events!inner(event_date)"
        )
        .eq("id", str(fight_id))
        .maybe_single()
        .execute()
    )
    data: Row | None = cast(Row | None, result.data)  # type: ignore[union-attr]
    if not data:
        raise ValueError(f"Fight not found: {fight_id}")
    return data


def _fetch_current_elo_rating(
    fighter_id: str, weight_class: str, db: Client
) -> float | None:
    """Return the fighter's current Elo rating in `weight_class` (Story 7.1's
    fighter_ratings.rating; per-division as of Story 7.5's migration 0017).

    Used for inference, never a fight-specific fighter_rating_history row — a
    scheduled fight hasn't happened yet, so no such row exists. Mirrors Story
    7.3's getPreFightRatings fallback semantics on the TS side, including the
    weight-class scoping added there in Story 7.5: `fighter_ratings` is now one
    row per (fighter, weight_class), so without this filter a fighter who has
    competed in more than one division would match multiple rows and
    `maybe_single()` would raise. None when the fighter has no fighter_ratings
    row for this specific division (e.g. their debut fight there hasn't been
    rated yet).
    """
    result = (
        db.table("fighter_ratings")
        .select("rating")
        .eq("fighter_id", fighter_id)
        .eq("weight_class", weight_class)
        .maybe_single()
        .execute()
    )
    # postgrest's maybe_single().execute() returns None itself (not a response with
    # data=None) when zero rows match — unlike _fetch_fighter_history's `fighters`
    # lookup, which is FK-guaranteed to always find a row, fighter_ratings has no
    # such guarantee (a fighter with no rated fights never gets one).
    if result is None:
        return None
    data: Row | None = cast(Row | None, result.data)
    if not data:
        return None
    return float(data["rating"])


def _fetch_most_recent_weight_class(fighter_id: str, db: Client) -> str | None:
    """Weight class of this fighter's most recent *rated* fight.

    Same "most recently fought division" semantics as the TS side's
    `getFighterRatingSummary` primary-row pick (rankings.ts) — a fighter has no
    single fixed weight class (they move between divisions), so this is the
    best available estimate when there's no real fight row to read
    `weight_class` from directly (used by `predict_matchup` for a hypothetical
    pairing). Reads `weight_class` straight off `fighter_rating_history`
    (denormalized there since Story 7.5's migration 0017) rather than joining
    to `fights` — it's that fight's own division either way.
    """
    result = (
        db.table("fighter_rating_history")
        .select("rated_at, weight_class")
        .eq("fighter_id", fighter_id)
        .order("rated_at", desc=True, nullsfirst=False)
        .limit(1)
        .execute()
    )
    rows = cast(list[dict[str, Any]], result.data or [])
    if not rows:
        return None
    weight_class = rows[0].get("weight_class")
    return str(weight_class) if weight_class else None


def resolve_matchup_weight_class(
    fighter_a_id: str, fighter_b_id: str, db: Client
) -> str:
    """Weight class for a hypothetical (no real fight row) pairing.

    Fighter A's most recent rated fight's weight class, falling back to
    fighter B's, falling back to `""` (same "unknown" convention `predict()`
    uses when a real fight row's `weight_class` is null). Public — also used
    by the `/v1/predict/matchup` router to compute `calibration_bucket`
    without duplicating this fallback logic.
    """
    return (
        _fetch_most_recent_weight_class(fighter_a_id, db)
        or _fetch_most_recent_weight_class(fighter_b_id, db)
        or ""
    )


def _fetch_fighter_history(fighter_id: str, db: Client) -> FighterHistory:
    """Fetch all completed fights for a fighter and build a FighterHistory."""
    fighter_res = (
        db.table("fighters")
        .select("id, stance")
        .eq("id", fighter_id)
        .maybe_single()
        .execute()
    )
    fighter_data: Row | None = cast(Row | None, fighter_res.data)  # type: ignore[union-attr]
    stance: str | None = fighter_data.get("stance") if fighter_data else None

    # All completed fights where this fighter appeared as fighter_a OR fighter_b
    fights_res = (
        db.table("fights")
        .select(
            "id, fighter_a_id, fighter_b_id, winner_id, weight_class, method, "
            "events!inner(event_date)"
        )
        .or_(f"fighter_a_id.eq.{fighter_id},fighter_b_id.eq.{fighter_id}")
        .eq("status", "completed")
        .execute()
    )
    fight_rows: list[Row] = cast(list[Row], fights_res.data or [])
    fight_ids = [str(r["id"]) for r in fight_rows]

    # Rounds for those fights
    rounds_idx: dict[tuple[str, str], list[RoundRecord]] = defaultdict(list)
    if fight_ids:
        rounds_res = (
            db.table("rounds")
            .select(
                "fight_id, fighter_id, round_number, sig_strikes_landed, "
                "sig_strikes_attempted, takedowns_landed, takedowns_attempted, "
                "control_time_seconds"
            )
            .in_("fight_id", fight_ids)
            .execute()
        )
        for r in cast(list[Row], rounds_res.data or []):
            key = (str(r["fight_id"]), str(r["fighter_id"]))
            rounds_idx[key].append(_build_round(r))

    fight_records: list[FightRecord] = []
    for row in fight_rows:
        fight_id_str = str(row["id"])
        fa_id = str(row["fighter_a_id"])
        fb_id = str(row["fighter_b_id"])
        opp_id = fb_id if fa_id == fighter_id else fa_id

        winner_id_raw = row.get("winner_id")
        method: str | None = row.get("method")
        method_str = str(method or "")
        is_no_contest = "No Contest" in method_str
        is_draw = winner_id_raw is None and not is_no_contest
        won = winner_id_raw is not None and str(winner_id_raw) == fighter_id

        event_date_str: str = row["events"]["event_date"]
        event_date = date.fromisoformat(event_date_str[:10])

        own_rounds = sorted(
            rounds_idx[(fight_id_str, fighter_id)], key=lambda r: r.round_number
        )
        opp_rounds = sorted(
            rounds_idx[(fight_id_str, opp_id)], key=lambda r: r.round_number
        )

        fight_records.append(
            FightRecord(
                fight_id=fight_id_str,
                event_date=event_date,
                opponent_id=opp_id,
                won=won,
                draw=is_draw,
                no_contest=is_no_contest,
                method=method,
                weight_class=str(row.get("weight_class") or ""),
                rounds_data=own_rounds,
                opponent_rounds_data=opp_rounds,
            )
        )

    fight_records.sort(key=lambda f: f.event_date)
    return FighterHistory(fighter_id=fighter_id, stance=stance, fights=fight_records)


def _fill_opponent_prior_win_pct(
    history_a: FighterHistory,
    history_b: FighterHistory,
) -> None:
    """Fill opponent_prior_win_pct for fights between A and B where each is the opponent."""  # noqa: E501

    def _win_pct_before(h: FighterHistory, before: date) -> float | None:
        prior = [f for f in h.fights if f.event_date < before]
        if not prior:
            return None
        return sum(1 for f in prior if f.won) / len(prior)

    for fight in history_a.fights:
        if fight.opponent_id == history_b.fighter_id:
            fight.opponent_prior_win_pct = _win_pct_before(history_b, fight.event_date)

    for fight in history_b.fights:
        if fight.opponent_id == history_a.fighter_id:
            fight.opponent_prior_win_pct = _win_pct_before(history_a, fight.event_date)


# ── Feature vector construction ───────────────────────────────────────────────


def _build_inference_vector(
    history_a: FighterHistory,
    history_b: FighterHistory,
    as_of_date: date,
    feature_names: list[str],
    elo_rating_a: float | None = None,
    elo_rating_b: float | None = None,
) -> npt.NDArray[np.float64]:
    """Construct the feature matrix for one fight, matching training column layout.

    Raises InsufficientHistoryError when either fighter has <3 prior fights.
    NaN features (missing stats) are filled with 0.0 — consistent with training's
    NaN-drop behaviour but without discarding the prediction. elo_rating_a/b are
    each fighter's *current* Elo rating (Story 7.4) — there is no fight-specific
    rating_before yet since the fight hasn't happened.
    """
    feats_a = build_features(
        history_a.fighter_id,
        as_of_date,
        history=history_a,
        elo_rating_before=elo_rating_a,
    )
    feats_b = build_features(
        history_b.fighter_id,
        as_of_date,
        history=history_b,
        elo_rating_before=elo_rating_b,
    )

    row: dict[str, float] = {}
    for key in FEATURE_SCHEMA:
        va = feats_a.get(key, math.nan)
        vb = feats_b.get(key, math.nan)
        row[key] = va
        row[f"b_{key}"] = vb
        diff = va - vb if not (math.isnan(va) or math.isnan(vb)) else math.nan
        row[f"fighter_a_minus_fighter_b_{key}"] = diff

    vec = np.array([row.get(col, math.nan) for col in feature_names], dtype=np.float64)
    np.nan_to_num(vec, copy=False, nan=0.0)
    return vec.reshape(1, -1)


# ── Main entry point ──────────────────────────────────────────────────────────


def predict(
    fight_id: UUID,
    *,
    model: Any,
    metadata: dict[str, Any],
    db: Client | None = None,
) -> PredictionResult:
    """Return a calibrated prediction for a fight.

    Args:
        fight_id: UUID of the fight row to predict.
        model: Loaded model object (XGBClassifier or CalibratedPredictor).
        metadata: Parsed metadata JSON; must contain 'feature_list' and
            'model_version' keys.
        db: Supabase client; defaults to the process-wide singleton from get_db().

    Raises:
        ValueError: Fight not found in DB.
        InsufficientHistoryError: Either fighter has <3 prior fights.
    """
    from ml_service.db import get_db as _get_db

    if db is None:
        db = _get_db()

    fight_row = _fetch_fight_row(fight_id, db)
    event_date = date.fromisoformat(str(fight_row["events"]["event_date"])[:10])
    fighter_a_id: str = str(fight_row["fighter_a_id"])
    fighter_b_id: str = str(fight_row["fighter_b_id"])
    weight_class: str = str(fight_row.get("weight_class") or "")

    log.info("predict_started", fight_id=str(fight_id))
    return _predict_core(
        fighter_a_id,
        fighter_b_id,
        event_date=event_date,
        weight_class=weight_class,
        model=model,
        metadata=metadata,
        db=db,
        log_context={"fight_id": str(fight_id)},
    )


def predict_matchup(
    fighter_a_id: str,
    fighter_b_id: str,
    *,
    model: Any,
    metadata: dict[str, Any],
    db: Client | None = None,
) -> PredictionResult:
    """Return a calibrated prediction for a hypothetical pairing (no real fight).

    Used by the fighter-comparison tool, which lets a user compare any two
    fighters — not just ones with a real scheduled/completed fight between
    them, so there is no `fight_id`/`weight_class`/`event_date` to read from a
    `fights` row the way `predict()` does. `event_date` is "today" (a
    right-now estimate, not a point-in-time historical one); `weight_class`
    is each fighter's *most recent rated fight's* weight class (fighter A's,
    falling back to fighter B's, since a fighter has no single fixed
    division) — same fallback-to-current-best-estimate posture as Story
    7.4's `elo_rating_before` inference path. Never written to `predictions`
    (there's no real fight to attach the row to, and it isn't a tracked
    forecast for calibration purposes).

    Raises:
        InsufficientHistoryError: Either fighter has <3 prior fights.
    """
    from ml_service.db import get_db as _get_db

    if db is None:
        db = _get_db()

    weight_class = resolve_matchup_weight_class(fighter_a_id, fighter_b_id, db)

    log.info(
        "predict_matchup_started", fighter_a_id=fighter_a_id, fighter_b_id=fighter_b_id
    )
    return _predict_core(
        fighter_a_id,
        fighter_b_id,
        event_date=datetime.now(UTC).date(),
        weight_class=weight_class,
        model=model,
        metadata=metadata,
        db=db,
        log_context={"fighter_a_id": fighter_a_id, "fighter_b_id": fighter_b_id},
    )


def _predict_core(
    fighter_a_id: str,
    fighter_b_id: str,
    *,
    event_date: date,
    weight_class: str,
    model: Any,
    metadata: dict[str, Any],
    db: Client,
    log_context: dict[str, str],
) -> PredictionResult:
    """Shared prediction logic for `predict()` and `predict_matchup()`."""
    settings = get_settings()
    feature_names: list[str] = cast(list[str], metadata.get("feature_list", []))
    model_version: str = cast(str, metadata.get("model_version", "unknown"))
    gender = "women" if "Women's" in weight_class else "men"

    history_a = _fetch_fighter_history(fighter_a_id, db)
    history_b = _fetch_fighter_history(fighter_b_id, db)
    _fill_opponent_prior_win_pct(history_a, history_b)

    elo_rating_a = _fetch_current_elo_rating(fighter_a_id, weight_class, db)
    elo_rating_b = _fetch_current_elo_rating(fighter_b_id, weight_class, db)

    X = _build_inference_vector(
        history_a,
        history_b,
        event_date,
        feature_names,
        elo_rating_a=elo_rating_a,
        elo_rating_b=elo_rating_b,
    )

    y_prob_raw: npt.NDArray[np.float64] = np.asarray(
        model.predict_proba(X)[:, 1], dtype=np.float64
    )
    raw_probability = float(np.clip(y_prob_raw[0], 0.0, 1.0))

    calibrated: float | None = _lookup_calibration(
        model_version, weight_class, gender, raw_probability, db
    )
    calibrated_probability = calibrated if calibrated is not None else raw_probability

    # Variance proxy: absolute gap between raw and calibrated outputs
    variance_proxy = abs(raw_probability - calibrated_probability)
    band_half = max(0.05, variance_proxy)
    band = ConfidenceBand(
        low=float(max(0.0, calibrated_probability - band_half)),
        high=float(min(1.0, calibrated_probability + band_half)),
    )

    in_uncertainty_band = (
        settings.confidence_threshold_low
        <= calibrated_probability
        <= settings.confidence_threshold_high
    )
    high_variance = variance_proxy >= settings.variance_threshold
    confident = not (in_uncertainty_band or high_variance)

    base_model = _get_base_model(model)
    top_contributions = _compute_shap_contributions(base_model, X, feature_names)

    log.info(
        "predict_complete",
        raw_probability=f"{raw_probability:.4f}",
        calibrated_probability=f"{calibrated_probability:.4f}",
        confident=confident,
        **log_context,
    )

    return PredictionResult(
        raw_probability=raw_probability,
        calibrated_probability=calibrated_probability,
        confidence_band=band,
        top_contributions=top_contributions,
        confident=confident,
        model_version=model_version,
    )
