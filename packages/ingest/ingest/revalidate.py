"""Signed cache-invalidation client for the Next.js /api/revalidate endpoint (AR13).

After a successful ingest run the worker POSTs affected cache tags to the web
app. The request is HMAC-SHA256-signed with a 60-second timestamp window so the
Route Handler can verify authenticity without a shared session. A failure here
must never abort or fail the ingest run — cache staleness is recoverable; a
failed ingest write is not.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from collections.abc import Sequence

import httpx

from .config import Settings
from .observability import Logger


def revalidate_paths(
    paths: Sequence[str],
    tags: Sequence[str] = (),
    *,
    settings: Settings,
    logger: Logger,
    request_id: str = "",
) -> None:
    """POST affected paths/tags to the Next.js /api/revalidate endpoint.

    Skips silently when ``settings.revalidate_url`` or
    ``settings.revalidate_secret`` is unset (local dev, CI). Non-2xx responses
    are logged at ``warn`` level but never raise — a revalidation failure must
    not abort the ingest run.

    Args:
        paths: URL paths to purge (e.g. ``["/ufc/fighter/topuria"]``).
        tags: Cache tags to invalidate (e.g. ``["fighters", "events"]``).
        settings: loaded ingest settings (provides URL + secret).
        logger: structlog bound logger for the current run.
        request_id: correlation ID forwarded as the ``Idempotency-Key`` header.
    """
    if not settings.revalidate_url or not settings.revalidate_secret:
        logger.debug(
            "revalidate_skipped",
            reason="REVALIDATE_URL or REVALIDATE_SECRET not set",
        )
        return

    body = json.dumps({"paths": list(paths), "tags": list(tags)}, separators=(",", ":"))
    ts = int(time.time())
    sig = hmac.new(
        settings.revalidate_secret.encode(),
        f"{ts}.{body}".encode(),
        hashlib.sha256,
    ).hexdigest()

    url = settings.revalidate_url.rstrip("/") + "/api/revalidate"
    headers = {
        "Authorization": f"Bearer {ts}.{sig}",
        "Content-Type": "application/json",
    }
    if request_id:
        headers["Idempotency-Key"] = request_id

    try:
        response = httpx.post(url, content=body, headers=headers, timeout=10.0)
        if response.is_success:
            logger.info(
                "revalidate_ok",
                status=response.status_code,
                path_count=len(paths),
                tag_count=len(tags),
            )
        else:
            logger.warning(
                "revalidate_non2xx",
                status=response.status_code,
                body=response.text[:200],
            )
    except Exception as exc:
        logger.warning("revalidate_error", error=repr(exc))
