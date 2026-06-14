"""Tests for the rate limiter, HTTP client, and IngestSource contract (AC#2, #3, #4)."""

from __future__ import annotations

import time
from collections.abc import Iterable
from datetime import date

import pytest
from pytest_httpx import HTTPXMock

from ingest.sources import (
    ExampleSource,
    FetchTarget,
    IngestSource,
    RateLimiter,
    build_http_client,
)
from ingest.sources.base import RawDocument
from tests.conftest import FakeStorage


def test_rate_limiter_interval_math() -> None:
    assert RateLimiter(2).min_interval == 0.5
    assert RateLimiter(1).min_interval == 1.0


def test_rate_limiter_rejects_non_positive() -> None:
    with pytest.raises(ValueError):
        RateLimiter(0)


def test_rate_limiter_throttles_to_at_most_rps() -> None:
    limiter = RateLimiter(rps=20)  # 0.05s minimum interval
    start = time.monotonic()
    for _ in range(3):
        limiter.wait()
    elapsed = time.monotonic() - start
    # 3 calls => 2 enforced gaps of 0.05s. Allow slack for timer granularity.
    assert elapsed >= 0.08


def test_build_http_client_sets_custom_user_agent() -> None:
    client = build_http_client("BrawlIQ-Test/9.9")
    try:
        assert client.headers["User-Agent"] == "BrawlIQ-Test/9.9"
    finally:
        client.close()


def test_example_source_satisfies_contract(fake_storage: FakeStorage) -> None:
    assert issubclass(ExampleSource, IngestSource)
    assert ExampleSource.source_name == "example"

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        targets = list(source.discover(date(2026, 1, 1)))
    finally:
        client.close()

    assert targets and all(isinstance(t, FetchTarget) for t in targets)


def test_source_without_name_is_rejected(fake_storage: FakeStorage) -> None:
    class Nameless(IngestSource):
        source_name = ""

        def discover(self, since: date) -> Iterable[FetchTarget]:
            return []

    client = build_http_client("UA")
    try:
        with pytest.raises(TypeError, match="source_name"):
            Nameless(
                http_client=client,
                storage_client=fake_storage,
                bucket="b",
                rate_limiter=RateLimiter(1000),
            )
    finally:
        client.close()


def test_fetch_and_archive_round_trips(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage
) -> None:
    httpx_mock.add_response(url="https://example.com/", text="<html>hi</html>")

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        target = next(iter(source.discover(date(2026, 1, 1))))
        document = source.fetch_and_archive(target)
    finally:
        client.close()

    assert isinstance(document, RawDocument)
    assert document.url == "https://example.com/"
    assert "hi" in document.html
    assert document.storage_path.startswith("raw-scrapes/example/")
    # the custom User-Agent reached the wire
    assert httpx_mock.get_requests()[0].headers["User-Agent"] == "UA"
    # the page was archived
    assert fake_storage.bucket.calls
