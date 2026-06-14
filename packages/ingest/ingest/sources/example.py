"""A trivial reference source that proves the IngestSource contract end-to-end.

Used by the registry/CLI smoke path and by tests. It is NOT a real data source —
the UFCStats implementation lands in Story 1.7.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from typing import TYPE_CHECKING

from .base import FetchTarget, IngestSource

if TYPE_CHECKING:
    from ..db import IngestRepository


class ExampleSource(IngestSource):
    """Fetches a single example page; demonstrates plugging into the plumbing."""

    source_name = "example"

    def discover(self, since: date) -> Iterable[FetchTarget]:
        return [FetchTarget(url="https://example.com/")]

    def process(self, target: FetchTarget, repo: IngestRepository) -> int:
        """Archive the page and write nothing canonical (reference/smoke source)."""
        self.fetch_and_archive(target)
        return 0
