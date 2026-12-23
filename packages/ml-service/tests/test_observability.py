"""Tests for structured JSON logging (AR24) and Sentry wiring."""

from __future__ import annotations

import json
from unittest.mock import MagicMock

import pytest

from ml_service.config import Settings
from ml_service.observability import SERVICE_NAME, get_logger, init_observability


def _settings(**overrides: object) -> Settings:
    defaults: dict[str, object] = {
        "supabase_url": "u",
        "supabase_secret_key": "k",
        "brawliq_env": "local",
    }
    defaults.update(overrides)
    return Settings(**defaults)  # type: ignore[arg-type]


def test_json_log_has_required_fields(capsys: pytest.CaptureFixture[str]) -> None:
    request_id = init_observability(_settings(), request_id="rid-123")
    assert request_id == "rid-123"

    get_logger().info("hello_event", foo="bar")

    line = capsys.readouterr().out.strip().splitlines()[-1]
    record = json.loads(line)
    assert record["timestamp"]
    assert record["level"] == "info"
    assert record["message"] == "hello_event"
    assert record["service"] == "ml-service"
    assert record["request_id"] == "rid-123"
    assert record["foo"] == "bar"


def test_generates_request_id_when_omitted() -> None:
    request_id = init_observability(_settings())
    assert request_id
    assert len(request_id) == 36


def test_tags_sentry_events_with_service(monkeypatch: pytest.MonkeyPatch) -> None:
    """Story 6.4: a Slack alert routed from a shared Sentry org must say which
    service raised it — this is an explicit tag, not inferred."""
    mock_init = MagicMock()
    mock_set_tag = MagicMock()
    monkeypatch.setattr("ml_service.observability.sentry_sdk.init", mock_init)
    monkeypatch.setattr("ml_service.observability.sentry_sdk.set_tag", mock_set_tag)

    init_observability(_settings(sentry_dsn="https://dsn"))

    mock_init.assert_called_once_with(dsn="https://dsn", environment="local")
    mock_set_tag.assert_called_once_with("service", SERVICE_NAME)


def test_sentry_is_a_no_op_without_a_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    mock_init = MagicMock()
    mock_set_tag = MagicMock()
    monkeypatch.setattr("ml_service.observability.sentry_sdk.init", mock_init)
    monkeypatch.setattr("ml_service.observability.sentry_sdk.set_tag", mock_set_tag)

    init_observability(_settings())

    mock_init.assert_not_called()
    mock_set_tag.assert_not_called()
