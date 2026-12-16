"""Background poll loop: generate predictions for unpredicted scheduled fights.

Runs every 5 minutes. Uses an in-memory cursor (last_processed_at) that
resets on restart — acceptable because upsert is idempotent and a brief
re-prediction on restart is harmless.
"""

from __future__ import annotations

import asyncio
import contextlib
from datetime import UTC, datetime
from typing import Any, cast
from uuid import UUID

import structlog

from ml_service.db import get_db
from ml_service.routers.webhooks import _generate_and_store_prediction

log = structlog.get_logger(__name__)

POLL_INTERVAL_SECONDS = 300  # 5 minutes
POLL_BATCH_SIZE = 50


async def run_prediction_poll(
    model: Any,
    metadata: dict[str, Any],
) -> None:
    """Coroutine that polls for unpredicted fights on a fixed interval."""
    last_processed_at: datetime = datetime.now(UTC)
    log.info("poll_started", interval_seconds=POLL_INTERVAL_SECONDS)

    while True:
        await asyncio.sleep(POLL_INTERVAL_SECONDS)
        last_processed_at = await _poll_batch(model, metadata, last_processed_at)


async def _poll_batch(
    model: Any,
    metadata: dict[str, Any],
    last_processed_at: datetime,
) -> datetime:
    """Run one poll cycle. Returns the updated cursor timestamp."""
    try:
        db = get_db()
        result = (
            db.table("fights")
            .select("id, created_at")
            .eq("status", "scheduled")
            .gt("created_at", last_processed_at.isoformat())
            .order("created_at", desc=False)
            .limit(POLL_BATCH_SIZE)
            .execute()
        )
        rows = cast(list[dict[str, Any]], result.data or [])
    except Exception as exc:
        log.warning("poll_db_error", error=repr(exc))
        return last_processed_at

    if not rows:
        log.debug("poll_no_new_fights")
        return last_processed_at

    new_cursor = last_processed_at
    for row in rows:
        fight_id_str = str(row.get("id", ""))
        try:
            fight_id = UUID(fight_id_str)
        except ValueError:
            log.warning("poll_invalid_uuid", id=fight_id_str)
            continue

        try:
            await asyncio.to_thread(
                _generate_and_store_prediction,
                fight_id=fight_id,
                model=model,
                metadata=metadata,
            )
        except Exception as exc:
            log.error("poll_fight_error", fight_id=str(fight_id), error=repr(exc))

        # Advance cursor to this fight's created_at
        created_at_str = str(row.get("created_at", ""))
        with contextlib.suppress(ValueError):
            new_cursor = datetime.fromisoformat(created_at_str)

    log.info("poll_batch_complete", count=len(rows))
    return new_cursor
