"""Tests for the ufcstats anti-bot proof-of-work solver (Story 1.7, Task 0)."""

from __future__ import annotations

import hashlib
from datetime import date

import httpx
import pytest
from pytest_httpx import HTTPXMock

from ingest.sources import ExampleSource, FetchTarget, RateLimiter, build_http_client
from ingest.sources._challenge import (
    ChallengeError,
    is_challenge,
    solve_nonce,
)
from tests.conftest import FakeStorage

URL = "https://example.com/"


def _challenge_body(nonce: str, difficulty: int) -> str:
    return (
        "<html><body><p>Checking your browser…</p>"
        f'<script>var nonce="{nonce}",'
        f"target=new Array({difficulty}+1).join('0');"
        "xhr.open('POST',\"/__c\",true);</script></body></html>"
    )


def test_is_challenge_detects_interstitial() -> None:
    assert is_challenge(_challenge_body("abcd", 2))
    assert not is_challenge("<html>real content</html>")


def test_solve_nonce_finds_valid_prefix() -> None:
    n = solve_nonce("abcd", 2)
    assert hashlib.sha256(f"abcd:{n}".encode()).hexdigest().startswith("00")


def test_solve_nonce_gives_smallest_n() -> None:
    n = solve_nonce("abcd", 1)
    for smaller in range(n):
        assert (
            not hashlib.sha256(f"abcd:{smaller}".encode()).hexdigest().startswith("0")
        )


def test_fetch_solves_challenge_then_returns_real_html(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage
) -> None:
    nonce = "0a1b2c3d4e5f6071"
    httpx_mock.add_response(url=URL, text=_challenge_body(nonce, 1))
    httpx_mock.add_response(url="https://example.com/__c", status_code=204)
    httpx_mock.add_response(url=URL, text="<html>real fight data</html>")

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        doc = source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()

    assert "real fight data" in doc.html
    requests = httpx_mock.get_requests()
    # GET (challenge) → POST /__c → GET (real)
    post = next(r for r in requests if r.method == "POST")
    assert post.url.path == "/__c"
    body = post.content.decode()
    assert "nonce=" in body and "n=" in body


def _literal_target_body(nonce: str, zeros: str) -> str:
    # Markup served from 2026-12: the target is a literal zero prefix,
    # not `new Array(n+1)`.
    return (
        "<html><body><p>Checking your browser…</p>"
        f'<script>var nonce="{nonce}",\n    target="{zeros}";\n'
        "xhr.open('POST',\"/__c\",true);</script></body></html>"
    )


@pytest.mark.parametrize("zeros", ["0", "00", "000"])
def test_fetch_solves_literal_target_challenge(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage, zeros: str
) -> None:
    # Regression (2026-12-16): ufcstats changed `target=new Array(2+1).join('0')` to
    # `target="00"`; the old regex missed it and every daily ingest failed with
    # "nonce/target not found". The difficulty is the literal's length.
    nonce = "6c957e50c7e496a2"
    httpx_mock.add_response(url=URL, text=_literal_target_body(nonce, zeros))
    httpx_mock.add_response(url="https://example.com/__c", status_code=204)
    httpx_mock.add_response(url=URL, text="<html>real fight data</html>")

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        doc = source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()

    assert "real fight data" in doc.html
    post = next(r for r in httpx_mock.get_requests() if r.method == "POST")
    form = dict(pair.split("=") for pair in post.content.decode().split("&"))
    assert form["nonce"] == nonce
    digest = hashlib.sha256(f"{nonce}:{form['n']}".encode()).hexdigest()
    assert digest.startswith(zeros)


def test_clearance_is_posted_to_the_post_redirect_host(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage
) -> None:
    # Regression (2026-12-16): ufcstats redirects http://ufcstats.com ->
    # https://www.ufcstats.com. The clearance POST went to the *requested* host, was
    # redirected without setting the cookie, and the retry was challenged again
    # ("still challenged after solving clearance"). It must go to the host the
    # challenge page was actually served from.
    start = "http://example.com/stats"
    final = "https://www.example.com/stats"
    httpx_mock.add_response(url=start, status_code=301, headers={"Location": final})
    httpx_mock.add_response(
        url=final, text=_literal_target_body("6c957e50c7e496a2", "00")
    )
    httpx_mock.add_response(
        url="https://www.example.com/__c", method="POST", status_code=204
    )
    # The retry GET re-requests the original URL, which redirects again.
    httpx_mock.add_response(url=start, status_code=301, headers={"Location": final})
    httpx_mock.add_response(url=final, text="<html>real fight data</html>")

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        doc = source.fetch_and_archive(FetchTarget(start))
    finally:
        client.close()

    assert "real fight data" in doc.html
    post = next(r for r in httpx_mock.get_requests() if r.method == "POST")
    assert str(post.url) == "https://www.example.com/__c"


def test_solve_nonce_rejects_nonpositive_difficulty() -> None:
    # Regression: difficulty 0 makes the target "" match every hash (n=0 always
    # "solves" it) — a scheme change must fail loudly, not post a junk clearance.
    with pytest.raises(ChallengeError, match="difficulty"):
        solve_nonce("abcd", 0)


def test_rejected_clearance_post_raises(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage
) -> None:
    # Regression: a non-2xx clearance POST (e.g. 403/429) must surface as a
    # ChallengeError, not be silently treated as a successful clearance.
    nonce = "0a1b2c3d4e5f6071"
    httpx_mock.add_response(url=URL, text=_challenge_body(nonce, 1))
    httpx_mock.add_response(url="https://example.com/__c", status_code=403)

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        with pytest.raises(ChallengeError, match="rejected"):
            source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()


def test_unsolvable_challenge_raises(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage
) -> None:
    nonce = "deadbeefdeadbeef"
    # The retry GET is still a challenge → solver gives up rather than looping.
    httpx_mock.add_response(url=URL, text=_challenge_body(nonce, 1))
    httpx_mock.add_response(url="https://example.com/__c", status_code=204)
    httpx_mock.add_response(url=URL, text=_challenge_body(nonce, 1))

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        with pytest.raises(ChallengeError, match="still challenged"):
            source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()


def test_transient_connect_error_is_retried(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Regression (2026-12-29): a mid-fetch "Connection reset by peer" aborted the
    # whole run with 0 records (docs/runbook/ingest-failure.md already called this
    # exact error shape transient) — a bounded in-process retry should ride it out.
    monkeypatch.setattr("ingest.sources.base.time.sleep", lambda _seconds: None)
    httpx_mock.add_exception(httpx.ConnectError("[Errno 104] Connection reset by peer"))
    httpx_mock.add_response(url=URL, text="<html>real fight data</html>")

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        doc = source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()

    assert "real fight data" in doc.html


def test_transient_connect_error_gives_up_after_max_attempts(
    httpx_mock: HTTPXMock, fake_storage: FakeStorage, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("ingest.sources.base.time.sleep", lambda _seconds: None)
    for _ in range(3):
        httpx_mock.add_exception(
            httpx.ConnectError("[Errno 104] Connection reset by peer")
        )

    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        with pytest.raises(httpx.ConnectError):
            source.fetch_and_archive(FetchTarget(URL))
    finally:
        client.close()


def test_example_discover_unaffected_by_solver(fake_storage: FakeStorage) -> None:
    client = build_http_client("UA")
    try:
        source = ExampleSource(
            http_client=client,
            storage_client=fake_storage,
            bucket="raw-scrapes",
            rate_limiter=RateLimiter(1000),
        )
        assert list(source.discover(date(2026, 1, 1)))
    finally:
        client.close()
