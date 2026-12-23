"""Tests for structured JSON logging (AC#6: AR24 required fields)."""

from __future__ import annotations

import json
from unittest.mock import MagicMock

import pytest

from ingest.config import Settings
from ingest.observability import SERVICE_NAME, get_logger, init_observability


def test_json_log_has_required_fields(capsys: pytest.CaptureFixture[str]) -> None:
    settings = Settings(supabase_url="u", supabase_secret_key="k", brawliq_env="test")
    request_id = init_observability(settings, request_id="rid-123")
    assert request_id == "rid-123"

    get_logger().info("hello_event", foo="bar")

    line = capsys.readouterr().out.strip().splitlines()[-1]
    record = json.loads(line)
    # AR24 required fields
    assert record["timestamp"]  # ISO 8601 string
    assert record["level"] == "info"
    assert record["message"] == "hello_event"
    assert record["service"] == "ingest"
    assert record["request_id"] == "rid-123"
    # arbitrary context is preserved
    assert record["foo"] == "bar"


def test_generates_request_id_when_omitted() -> None:
    settings = Settings(supabase_url="u", supabase_secret_key="k", brawliq_env="test")
    request_id = init_observability(settings)
    assert request_id  # uuid4 string
    assert len(request_id) == 36


def test_tags_sentry_events_with_service_and_request_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Story 6.4: a Slack alert routed from a shared Sentry org must say which
    service raised it — this is an explicit tag, not inferred."""
    mock_init = MagicMock()
    mock_set_tag = MagicMock()
    monkeypatch.setattr("ingest.observability.sentry_sdk.init", mock_init)
    monkeypatch.setattr("ingest.observability.sentry_sdk.set_tag", mock_set_tag)

    settings = Settings(
        supabase_url="u",
        supabase_secret_key="k",
        brawliq_env="test",
        sentry_dsn="https://dsn",
    )
    request_id = init_observability(settings, request_id="rid-456")

    mock_init.assert_called_once_with(dsn="https://dsn", environment="test")
    mock_set_tag.assert_any_call("service", SERVICE_NAME)
    mock_set_tag.assert_any_call("request_id", request_id)


def test_sentry_is_a_no_op_without_a_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    mock_init = MagicMock()
    mock_set_tag = MagicMock()
    monkeypatch.setattr("ingest.observability.sentry_sdk.init", mock_init)
    monkeypatch.setattr("ingest.observability.sentry_sdk.set_tag", mock_set_tag)

    settings = Settings(supabase_url="u", supabase_secret_key="k", brawliq_env="test")
    init_observability(settings)

    mock_init.assert_not_called()
    mock_set_tag.assert_not_called()
