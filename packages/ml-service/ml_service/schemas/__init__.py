"""Pydantic v2 response schemas for the ML service API."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

__all__ = [
    "CalibrationBucket",
    "CalibrationResponse",
    "CamelModel",
    "ConfidenceBandOut",
    "HealthResponse",
    "MatchupPredictionResponse",
    "PostPredictRequest",
    "PredictionResponse",
    "ProblemDetail",
]


class HealthResponse(BaseModel):
    status: str
    service: str = "ml-service"


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )


class ConfidenceBandOut(CamelModel):
    low: float
    high: float


class PredictionResponse(CamelModel):
    fight_id: UUID
    prob_fighter_a: float
    confidence_band: ConfidenceBandOut
    confident: bool
    one_line: str | None
    model_version: str
    generated_at: datetime
    calibration_bucket: str


class MatchupPredictionResponse(CamelModel):
    """Same shape as PredictionResponse, minus `fight_id` — a hypothetical
    fighter-comparison pairing has no real fight row to key on."""

    prob_fighter_a: float
    confidence_band: ConfidenceBandOut
    confident: bool
    one_line: str | None
    model_version: str
    generated_at: datetime
    calibration_bucket: str


class CalibrationBucket(CamelModel):
    bin_min: float
    bin_max: float
    predicted_mean: float
    realized_rate: float
    sample_size: int


class CalibrationResponse(CamelModel):
    weight_class: str
    gender: str
    model_version: str
    buckets: list[CalibrationBucket]


class ProblemDetail(BaseModel):
    """RFC 7807 error shape."""

    type: str
    title: str
    status: int
    detail: str


class PostPredictRequest(BaseModel):
    fight_id: UUID = Field(alias="fightId")
    model_config = ConfigDict(populate_by_name=True)
