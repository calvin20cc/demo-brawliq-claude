"""Tests for structured JSON logging (AC#6: AR24 required fields)."""

from __future__ import annotations

import json

import pytest

from ingest.config import Settings
from ingest.observability import get_logger, init_observability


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
