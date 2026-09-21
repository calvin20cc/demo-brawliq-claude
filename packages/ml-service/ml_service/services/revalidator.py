"""Sign and POST cache-invalidation requests to /api/revalidate (AR13).

Mirrors packages/ingest/ingest/revalidate.py — same HMAC scheme so the
Next.js route handler's single verifyHmac() covers both callers.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import time

import httpx
import structlog

from ml_service.config import get_settings

log = structlog.get_logger(__name__)


def revalidate_predictions(
    fight_id: str,
    model_version: str,
) -> None:
    """POST tags=['fights','events'] to /api/revalidate.

    Skips silently when web_base_url or revalidate_secret is unset.
    Never raises — a revalidation failure must not abort prediction storage.
    """
    settings = get_settings()
    if not settings.web_base_url or not settings.revalidate_secret:
        log.debug(
            "revalidate_skipped",
            reason="web_base_url or revalidate_secret not set",
        )
        return

    body = json.dumps(
        {"paths": [], "tags": ["fights", "events"]},
        separators=(",", ":"),
    )
    ts = int(time.time())
    sig = hmac.new(
        settings.revalidate_secret.encode(),
        f"{ts}.{body}".encode(),
        hashlib.sha256,
    ).hexdigest()

    url = settings.web_base_url.rstrip("/") + "/api/revalidate"
    idempotency_key = f"{fight_id}:{model_version}"
    headers = {
        "Authorization": f"Bearer {ts}.{sig}",
        "Content-Type": "application/json",
        "Idempotency-Key": idempotency_key,
    }

    try:
        response = httpx.post(url, content=body, headers=headers, timeout=10.0)
        if response.is_success:
            log.info("revalidate_ok", fight_id=fight_id, status=response.status_code)
        else:
            log.warning(
                "revalidate_non2xx",
                fight_id=fight_id,
                status=response.status_code,
                body=response.text[:200],
            )
    except Exception as exc:
        log.warning("revalidate_error", fight_id=fight_id, error=repr(exc))
