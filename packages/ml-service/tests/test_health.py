"""Tests for GET /health endpoint."""

from __future__ import annotations

from typing import Any

from starlette.testclient import TestClient


def test_health_returns_200(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200


def test_health_response_body(client: TestClient) -> None:
    response = client.get("/health")
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "ml-service"


def test_health_response_has_request_id_header(client: TestClient) -> None:
    response = client.get("/health")
    assert "x-request-id" in response.headers
    assert len(response.headers["x-request-id"]) > 0


def test_health_echoes_provided_request_id(client: TestClient) -> None:
    rid = "test-request-id-12345"
    response = client.get("/health", headers={"X-Request-ID": rid})
    assert response.headers["x-request-id"] == rid


# ── production must not start with unauthenticated endpoints ─────────────────


def _settings(env: str, api_key: str | None, webhook: str | None) -> Any:
    from unittest.mock import MagicMock

    s = MagicMock()
    s.brawliq_env = env
    s.ml_service_api_key = api_key
    s.webhook_secret = webhook
    return s


def test_production_requires_both_secrets() -> None:
    import pytest

    from ml_service.api import assert_production_secrets

    with pytest.raises(RuntimeError, match="ML_SERVICE_API_KEY, WEBHOOK_SECRET"):
        assert_production_secrets(_settings("production", None, None))
    with pytest.raises(RuntimeError, match="WEBHOOK_SECRET"):
        assert_production_secrets(_settings("production", "key", None))
    with pytest.raises(RuntimeError, match="ML_SERVICE_API_KEY"):
        assert_production_secrets(_settings("production", None, "hook"))
    with pytest.raises(RuntimeError):  # an empty string is not a secret either
        assert_production_secrets(_settings("production", "", "hook"))


def test_production_with_secrets_and_other_envs_are_allowed() -> None:
    from ml_service.api import assert_production_secrets

    assert_production_secrets(_settings("production", "key", "hook"))
    assert_production_secrets(_settings("local", None, None))
    assert_production_secrets(_settings("preview", None, None))
