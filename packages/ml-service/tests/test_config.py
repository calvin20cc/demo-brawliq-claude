"""Tests for Settings validation."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from ml_service.config import Settings, get_settings

_URL = "https://test.supabase.co"
_KEY = "test-secret-key"


def test_settings_requires_brawliq_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BRAWLIQ_ENV", raising=False)
    get_settings.cache_clear()
    with pytest.raises(ValidationError):
        Settings()


def test_settings_sentry_dsn_defaults_to_none() -> None:
    s = Settings(brawliq_env="local", supabase_url=_URL, supabase_secret_key=_KEY)
    assert s.sentry_dsn is None


def test_settings_ml_service_port_default() -> None:
    s = Settings(brawliq_env="local", supabase_url=_URL, supabase_secret_key=_KEY)
    assert s.ml_service_port == 8000


def test_settings_ml_service_host_default() -> None:
    s = Settings(brawliq_env="local", supabase_url=_URL, supabase_secret_key=_KEY)
    assert s.ml_service_host == "0.0.0.0"


def test_settings_accepts_optional_sentry_dsn() -> None:
    s = Settings(
        brawliq_env="production",
        supabase_url=_URL,
        supabase_secret_key=_KEY,
        sentry_dsn="https://example@sentry.io/1",
    )
    assert s.sentry_dsn == "https://example@sentry.io/1"
