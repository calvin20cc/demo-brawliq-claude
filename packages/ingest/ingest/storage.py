"""Raw-HTML archival to Supabase Storage (AR10).

Every fetched page is archived verbatim at
``raw-scrapes/{source}/{date}/{url-hash}.html`` so parsers can be repaired and
re-run without re-scraping, and for audit / legal-defensibility. Retention is a
documented operational policy (90 days; indefinite for events) — lifecycle rules
are NOT implemented here.

The ``raw-scrapes`` bucket must exist (private). See packages/ingest/README.md.
"""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from typing import Protocol


class StorageClient(Protocol):
    """Minimal structural type for the slice of supabase-py Storage we use."""

    # Positional-only so supabase's ``from_(id)`` and our fakes both satisfy it.
    def from_(self, bucket: str, /) -> StorageBucket: ...


class StorageBucket(Protocol):
    def upload(
        self, path: str, file: bytes, file_options: dict[str, str]
    ) -> object: ...


def build_object_key(source: str, url: str, *, now: datetime | None = None) -> str:
    """Build the in-bucket object key ``{source}/{date}/{url-hash}.html``.

    ``date`` is the UTC day; ``url-hash`` is the sha256 hex of the URL so the same
    URL on the same day maps to a stable, idempotent key.
    """
    moment = now or datetime.now(UTC)
    date = moment.strftime("%Y-%m-%d")
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    return f"{source}/{date}/{url_hash}.html"


def archive_raw(
    client: StorageClient,
    bucket: str,
    source: str,
    url: str,
    html: str,
    *,
    now: datetime | None = None,
) -> str:
    """Upload raw HTML to Storage and return the full ``{bucket}/{key}`` path.

    Idempotent: re-archiving the same URL on the same day overwrites (upsert).
    """
    key = build_object_key(source, url, now=now)
    client.from_(bucket).upload(
        path=key,
        file=html.encode("utf-8"),
        file_options={"content-type": "text/html; charset=utf-8", "upsert": "true"},
    )
    return f"{bucket}/{key}"
