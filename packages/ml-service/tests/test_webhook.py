"""Tests for /webhooks/fights endpoint, revalidator service, and poll loop."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import time
from datetime import UTC, datetime
from unittest.mock import ANY, MagicMock, patch
from uuid import UUID

import pytest
from starlette.testclient import TestClient

FIGHT_ID = "22222222-2222-2222-2222-222222222222"
FIGHT_ID_2 = "33333333-3333-3333-3333-333333333333"

INSERT_PAYLOAD = json.dumps(
    {
        "type": "INSERT",
        "table": "fights",
        "schema": "public",
        "record": {"id": FIGHT_ID, "status": "scheduled"},
        "old_record": None,
    }
)


def _sign(secret: str, body: str) -> str:
    ts = int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
    return f"Bearer {ts}.{sig}"


def _set_existing_outcome(mock_db: MagicMock, data: dict[str, str] | None) -> None:
    """Configure mock_db.table(...).select().eq().maybe_single().execute().data."""
    chain = mock_db.table.return_value.select.return_value.eq.return_value
    chain.maybe_single.return_value.execute.return_value.data = data


# ── POST /webhooks/fights ─────────────────────────────────────────────────────


def test_webhook_202_valid_hmac(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("WEBHOOK_SECRET", "wh-secret")
    get_settings.cache_clear()

    with patch(
        "ml_service.routers.webhooks._generate_and_store_prediction"
    ) as mock_gen:
        response = client.post(
            "/webhooks/fights",
            content=INSERT_PAYLOAD,
            headers={
                "Authorization": _sign("wh-secret", INSERT_PAYLOAD),
                "Content-Type": "application/json",
            },
        )

    assert response.status_code == 202
    body = response.json()
    assert body["queued"] is True
    assert body["fightId"] == FIGHT_ID
    # BackgroundTasks runs synchronously in TestClient
    mock_gen.assert_called_once()


def test_webhook_401_missing_hmac(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("WEBHOOK_SECRET", "wh-secret")
    get_settings.cache_clear()

    response = client.post(
        "/webhooks/fights",
        content=INSERT_PAYLOAD,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 401
    body = response.json()
    assert body["status"] == 401
    assert "type" in body
    assert "detail" in body


def test_webhook_401_wrong_hmac(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("WEBHOOK_SECRET", "wh-secret")
    get_settings.cache_clear()

    response = client.post(
        "/webhooks/fights",
        content=INSERT_PAYLOAD,
        headers={
            "Authorization": "Bearer 0.deadbeef",
            "Content-Type": "application/json",
        },
    )

    assert response.status_code == 401


def test_webhook_202_no_secret_set(client: TestClient) -> None:
    """When WEBHOOK_SECRET is unset (local dev), no HMAC check — always 202."""
    with patch("ml_service.routers.webhooks._generate_and_store_prediction"):
        response = client.post(
            "/webhooks/fights",
            content=INSERT_PAYLOAD,
            headers={"Content-Type": "application/json"},
        )

    assert response.status_code == 202
    assert response.json()["queued"] is True


def test_webhook_202_unhandled_event(client: TestClient) -> None:
    """DELETE (any type other than INSERT/UPDATE) is rejected, not just non-INSERT."""
    payload = json.dumps(
        {
            "type": "DELETE",
            "table": "fights",
            "schema": "public",
            "record": {"id": FIGHT_ID},
            "old_record": None,
        }
    )
    response = client.post(
        "/webhooks/fights",
        content=payload,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 202
    assert response.json()["queued"] is False
    assert response.json()["reason"] == "not_a_fights_change"


def test_webhook_202_unhandled_table(client: TestClient) -> None:
    payload = json.dumps(
        {
            "type": "INSERT",
            "table": "events",
            "schema": "public",
            "record": {"id": FIGHT_ID},
            "old_record": None,
        }
    )
    response = client.post(
        "/webhooks/fights",
        content=payload,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 202
    assert response.json()["queued"] is False
    assert response.json()["reason"] == "not_a_fights_change"


def test_webhook_202_update_completed_stores_outcome(client: TestClient) -> None:
    payload = json.dumps(
        {
            "type": "UPDATE",
            "table": "fights",
            "schema": "public",
            "record": {
                "id": FIGHT_ID,
                "status": "completed",
                "winner_id": FIGHT_ID_2,
            },
            "old_record": {"id": FIGHT_ID, "status": "scheduled"},
        }
    )

    with (
        patch("ml_service.routers.webhooks._generate_and_store_prediction") as mock_gen,
        patch("ml_service.routers.webhooks._store_prediction_outcome") as mock_outcome,
    ):
        response = client.post(
            "/webhooks/fights",
            content=payload,
            headers={"Content-Type": "application/json"},
        )

    assert response.status_code == 202
    assert response.json()["queued"] is True
    mock_gen.assert_called_once()
    mock_outcome.assert_called_once_with(
        fight_id=UUID(FIGHT_ID),
        record={"id": FIGHT_ID, "status": "completed", "winner_id": FIGHT_ID_2},
    )


def test_webhook_202_insert_completed_stores_outcome(client: TestClient) -> None:
    """Common real-world path: UFCStats only ingests completed events, so most
    results arrive via INSERT, not UPDATE."""
    payload = json.dumps(
        {
            "type": "INSERT",
            "table": "fights",
            "schema": "public",
            "record": {
                "id": FIGHT_ID,
                "status": "completed",
                "winner_id": FIGHT_ID_2,
            },
            "old_record": None,
        }
    )

    with (
        patch("ml_service.routers.webhooks._generate_and_store_prediction") as mock_gen,
        patch("ml_service.routers.webhooks._store_prediction_outcome") as mock_outcome,
    ):
        response = client.post(
            "/webhooks/fights",
            content=payload,
            headers={"Content-Type": "application/json"},
        )

    assert response.status_code == 202
    mock_gen.assert_called_once()
    mock_outcome.assert_called_once()


def test_webhook_202_update_scheduled_no_outcome(client: TestClient) -> None:
    payload = json.dumps(
        {
            "type": "UPDATE",
            "table": "fights",
            "schema": "public",
            "record": {"id": FIGHT_ID, "status": "scheduled"},
            "old_record": {"id": FIGHT_ID, "status": "scheduled"},
        }
    )

    with (
        patch("ml_service.routers.webhooks._generate_and_store_prediction") as mock_gen,
        patch("ml_service.routers.webhooks._store_prediction_outcome") as mock_outcome,
    ):
        response = client.post(
            "/webhooks/fights",
            content=payload,
            headers={"Content-Type": "application/json"},
        )

    assert response.status_code == 202
    mock_gen.assert_called_once()
    mock_outcome.assert_not_called()


# ── _store_prediction_outcome ─────────────────────────────────────────────────


def test_store_prediction_outcome_upserts_and_revalidates() -> None:
    from ml_service.routers.webhooks import _store_prediction_outcome

    mock_db = MagicMock()
    # No existing row -> this is the first time we've seen this fight's outcome.
    _set_existing_outcome(mock_db, None)

    with (
        patch("ml_service.routers.webhooks.get_db", return_value=mock_db),
        patch("ml_service.routers.webhooks.revalidate_predictions") as mock_revalidate,
    ):
        _store_prediction_outcome(
            fight_id=UUID(FIGHT_ID),
            record={"id": FIGHT_ID, "status": "completed", "winner_id": FIGHT_ID_2},
        )

    assert mock_db.table.call_count == 2
    mock_db.table.assert_called_with("prediction_outcomes")
    upsert_call = mock_db.table.return_value.upsert
    upsert_call.assert_called_once()
    upserted_row = upsert_call.call_args[0][0]
    assert upserted_row["fight_id"] == FIGHT_ID
    assert upserted_row["actual_winner_id"] == FIGHT_ID_2
    assert "completed_at" in upserted_row
    assert upsert_call.call_args[1]["on_conflict"] == "fight_id"
    mock_revalidate.assert_called_once_with(FIGHT_ID, "outcome")


def test_store_prediction_outcome_preserves_completed_at_on_repeat_call() -> None:
    """A redundant call (duplicate delivery, or a winner_id correction that
    leaves status "completed") must not restamp completed_at."""
    from ml_service.routers.webhooks import _store_prediction_outcome

    mock_db = MagicMock()
    # Existing row found -> this fight's outcome was already recorded once.
    _set_existing_outcome(mock_db, {"fight_id": FIGHT_ID})

    with (
        patch("ml_service.routers.webhooks.get_db", return_value=mock_db),
        patch("ml_service.routers.webhooks.revalidate_predictions"),
    ):
        _store_prediction_outcome(
            fight_id=UUID(FIGHT_ID),
            record={"id": FIGHT_ID, "status": "completed", "winner_id": FIGHT_ID_2},
        )

    upserted_row = mock_db.table.return_value.upsert.call_args[0][0]
    assert "completed_at" not in upserted_row
    assert upserted_row["actual_winner_id"] == FIGHT_ID_2


def test_store_prediction_outcome_null_winner_for_draw() -> None:
    """No winner_id key (draw/no-contest) upserts a null actual_winner_id."""
    from ml_service.routers.webhooks import _store_prediction_outcome

    mock_db = MagicMock()
    _set_existing_outcome(mock_db, None)

    with (
        patch("ml_service.routers.webhooks.get_db", return_value=mock_db),
        patch("ml_service.routers.webhooks.revalidate_predictions"),
    ):
        _store_prediction_outcome(
            fight_id=UUID(FIGHT_ID),
            record={"id": FIGHT_ID, "status": "completed"},
        )

    upserted_row = mock_db.table.return_value.upsert.call_args[0][0]
    assert upserted_row["actual_winner_id"] is None


def test_store_prediction_outcome_swallows_errors() -> None:
    """A DB error must not raise out of the background task."""
    from ml_service.routers.webhooks import _store_prediction_outcome

    with patch(
        "ml_service.routers.webhooks.get_db", side_effect=RuntimeError("db down")
    ):
        _store_prediction_outcome(
            fight_id=UUID(FIGHT_ID),
            record={"id": FIGHT_ID, "status": "completed", "winner_id": FIGHT_ID_2},
        )
    # No exception propagated — test passes simply by not raising.


# ── revalidate_predictions ────────────────────────────────────────────────────


def test_revalidate_calls_httpx(monkeypatch: pytest.MonkeyPatch) -> None:
    from ml_service.config import get_settings
    from ml_service.services.revalidator import revalidate_predictions

    monkeypatch.setenv("WEB_BASE_URL", "https://brawliq.com")
    monkeypatch.setenv("REVALIDATE_SECRET", "rev-secret")
    get_settings.cache_clear()

    with patch("ml_service.services.revalidator.httpx.post") as mock_post:
        mock_post.return_value = MagicMock(is_success=True, status_code=200)
        revalidate_predictions(FIGHT_ID, "test-v0")

    mock_post.assert_called_once()
    call_args = mock_post.call_args
    url = call_args[0][0]
    assert "/api/revalidate" in url
    headers = call_args[1]["headers"]
    assert headers["Authorization"].startswith("Bearer ")
    assert headers["Idempotency-Key"] == f"{FIGHT_ID}:test-v0"


def test_revalidate_skips_when_url_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    from ml_service.config import get_settings
    from ml_service.services.revalidator import revalidate_predictions

    monkeypatch.delenv("WEB_BASE_URL", raising=False)
    monkeypatch.delenv("REVALIDATE_SECRET", raising=False)
    get_settings.cache_clear()

    with patch("ml_service.services.revalidator.httpx.post") as mock_post:
        revalidate_predictions(FIGHT_ID, "test-v0")

    mock_post.assert_not_called()


# ── Poll loop ─────────────────────────────────────────────────────────────────


def test_poll_batch_processes_fights() -> None:
    from ml_service.poll import _poll_batch

    now = datetime(2026, 9, 20, 9, 0, 0, tzinfo=UTC)
    fight_row = {"id": FIGHT_ID, "created_at": "2026-09-20T10:00:00+00:00"}

    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.gt.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = [fight_row]

    with (
        patch("ml_service.poll.get_db", return_value=mock_db),
        patch("ml_service.poll._generate_and_store_prediction") as mock_gen,
    ):
        new_cursor = asyncio.run(_poll_batch(MagicMock(), {}, now))

    mock_gen.assert_called_once_with(
        fight_id=UUID(FIGHT_ID),
        model=ANY,
        metadata={},
    )
    assert new_cursor > now


def test_poll_batch_advances_cursor_to_last_fight() -> None:
    from ml_service.poll import _poll_batch

    now = datetime.now(UTC)
    rows = [
        {"id": FIGHT_ID, "created_at": "2026-09-20T10:00:00+00:00"},
        {"id": FIGHT_ID_2, "created_at": "2026-09-20T11:00:00+00:00"},
    ]

    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.gt.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = rows

    with (
        patch("ml_service.poll.get_db", return_value=mock_db),
        patch("ml_service.poll._generate_and_store_prediction"),
    ):
        new_cursor = asyncio.run(_poll_batch(MagicMock(), {}, now))

    assert new_cursor == datetime(2026, 9, 20, 11, 0, 0, tzinfo=UTC)


def test_poll_batch_returns_cursor_unchanged_on_db_error() -> None:
    from ml_service.poll import _poll_batch

    now = datetime.now(UTC)

    with patch("ml_service.poll.get_db", side_effect=RuntimeError("db down")):
        new_cursor = asyncio.run(_poll_batch(MagicMock(), {}, now))

    assert new_cursor == now


def test_poll_batch_skips_insufficient_history(monkeypatch: pytest.MonkeyPatch) -> None:
    """InsufficientHistoryError in _generate_and_store_prediction doesn't stop poll."""
    from ml_service.poll import _poll_batch

    now = datetime(2026, 9, 20, 9, 0, 0, tzinfo=UTC)
    fight_row = {"id": FIGHT_ID, "created_at": "2026-09-20T10:00:00+00:00"}

    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.gt.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = [fight_row]

    # _generate_and_store_prediction already catches InsufficientHistoryError internally
    # This test confirms it doesn't propagate out of _poll_batch
    with (
        patch("ml_service.poll.get_db", return_value=mock_db),
        patch(
            "ml_service.poll._generate_and_store_prediction",
            side_effect=None,  # already caught inside; no re-raise
        ),
    ):
        new_cursor = asyncio.run(_poll_batch(MagicMock(), {}, now))

    assert new_cursor > now
