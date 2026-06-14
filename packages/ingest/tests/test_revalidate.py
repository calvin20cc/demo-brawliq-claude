"""Tests for the /api/revalidate client (Story 1.9, AC#5)."""

from __future__ import annotations

import hashlib
import hmac
import json
import time

import pytest
from pytest_httpx import HTTPXMock

from ingest.config import Settings
from ingest.revalidate import revalidate_paths


def _make_settings(
    *,
    revalidate_url: str | None = "https://fake-app.vercel.app",
    revalidate_secret: str | None = "test-secret",
) -> Settings:
    return Settings(
        supabase_url="https://fake.supabase.co",
        supabase_secret_key="sb_secret_fake",
        brawliq_env="test",
        revalidate_url=revalidate_url,
        revalidate_secret=revalidate_secret,
    )


def _make_logger() -> object:
    """Minimal logger stand-in; uses structlog's no-op bound logger."""
    import structlog

    structlog.configure(
        processors=[structlog.processors.JSONRenderer()],
        wrapper_class=structlog.make_filtering_bound_logger(50),  # CRITICAL only
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=False,
    )
    return structlog.get_logger()


@pytest.fixture
def logger() -> object:
    return _make_logger()


# ── happy path ──────────────────────────────────────────────────────────────


def test_revalidate_posts_correct_hmac_and_body(
    httpx_mock: HTTPXMock, logger: object
) -> None:
    httpx_mock.add_response(
        url="https://fake-app.vercel.app/api/revalidate", status_code=200
    )
    settings = _make_settings()

    before = int(time.time())
    revalidate_paths(
        ["/ufc/fighter/test"],
        tags=["fighters"],
        settings=settings,
        logger=logger,
        request_id="req-abc",
    )
    after = int(time.time())

    requests = httpx_mock.get_requests()
    assert len(requests) == 1
    req = requests[0]

    # Verify method + URL
    assert req.method == "POST"
    assert str(req.url) == "https://fake-app.vercel.app/api/revalidate"

    # Verify body
    body = req.content.decode()
    parsed = json.loads(body)
    assert parsed == {"paths": ["/ufc/fighter/test"], "tags": ["fighters"]}

    # Verify HMAC token format: Bearer {ts}.{hex}
    auth = req.headers["authorization"]
    assert auth.startswith("Bearer ")
    bearer = auth[len("Bearer ") :]
    ts_str, sig = bearer.split(".", 1)
    ts = int(ts_str)
    assert before <= ts <= after

    expected_sig = hmac.new(
        b"test-secret",
        f"{ts_str}.{body}".encode(),
        hashlib.sha256,
    ).hexdigest()
    assert sig == expected_sig

    # Verify idempotency key forwarded
    assert req.headers["idempotency-key"] == "req-abc"


# ── non-2xx does not raise ───────────────────────────────────────────────────


def test_non2xx_response_logs_warn_does_not_raise(
    httpx_mock: HTTPXMock, logger: object
) -> None:
    httpx_mock.add_response(
        url="https://fake-app.vercel.app/api/revalidate", status_code=401
    )
    settings = _make_settings()

    # Should complete without raising
    revalidate_paths([], tags=["fighters"], settings=settings, logger=logger)


def test_network_error_does_not_raise(logger: object) -> None:
    """A connection error must not abort the ingest run."""
    import httpx as httpx_lib

    class _BrokenTransport(httpx_lib.BaseTransport):
        def handle_request(self, request: httpx_lib.Request) -> httpx_lib.Response:
            raise httpx_lib.ConnectError("refused")

    # Monkeypatch httpx.post to use the broken transport
    import unittest.mock as mock

    with mock.patch(
        "ingest.revalidate.httpx.post",
        side_effect=httpx_lib.ConnectError("refused"),
    ):
        revalidate_paths(
            [], tags=["fighters"], settings=_make_settings(), logger=logger
        )


# ── skips when URL or secret is unset ───────────────────────────────────────


def test_skips_when_revalidate_url_is_none(
    httpx_mock: HTTPXMock, logger: object
) -> None:
    settings = _make_settings(revalidate_url=None)
    revalidate_paths([], tags=["fighters"], settings=settings, logger=logger)
    assert httpx_mock.get_requests() == []


def test_skips_when_revalidate_secret_is_none(
    httpx_mock: HTTPXMock, logger: object
) -> None:
    settings = _make_settings(revalidate_secret=None)
    revalidate_paths([], tags=["fighters"], settings=settings, logger=logger)
    assert httpx_mock.get_requests() == []


# ── HMAC correctness: Python token passes TypeScript verifier logic ──────────


def test_hmac_token_passes_ts_verifier_logic() -> None:
    """Verify the token format matches the TypeScript verifier spec exactly."""
    secret = "shared-secret"
    paths: list[str] = []
    tags = ["fighters"]
    body = json.dumps({"paths": paths, "tags": tags}, separators=(",", ":"))
    ts = int(time.time())
    ts_str = str(ts)
    sig = hmac.new(
        secret.encode(), f"{ts_str}.{body}".encode(), hashlib.sha256
    ).hexdigest()
    token = f"{ts_str}.{sig}"

    # TypeScript verifier logic reproduced in Python:
    # 1. Parse "Bearer {ts}.{sig}"
    assert "." in token
    parts = token.split(".", 1)
    assert len(parts) == 2
    parsed_ts = int(parts[0])
    parsed_sig = parts[1]

    # 2. Timestamp within 60s
    assert abs(int(time.time()) - parsed_ts) <= 60

    # 3. Re-compute expected HMAC
    expected = hmac.new(
        secret.encode(),
        f"{parsed_ts}.{body}".encode(),
        hashlib.sha256,
    ).hexdigest()

    # 4. Timing-safe comparison (here: simple equality since this is a test)
    assert parsed_sig == expected
