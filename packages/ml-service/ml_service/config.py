"""Typed environment configuration for the ML service."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(case_sensitive=False, extra="ignore")

    # Required (no default → missing raises ValidationError)
    brawliq_env: Literal["local", "preview", "production"]

    supabase_url: str
    """Supabase project URL (SUPABASE_URL env var)."""

    supabase_secret_key: str
    """Server-only Supabase secret key (sb_secret_…); bypasses RLS, never bundled."""

    # Optional with defaults
    sentry_dsn: str | None = None
    ml_service_host: str = "0.0.0.0"
    ml_service_port: int = 8000
    ml_dataset_output_dir: str = "ml_service/data/training"
    ml_model_artifact_dir: str = "ml_service/models/artifacts"
    ml_model_storage_bucket: str = "model-artifacts"

    active_model_path: str | None = None
    """Storage artifact path override (e.g. 'predictor-train_20240601_120000.joblib').
    If None the startup loader picks the latest artifact by created_at timestamp."""

    confidence_threshold_low: float = 0.45
    confidence_threshold_high: float = 0.55
    variance_threshold: float = 0.10
    """Absolute gap between raw_probability and calibrated_probability above which
    confident=False is triggered regardless of the probability band."""

    ml_service_api_key: str | None = None
    """Internal API key checked on /v1/* routes.
    If None (local dev), auth check is skipped."""

    webhook_secret: str | None = None
    """HMAC secret for validating incoming Supabase /webhooks/fights requests.
    If None (local dev), HMAC check is skipped."""

    revalidate_secret: str | None = None
    """HMAC secret for signing outgoing /api/revalidate calls.
    If None, revalidation is skipped."""

    web_base_url: str | None = None
    """Base URL of the Next.js app (e.g. 'https://brawliq.com').
    If None, revalidation is skipped."""


@lru_cache
def get_settings() -> Settings:
    """Process-wide singleton. Raises RuntimeError naming missing env vars."""
    try:
        return Settings()
    except ValidationError as exc:
        fields = ", ".join(str(err["loc"][0]).upper() for err in exc.errors())
        raise RuntimeError(
            "ML service configuration is invalid. Check these environment variables: "
            f"{fields}. See packages/ml-service/README.md and .env.example."
        ) from exc
