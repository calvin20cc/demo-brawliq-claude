"""GET + POST /v1/predict endpoints."""

from __future__ import annotations

import json
import secrets
from datetime import datetime
from typing import Any, cast
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.models import (
    FeatureContribution,
    InsufficientHistoryError,
    compute_bin_min,
    predict,
    predict_matchup,
    resolve_matchup_weight_class,
)
from ml_service.schemas import (
    ConfidenceBandOut,
    MatchupPredictionResponse,
    PostPredictRequest,
    PredictionResponse,
)

router = APIRouter()

_bearer = HTTPBearer(auto_error=False)


def require_api_key(
    credentials: HTTPAuthorizationCredentials | None = Security(_bearer),  # noqa: B008
) -> None:
    settings = get_settings()
    if settings.ml_service_api_key is None:
        return  # local dev: no key required
    if credentials is None or not secrets.compare_digest(
        credentials.credentials, settings.ml_service_api_key
    ):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


# ── GET /v1/predict ───────────────────────────────────────────────────────────


@router.get(
    "/v1/predict",
    response_model=PredictionResponse,
    response_model_by_alias=True,
    status_code=200,
    tags=["predictions"],
)
def get_prediction(
    fight_id: UUID,
    request: Request,
    _: None = Depends(require_api_key),
) -> PredictionResponse:
    db = get_db()
    result = (
        db.table("predictions")
        .select("*")
        .eq("fight_id", str(fight_id))
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    # supabase-py types `.data` as a loose JSON union; rows from PostgREST are dicts.
    rows = cast(list[dict[str, Any]], result.data or [])
    if not rows:
        raise HTTPException(
            status_code=404,
            detail=f"No prediction found for fight {fight_id}",
        )
    row = rows[0]
    band_json = json.loads(row["confidence_band"])
    return PredictionResponse(
        fight_id=fight_id,
        prob_fighter_a=row["prob_fighter_a"],
        confidence_band=ConfidenceBandOut(low=band_json["low"], high=band_json["high"]),
        confident=row["confident"],
        one_line=row.get("one_line"),
        model_version=row["model_version"],
        generated_at=datetime.fromisoformat(row["generated_at"]),
        calibration_bucket=row["calibration_bucket"],
    )


# ── POST /v1/predict ──────────────────────────────────────────────────────────


@router.post(
    "/v1/predict",
    response_model=PredictionResponse,
    response_model_by_alias=True,
    status_code=201,
    tags=["predictions"],
)
def post_prediction(
    body: PostPredictRequest,
    request: Request,
    _: None = Depends(require_api_key),
) -> PredictionResponse:
    try:
        result = predict(
            body.fight_id,
            model=request.app.state.model,
            metadata=request.app.state.model_metadata,
        )
    except InsufficientHistoryError:
        raise

    one_line = _make_one_line(result.top_contributions)

    fight_row = _fetch_fight_row_for_bucket(body.fight_id)
    weight_class = str(fight_row.get("weight_class") or "")
    gender = "women" if "Women's" in weight_class else "men"
    bin_min = compute_bin_min(min(result.raw_probability, 0.9))
    calibration_bucket = f"{weight_class}:{gender}:{bin_min:.1f}"

    band = {"low": result.confidence_band.low, "high": result.confidence_band.high}
    db = get_db()
    db.table("predictions").upsert(
        {
            "fight_id": str(body.fight_id),
            "prob_fighter_a": result.calibrated_probability,
            "confidence_band": json.dumps(band),
            "confident": result.confident,
            "one_line": one_line,
            "model_version": result.model_version,
            "generated_at": result.generated_at.isoformat(),
            "calibration_bucket": calibration_bucket,
        },
        on_conflict="fight_id,model_version",
    ).execute()

    return PredictionResponse(
        fight_id=body.fight_id,
        prob_fighter_a=result.calibrated_probability,
        confidence_band=ConfidenceBandOut(low=band["low"], high=band["high"]),
        confident=result.confident,
        one_line=one_line,
        model_version=result.model_version,
        generated_at=result.generated_at,
        calibration_bucket=calibration_bucket,
    )


# ── GET /v1/predict/matchup ───────────────────────────────────────────────────
#
# The one live, synchronous web → ml-service call in this codebase (every other
# prediction is read from the `predictions` table, written ahead of time by the
# daily cron — see docs/runbook/ml-outage.md). Needed because the fighter-
# comparison tool lets a user pick ANY two fighters, not just ones with a real
# scheduled/completed fight between them, so there's no fight_id to pre-batch
# against. Never writes to `predictions` — a hypothetical pairing isn't a
# tracked forecast with a future real outcome to calibrate against.


@router.get(
    "/v1/predict/matchup",
    response_model=MatchupPredictionResponse,
    response_model_by_alias=True,
    status_code=200,
    tags=["predictions"],
)
def get_matchup_prediction(
    fighter_a_id: UUID,
    fighter_b_id: UUID,
    request: Request,
    _: None = Depends(require_api_key),
) -> MatchupPredictionResponse:
    if fighter_a_id == fighter_b_id:
        raise HTTPException(
            status_code=400, detail="fighter_a_id and fighter_b_id must differ"
        )

    db = get_db()
    try:
        result = predict_matchup(
            str(fighter_a_id),
            str(fighter_b_id),
            model=request.app.state.model,
            metadata=request.app.state.model_metadata,
            db=db,
        )
    except InsufficientHistoryError:
        raise

    one_line = _make_one_line(result.top_contributions)

    weight_class = resolve_matchup_weight_class(
        str(fighter_a_id), str(fighter_b_id), db
    )
    gender = "women" if "Women's" in weight_class else "men"
    bin_min = compute_bin_min(min(result.raw_probability, 0.9))
    calibration_bucket = f"{weight_class}:{gender}:{bin_min:.1f}"

    return MatchupPredictionResponse(
        prob_fighter_a=result.calibrated_probability,
        confidence_band=ConfidenceBandOut(
            low=result.confidence_band.low, high=result.confidence_band.high
        ),
        confident=result.confident,
        one_line=one_line,
        model_version=result.model_version,
        generated_at=result.generated_at,
        calibration_bucket=calibration_bucket,
    )


# ── Helpers ───────────────────────────────────────────────────────────────────


def _make_one_line(contributions: list[FeatureContribution]) -> str | None:
    if not contributions:
        return None
    top = contributions[0]
    direction = "Edge" if top.signed_contribution > 0 else "Deficit"
    readable = top.feature_name.replace("fighter_a_minus_fighter_b_", "").replace(
        "_", " "
    )
    return f"{direction} in {readable}"


def _fetch_fight_row_for_bucket(fight_id: UUID) -> dict[str, Any]:
    """Minimal fight fetch — only needs weight_class for calibration_bucket."""
    db = get_db()
    result = (
        db.table("fights")
        .select("weight_class")
        .eq("id", str(fight_id))
        .maybe_single()
        .execute()
    )
    data = result.data if result else None
    return cast(dict[str, Any], data or {})
