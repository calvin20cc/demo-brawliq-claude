"""Predict upcoming fights that have no prediction yet, then exit.

Usage::

    python -m ml_service.predict_upcoming [--since YYYY-MM-DD]

This is the scheduled (cron) alternative to running the service's poll loop on an
always-on host. It loads the newest published model from Supabase Storage, finds
scheduled fights on or after ``--since`` (default: today, UTC) that have no prediction
for that model version, and stores one for each through the same code path the service
uses (``routers.webhooks._generate_and_store_prediction``). Unlike the poll loop it also
covers fights that already existed before it started. Idempotent: re-running only
fills gaps.

Fights whose fighters have fewer than 3 prior fights get no prediction (by design).

Exit codes: 0 — ran to completion (individual fights may have been skipped);
1 — the model could not be loaded or the fight list could not be read.
"""

from __future__ import annotations

import argparse
import sys
from datetime import UTC, date, datetime
from typing import Any, cast
from uuid import UUID

import structlog
from supabase import Client

from ml_service.api import _load_model
from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.observability import init_observability
from ml_service.routers.webhooks import _generate_and_store_prediction

log = structlog.get_logger(__name__)


def upcoming_scheduled_fight_ids(db: Client, since: date) -> list[str]:
    """Scheduled fights whose event is on/after ``since``."""
    rows = cast(
        list[dict[str, Any]],
        db.table("fights")
        .select("id, events!inner(event_date)")
        .eq("status", "scheduled")
        .gte("events.event_date", since.isoformat())
        .execute()
        .data
        or [],
    )
    return [str(r["id"]) for r in rows]


def predicted_fight_ids(db: Client, model_version: str) -> set[str]:
    """Fights that already have a prediction from ``model_version``."""
    rows = cast(
        list[dict[str, Any]],
        db.table("predictions")
        .select("fight_id")
        .eq("model_version", model_version)
        .execute()
        .data
        or [],
    )
    return {str(r["fight_id"]) for r in rows}


def predict_missing(
    db: Client,
    model: Any,
    metadata: dict[str, Any],
    since: date,
) -> dict[str, int]:
    """Predict every upcoming fight that lacks a prediction; returns counts."""
    model_version = str(metadata.get("model_version", "unknown"))
    upcoming = upcoming_scheduled_fight_ids(db, since)
    already = predicted_fight_ids(db, model_version)
    todo = [fid for fid in upcoming if fid not in already]

    for fight_id in todo:
        # Logs and swallows its own failures (insufficient history, store errors).
        _generate_and_store_prediction(UUID(fight_id), model, metadata)

    after = predicted_fight_ids(db, model_version)
    stored = sum(1 for fid in todo if fid in after)
    return {
        "upcoming": len(upcoming),
        "already_predicted": len(upcoming) - len(todo),
        "attempted": len(todo),
        "stored": stored,
        "skipped": len(todo) - stored,
    }


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m ml_service.predict_upcoming",
        description="Predict upcoming scheduled fights that have no prediction yet.",
    )
    p.add_argument(
        "--since",
        type=date.fromisoformat,
        default=None,
        help="Only fights on events on/after this date (default: today, UTC).",
    )
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    settings = get_settings()
    init_observability(settings)
    since: date = args.since or datetime.now(UTC).date()

    try:
        model, metadata = _load_model(settings)
        counts = predict_missing(get_db(), model, metadata, since)
    except Exception as exc:
        log.error("predict_upcoming_failed", error=repr(exc))
        return 1

    log.info(
        "predict_upcoming_complete",
        since=since.isoformat(),
        model_version=metadata.get("model_version"),
        **counts,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
