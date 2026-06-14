"""Ingest sources and the name→class registry.

Adding a source is one registration entry here (NFR-I2: new sources without
touching the worker plumbing).
"""

from __future__ import annotations

from .base import FetchTarget, IngestSource, RateLimiter, RawDocument, build_http_client
from .example import ExampleSource
from .ufcstats import UFCStatsSource

#: Maps the ``--source`` CLI value to its IngestSource subclass.
SOURCES: dict[str, type[IngestSource]] = {
    ExampleSource.source_name: ExampleSource,
    UFCStatsSource.source_name: UFCStatsSource,
}

__all__ = [
    "SOURCES",
    "FetchTarget",
    "IngestSource",
    "RawDocument",
    "RateLimiter",
    "ExampleSource",
    "UFCStatsSource",
    "build_http_client",
]
