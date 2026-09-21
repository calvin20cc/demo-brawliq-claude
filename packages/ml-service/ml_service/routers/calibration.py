"""GET /v1/calibration endpoint."""

from __future__ import annotations

from typing import Any, cast

from fastapi import APIRouter, Depends, Request

from ml_service.db import get_db
from ml_service.routers.predict import require_api_key
from ml_service.schemas import CalibrationBucket, CalibrationResponse

router = APIRouter()


@router.get(
    "/v1/calibration",
    response_model=CalibrationResponse,
    response_model_by_alias=True,
    tags=["calibration"],
)
def get_calibration(
    weight_class: str,
    gender: str,
    request: Request,
    _: None = Depends(require_api_key),
) -> CalibrationResponse:
    model_version: str = request.app.state.model_metadata.get(
        "model_version", "unknown"
    )
    db = get_db()
    result = (
        db.table("model_calibration")
        .select("bin_min, bin_max, predicted_mean, realized_rate, sample_size")
        .eq("model_version", model_version)
        .eq("weight_class", weight_class)
        .eq("gender", gender)
        .order("bin_min")
        .execute()
    )
    rows = cast(list[dict[str, Any]], result.data or [])
    buckets = [
        CalibrationBucket(
            bin_min=r["bin_min"],
            bin_max=r["bin_max"],
            predicted_mean=r["predicted_mean"],
            realized_rate=r["realized_rate"],
            sample_size=r["sample_size"],
        )
        for r in rows
    ]
    return CalibrationResponse(
        weight_class=weight_class,
        gender=gender,
        model_version=model_version,
        buckets=buckets,
    )
