"""Tests for typed env config and fail-fast behaviour (AC#2, #4, #5, #7)."""

from __future__ import annotations

import pytest

from ingest.config import get_settings


def test_get_settings_reads_env(ingest_env: None) -> None:
    settings = get_settings()
    assert settings.supabase_url == "https://fake.supabase.co"
    assert settings.supabase_secret_key == "sb_secret_fake"
    assert settings.brawliq_env == "test"
    # defaults
    assert settings.raw_scrapes_bucket == "raw-scrapes"
    assert settings.ingest_rate_limit_rps == 1.5
    assert settings.sentry_dsn is None


def test_missing_required_env_fails_fast(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "BRAWLIQ_ENV"):
        monkeypatch.delenv(key, raising=False)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        get_settings()
    get_settings.cache_clear()
