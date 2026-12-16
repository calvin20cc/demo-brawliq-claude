"""The ``IngestSource`` contract and the shared fetch/archive plumbing (AR5, NFR-I2).

A new data source (UFCStats in Story 1.7, Bellator/PFL/etc. in Growth) subclasses
:class:`IngestSource` and implements only *what to fetch* (:meth:`discover`) and
*how to interpret it* (parsing, in Story 1.7). The base class owns the cross-cutting
machinery every source shares — a rate-limited, custom-User-Agent HTTP client and
raw-HTML archival — so sources never re-implement the plumbing.

The worker is intentionally synchronous: a polite scraper issues serialized,
rate-limited requests, so async buys nothing at this layer.
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING

import httpx

from ..observability import Logger, get_logger
from ..storage import StorageClient, archive_raw
from ._challenge import ChallengeError, is_challenge, pass_challenge

if (
    TYPE_CHECKING
):  # avoid a runtime import cycle (db imports models; sources are generic)
    from ..db import IngestRepository


@dataclass(frozen=True)
class FetchTarget:
    """A single URL a source wants fetched, plus optional routing context.

    ``kind`` lets a source label what a URL is (e.g. ``"event"`` / ``"fight"`` /
    ``"fighter"``) for logging and dispatch; it defaults so existing callers that
    pass only ``url`` keep working.
    """

    url: str
    kind: str = "page"
    label: str | None = None


@dataclass(frozen=True)
class RawDocument:
    """The result of fetching + archiving one target."""

    url: str
    html: str
    storage_path: str


class RateLimiter:
    """Serial rate limiter enforcing a minimum interval between acquisitions.

    Caps throughput at ``rps`` requests/second (AR5: 1–2 req/sec) by sleeping out
    the remainder of the interval since the previous call.
    """

    def __init__(self, rps: float) -> None:
        if rps <= 0:
            raise ValueError("rps must be positive")
        self.min_interval = 1.0 / rps
        self._last = 0.0

    def wait(self) -> None:
        now = time.monotonic()
        remaining = self.min_interval - (now - self._last)
        if remaining > 0:
            time.sleep(remaining)
        self._last = time.monotonic()


class IngestSource(ABC):
    """Base class every ingest source extends.

    Subclasses set :attr:`source_name` (written as ``data_source`` on every row,
    AR8) and implement :meth:`discover`. Fetching and archiving are provided.
    """

    #: Canonical source identifier, e.g. ``"ufcstats"``. Set by each subclass.
    source_name: str

    def __init__(
        self,
        *,
        http_client: httpx.Client,
        storage_client: StorageClient,
        bucket: str,
        rate_limiter: RateLimiter,
        logger: Logger | None = None,
    ) -> None:
        if not getattr(type(self), "source_name", ""):
            raise TypeError(
                f"{type(self).__name__} must set a non-empty class attribute "
                "'source_name'."
            )
        self._http = http_client
        self._storage = storage_client
        self._bucket = bucket
        self._rate_limiter = rate_limiter
        self._log = logger or get_logger()

    @abstractmethod
    def discover(self, since: date) -> Iterable[FetchTarget]:
        """Yield the targets to fetch for data on/after ``since``.

        Implemented per source (UFCStats: Story 1.7).
        """

    def process(self, target: FetchTarget, repo: IngestRepository) -> int:
        """Fetch, parse, validate, and upsert one target's subtree; return rows written.

        Default raises — real sources override (NFR-I2: the run loop calls
        ``discover`` then ``process`` per target and stays source-agnostic).
        """
        raise NotImplementedError(f"{type(self).__name__} does not implement process()")

    def _get(self, url: str) -> httpx.Response:
        """GET ``url``, transparently clearing the anti-bot challenge if present."""
        self._rate_limiter.wait()
        response = self._http.get(url)
        if is_challenge(response.text):
            self._log.info("anti_bot_challenge", url=url)
            # Use the FINAL url (after redirects), not the requested one: ufcstats
            # redirects http://ufcstats.com -> https://www.ufcstats.com, and a clearance
            # POSTed to the pre-redirect host is redirected without setting the cookie,
            # so the retry stays challenged.
            pass_challenge(self._http, str(response.url), response.text)
            self._rate_limiter.wait()
            response = self._http.get(url)
            if is_challenge(response.text):
                raise ChallengeError(f"still challenged after solving clearance: {url}")
        response.raise_for_status()
        return response

    def fetch_and_archive(self, target: FetchTarget) -> RawDocument:
        """Rate-limited GET of ``target`` whose raw HTML is archived to Storage."""
        response = self._get(target.url)
        html = response.text
        storage_path = archive_raw(
            self._storage, self._bucket, self.source_name, target.url, html
        )
        self._log.info(
            "archived_raw",
            source=self.source_name,
            url=target.url,
            storage_path=storage_path,
            bytes=len(html),
        )
        return RawDocument(url=target.url, html=html, storage_path=storage_path)


def build_http_client(user_agent: str) -> httpx.Client:
    """Construct the shared HTTP client with the custom User-Agent and timeouts."""
    return httpx.Client(
        headers={"User-Agent": user_agent},
        timeout=httpx.Timeout(30.0),
        follow_redirects=True,
    )
