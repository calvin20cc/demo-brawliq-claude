"""POST /webhooks/fights — Supabase fights INSERT/UPDATE webhook listener.

Handles two concerns: (1) queues prediction generation for any fights change
(unconditional on status, unchanged since Story 4.5), and (2) when a fight's
status is "completed", UPSERTs prediction_outcomes with the actual winner.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from datetime import UTC, datetime
from typing import Any, cast
from uuid import UUID

import structlog
from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.models import InsufficientHistoryError, compute_bin_min, predict
from ml_service.services.revalidator import revalidate_predictions

log = structlog.get_logger(__name__)
router = APIRouter()


# ── Shared prediction helper ──────────────────────────────────────────────────


def _generate_and_store_prediction(
    fight_id: UUID,
    model: Any,
    metadata: dict[str, Any],
) -> None:
    """Predict, upsert, and revalidate. Safe to call multiple times (idempotent)."""
    log_ctx = log.bind(fight_id=str(fight_id))
    try:
        result = predict(fight_id, model=model, metadata=metadata)
    except InsufficientHistoryError as exc:
        log_ctx.warning("prediction_skipped_insufficient_history", reason=str(exc))
        return
    except Exception as exc:
        log_ctx.error("prediction_failed", error=repr(exc))
        return

    try:
        # Derive calibration_bucket
        db = get_db()
        fight_row_result = (
            db.table("fights")
            .select("weight_class")
            .eq("id", str(fight_id))
            .maybe_single()
            .execute()
        )
        fight_data = cast(
            dict[str, Any] | None,
            fight_row_result.data if fight_row_result else None,
        )
        weight_class = str((fight_data or {}).get("weight_class") or "")
        gender = "women" if "Women's" in weight_class else "men"
        bin_min = compute_bin_min(min(result.raw_probability, 0.9))
        calibration_bucket = f"{weight_class}:{gender}:{bin_min:.1f}"

        band = {"low": result.confidence_band.low, "high": result.confidence_band.high}

        # Derive one_line from top SHAP contribution
        one_line: str | None = None
        if result.top_contributions:
            top = result.top_contributions[0]
            direction = "Edge" if top.signed_contribution > 0 else "Deficit"
            readable = top.feature_name.replace(
                "fighter_a_minus_fighter_b_", ""
            ).replace("_", " ")
            one_line = f"{direction} in {readable}"

        db.table("predictions").upsert(
            {
                "fight_id": str(fight_id),
                "prob_fighter_a": result.calibrated_probability,
                "confidence_band": json.dumps(band),
                "confident": result.confident,
                "one_line": one_line,
                "model_version": result.model_version,
                "generated_at": result.generated_at.isoformat(),
                "calibration_bucket": calibration_bucket,
            },
            on_conflict="fight_id,model_version",
        ).execute()

        log_ctx.info("prediction_stored", model_version=result.model_version)
        revalidate_predictions(str(fight_id), result.model_version)
    except Exception as exc:
        log_ctx.error("prediction_store_failed", error=repr(exc))


def _store_prediction_outcome(fight_id: UUID, record: dict[str, Any]) -> None:
    """UPSERT prediction_outcomes when a fight's result lands.

    Idempotent: `completed_at` is stamped only the first time this fight's
    outcome is recorded. A later redundant call (a duplicate webhook delivery,
    or a correction to winner_id/method that leaves status "completed") only
    updates actual_winner_id — it does not restamp completed_at to "now",
    which would otherwise silently lose the true completion time.
    """
    log_ctx = log.bind(fight_id=str(fight_id))
    try:
        db = get_db()
        existing = (
            db.table("prediction_outcomes")
            .select("fight_id")
            .eq("fight_id", str(fight_id))
            .maybe_single()
            .execute()
        )
        payload: dict[str, Any] = {
            "fight_id": str(fight_id),
            "actual_winner_id": record.get("winner_id"),
        }
        if not (existing and existing.data):
            payload["completed_at"] = datetime.now(UTC).isoformat()
        db.table("prediction_outcomes").upsert(
            payload, on_conflict="fight_id"
        ).execute()
        log_ctx.info("prediction_outcome_stored")
        revalidate_predictions(str(fight_id), "outcome")
    except Exception as exc:
        log_ctx.error("prediction_outcome_store_failed", error=repr(exc))


# ── HMAC validation ───────────────────────────────────────────────────────────


def _verify_hmac(raw_body: str, auth_header: str | None, secret: str) -> bool:
    if not auth_header:
        return False
    parts = auth_header.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return False
    token_parts = parts[1].split(".", 1)
    if len(token_parts) != 2:
        return False
    ts_str, sig = token_parts
    try:
        ts = int(ts_str)
    except ValueError:
        return False
    if abs(time.time() - ts) > 60:
        return False
    expected = hmac.new(
        secret.encode(),
        f"{ts_str}.{raw_body}".encode(),
        hashlib.sha256,
    ).hexdigest()
    try:
        return secrets.compare_digest(sig, expected)
    except Exception:
        return False


# ── Webhook payload schema ────────────────────────────────────────────────────


class FightsWebhookPayload(BaseModel):
    """Supabase database webhook payload shape for INSERT events."""

    type: str
    table: str
    record: dict[str, Any]
    schema_: str = Field(default="public", alias="schema")
    old_record: dict[str, Any] | None = None

    model_config = {"populate_by_name": True}


# ── Endpoint ──────────────────────────────────────────────────────────────────


@router.post(
    "/webhooks/fights",
    status_code=202,
    tags=["webhooks"],
)
async def fights_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
) -> JSONResponse:
    try:
        raw_body = (await request.body()).decode()
    except UnicodeDecodeError:
        return JSONResponse(
            status_code=400,
            content={
                "type": "https://brawliq.com/errors/validation",
                "title": "Bad Request",
                "status": 400,
                "detail": "Request body is not valid UTF-8.",
            },
        )
    settings = get_settings()

    if settings.webhook_secret is not None:
        auth = request.headers.get("Authorization")
        if not _verify_hmac(raw_body, auth, settings.webhook_secret):
            return JSONResponse(
                status_code=401,
                content={
                    "type": "https://brawliq.com/errors/http-401",
                    "title": "Unauthorized",
                    "status": 401,
                    "detail": "Invalid or expired webhook signature.",
                },
            )

    try:
        payload = FightsWebhookPayload.model_validate_json(raw_body)
    except Exception as exc:
        return JSONResponse(
            status_code=400,
            content={
                "type": "https://brawliq.com/errors/validation",
                "title": "Bad Request",
                "status": 400,
                "detail": f"Invalid webhook payload: {exc}",
            },
        )

    if payload.table != "fights" or payload.type not in ("INSERT", "UPDATE"):
        return JSONResponse(
            status_code=202,
            content={"queued": False, "reason": "not_a_fights_change"},
        )

    fight_id_str = payload.record.get("id")
    if not fight_id_str:
        return JSONResponse(
            status_code=202,
            content={"queued": False, "reason": "no_fight_id"},
        )

    try:
        fight_id = UUID(str(fight_id_str))
    except ValueError:
        return JSONResponse(
            status_code=202,
            content={"queued": False, "reason": "invalid_uuid"},
        )

    background_tasks.add_task(
        _generate_and_store_prediction,
        fight_id=fight_id,
        model=request.app.state.model,
        metadata=request.app.state.model_metadata,
    )

    if payload.record.get("status") == "completed":
        background_tasks.add_task(
            _store_prediction_outcome,
            fight_id=fight_id,
            record=payload.record,
        )

    log.info("webhook_fight_queued", fight_id=str(fight_id))
    return JSONResponse(
        status_code=202,
        content={"queued": True, "fightId": str(fight_id)},
    )
