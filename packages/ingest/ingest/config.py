"""Typed environment configuration for the ingest worker.

Loaded once via :func:`get_settings`. Mirrors the fail-fast precedent set by the
web side (`app/lib/db/client.ts`, `drizzle.config.ts`): a missing required var
raises a clear, actionable error instead of surfacing later as an opaque failure.

Secrets note: the worker authenticates to Supabase with the **secret** key
(`sb_secret_…`), server-side only — never the legacy `service_role`/`anon` keys.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Ingest worker settings, populated from the process environment.

    Field names map case-insensitively to env vars (e.g. ``supabase_url`` ←
    ``SUPABASE_URL``).
    """

    model_config = SettingsConfigDict(case_sensitive=False, extra="ignore")

    # Required — no default → absence fails validation.
    supabase_url: str
    """Supabase project URL (same value as the web app's NEXT_PUBLIC_SUPABASE_URL)."""

    supabase_secret_key: str
    """Server-only Supabase secret key (sb_secret_…); bypasses RLS, never bundled."""

    brawliq_env: str
    """Deployment environment tag (e.g. local / preview / production) for Sentry."""

    # Optional — sensible defaults.
    sentry_dsn: str | None = None
    """Sentry ingestion DSN. When unset, Sentry init is a no-op (local dev)."""

    ingest_user_agent: str = (
        "BrawlIQ-Ingest/0.1 (+https://github.com/calvin20cc/demo-brawliq-claude)"
    )
    """Custom User-Agent sent on every scrape request (politeness / identifiability)."""

    ingest_rate_limit_rps: float = 1.5
    """Max requests per second to upstream sources (AR5: 1–2 req/sec)."""

    raw_scrapes_bucket: str = "raw-scrapes"
    """Supabase Storage bucket for archived raw HTML (AR10)."""

    revalidate_secret: str | None = None
    """Shared HMAC secret for the /api/revalidate endpoint (Story 1.9, AR13).
    When unset, revalidation is skipped (local dev / CI tests)."""

    revalidate_url: str | None = None
    """Base URL of the Next.js app (e.g. https://brawliq.vercel.app).
    When unset, revalidation is skipped."""


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings singleton.

    Raises:
        RuntimeError: if any required env var is missing or invalid, with a
            message naming the offending fields.
    """
    try:
        return Settings()  # values come from the environment (pydantic-settings)
    except ValidationError as exc:
        fields = ", ".join(str(err["loc"][0]).upper() for err in exc.errors())
        raise RuntimeError(
            "Ingest configuration is invalid. Check these environment variables: "
            f"{fields}. See packages/ingest/README.md and .env.example."
        ) from exc
