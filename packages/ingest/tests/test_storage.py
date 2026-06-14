"""Tests for the raw-HTML archive key + upload (AC#4: AR10 path scheme)."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime

from ingest.storage import archive_raw, build_object_key
from tests.conftest import FakeStorage

_FIXED = datetime(2026, 6, 9, 12, 0, tzinfo=UTC)


def test_build_object_key_matches_ar10_scheme() -> None:
    key = build_object_key("ufcstats", "http://x/y", now=_FIXED)
    expected_hash = hashlib.sha256(b"http://x/y").hexdigest()
    assert key == f"ufcstats/2026-06-09/{expected_hash}.html"


def test_build_object_key_is_stable_per_url_and_day() -> None:
    a = build_object_key("ufcstats", "http://x", now=_FIXED)
    b = build_object_key("ufcstats", "http://x", now=_FIXED)
    c = build_object_key("ufcstats", "http://different", now=_FIXED)
    assert a == b
    assert a != c


def test_archive_raw_uploads_and_returns_full_path() -> None:
    storage = FakeStorage()
    path = archive_raw(
        storage, "raw-scrapes", "ufcstats", "http://x", "<html>hi</html>", now=_FIXED
    )
    assert storage.last_bucket == "raw-scrapes"
    assert path.startswith("raw-scrapes/ufcstats/2026-06-09/")
    uploaded_path, body, options = storage.bucket.calls[0]
    assert body == b"<html>hi</html>"
    assert options["upsert"] == "true"
    assert options["content-type"].startswith("text/html")
