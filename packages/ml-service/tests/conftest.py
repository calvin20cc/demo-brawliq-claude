"""Shared test fixtures for the ML service test suite."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from starlette.testclient import TestClient

from ml_service.api import app
from ml_service.config import get_settings
from ml_service.db import clear_db_cache


@pytest.fixture(autouse=True)
def _test_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Set required env vars for every test so Settings validation passes."""
    monkeypatch.setenv("BRAWLIQ_ENV", "local")
    monkeypatch.setenv("SUPABASE_URL", "https://test.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-secret-key")


@pytest.fixture(autouse=True)
def _clear_settings_cache() -> Generator[None, None, None]:
    """Reset the lru_cache before and after each test so env patches take effect."""
    get_settings.cache_clear()
    clear_db_cache()
    yield
    get_settings.cache_clear()
    clear_db_cache()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """TestClient with required env vars set to satisfy Settings validation."""
    monkeypatch.setenv("BRAWLIQ_ENV", "local")
    monkeypatch.setenv("SUPABASE_URL", "https://test.supabase.co")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-secret-key")
    get_settings.cache_clear()
    mock_model: Any = MagicMock()
    mock_metadata: dict[str, Any] = {"model_version": "test-v0", "feature_list": []}
    with (
        patch("ml_service.api._load_model", return_value=(mock_model, mock_metadata)),
        TestClient(app) as c,
    ):
        yield c
