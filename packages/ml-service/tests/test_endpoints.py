"""Endpoint tests for /v1/predict and /v1/calibration."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from unittest.mock import MagicMock, patch
from uuid import UUID

import pytest
from starlette.testclient import TestClient

FIGHT_ID = "11111111-1111-1111-1111-111111111111"
FIGHT_UUID = UUID(FIGHT_ID)

STORED_ROW = {
    "fight_id": FIGHT_ID,
    "prob_fighter_a": 0.62,
    "confidence_band": json.dumps({"low": 0.55, "high": 0.70}),
    "confident": True,
    "one_line": "Edge in striking accuracy",
    "model_version": "test-v0",
    "generated_at": "2026-01-01T00:00:00+00:00",
    "calibration_bucket": "Welterweight:men:0.6",
    "created_at": "2026-01-01T00:00:00+00:00",
}


# ── GET /v1/predict ───────────────────────────────────────────────────────────


def test_get_predict_200(client: TestClient) -> None:
    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = [STORED_ROW]

    with patch("ml_service.routers.predict.get_db", return_value=mock_db):
        response = client.get(f"/v1/predict?fight_id={FIGHT_ID}")

    assert response.status_code == 200
    body = response.json()
    assert body["fightId"] == FIGHT_ID
    assert body["probFighterA"] == pytest.approx(0.62)
    assert body["confidenceBand"] == {"low": 0.55, "high": 0.70}
    assert body["confident"] is True
    assert body["oneLine"] == "Edge in striking accuracy"
    assert body["modelVersion"] == "test-v0"
    assert body["calibrationBucket"] == "Welterweight:men:0.6"
    assert "X-Request-ID" in response.headers


def test_get_predict_404(client: TestClient) -> None:
    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = []

    with patch("ml_service.routers.predict.get_db", return_value=mock_db):
        response = client.get(f"/v1/predict?fight_id={FIGHT_ID}")

    assert response.status_code == 404
    body = response.json()
    assert body["status"] == 404
    assert "type" in body
    assert "title" in body
    assert "detail" in body


# ── POST /v1/predict ──────────────────────────────────────────────────────────


def _make_prediction_result() -> MagicMock:
    from ml_service.models.predictor import ConfidenceBand, FeatureContribution

    result = MagicMock()
    result.raw_probability = 0.63
    result.calibrated_probability = 0.62
    result.confidence_band = ConfidenceBand(low=0.55, high=0.70)
    result.top_contributions = [
        FeatureContribution(
            feature_name="fighter_a_minus_fighter_b_striking_accuracy",
            signed_contribution=0.15,
        )
    ]
    result.confident = True
    result.model_version = "test-v0"
    result.generated_at = datetime(2026, 1, 1, tzinfo=UTC)
    return result


def test_post_predict_201(client: TestClient) -> None:
    mock_db = MagicMock()
    pred_result = _make_prediction_result()

    with (
        patch("ml_service.routers.predict.predict", return_value=pred_result),
        patch(
            "ml_service.routers.predict._fetch_fight_row_for_bucket",
            return_value={"weight_class": "Welterweight"},
        ),
        patch("ml_service.routers.predict.get_db", return_value=mock_db),
    ):
        response = client.post("/v1/predict", json={"fightId": FIGHT_ID})

    assert response.status_code == 201
    body = response.json()
    assert body["fightId"] == FIGHT_ID
    assert body["probFighterA"] == pytest.approx(0.62)
    assert body["confident"] is True
    assert body["oneLine"] == "Edge in striking accuracy"
    assert body["modelVersion"] == "test-v0"
    # Verify UPSERT was called
    mock_db.table.return_value.upsert.assert_called_once()


def test_post_predict_422_insufficient_history(client: TestClient) -> None:
    from ml_service.models import InsufficientHistoryError

    with patch(
        "ml_service.routers.predict.predict",
        side_effect=InsufficientHistoryError("fighter has <3 prior fights"),
    ):
        response = client.post("/v1/predict", json={"fightId": FIGHT_ID})

    assert response.status_code == 422
    body = response.json()
    assert body["status"] == 422
    assert "insufficient-history" in body["type"]
    assert "type" in body
    assert "title" in body
    assert "detail" in body


# ── GET /v1/predict/matchup ───────────────────────────────────────────────────

FIGHTER_A_ID = "22222222-2222-2222-2222-222222222222"
FIGHTER_B_ID = "33333333-3333-3333-3333-333333333333"


def test_get_matchup_predict_200(client: TestClient) -> None:
    mock_db = MagicMock()
    pred_result = _make_prediction_result()

    with (
        patch("ml_service.routers.predict.predict_matchup", return_value=pred_result),
        patch(
            "ml_service.routers.predict.resolve_matchup_weight_class",
            return_value="Welterweight",
        ),
        patch("ml_service.routers.predict.get_db", return_value=mock_db),
    ):
        response = client.get(
            f"/v1/predict/matchup?fighter_a_id={FIGHTER_A_ID}&fighter_b_id={FIGHTER_B_ID}"
        )

    assert response.status_code == 200
    body = response.json()
    assert "fightId" not in body
    assert body["probFighterA"] == pytest.approx(0.62)
    assert body["confident"] is True
    assert body["oneLine"] == "Edge in striking accuracy"
    assert body["modelVersion"] == "test-v0"
    assert body["calibrationBucket"] == "Welterweight:men:0.6"
    # Never writes to the predictions table — a hypothetical pairing isn't a
    # tracked forecast.
    mock_db.table.return_value.upsert.assert_not_called()


def test_get_matchup_predict_400_same_fighter(client: TestClient) -> None:
    response = client.get(
        f"/v1/predict/matchup?fighter_a_id={FIGHTER_A_ID}&fighter_b_id={FIGHTER_A_ID}"
    )
    assert response.status_code == 400


def test_get_matchup_predict_422_insufficient_history(client: TestClient) -> None:
    from ml_service.models import InsufficientHistoryError

    with patch(
        "ml_service.routers.predict.predict_matchup",
        side_effect=InsufficientHistoryError("fighter has <3 prior fights"),
    ):
        response = client.get(
            f"/v1/predict/matchup?fighter_a_id={FIGHTER_A_ID}&fighter_b_id={FIGHTER_B_ID}"
        )

    assert response.status_code == 422
    body = response.json()
    assert body["status"] == 422
    assert "insufficient-history" in body["type"]


# ── GET /v1/calibration ───────────────────────────────────────────────────────


CALIBRATION_ROWS = [
    {
        "bin_min": 0.5,
        "bin_max": 0.6,
        "predicted_mean": 0.55,
        "realized_rate": 0.53,
        "sample_size": 42,
    },
    {
        "bin_min": 0.6,
        "bin_max": 0.7,
        "predicted_mean": 0.65,
        "realized_rate": 0.64,
        "sample_size": 38,
    },
]


def test_get_calibration_200(client: TestClient) -> None:
    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.eq.return_value.order.return_value.execute.return_value.data
    ) = CALIBRATION_ROWS

    with patch("ml_service.routers.calibration.get_db", return_value=mock_db):
        response = client.get("/v1/calibration?weight_class=Welterweight&gender=men")

    assert response.status_code == 200
    body = response.json()
    assert body["weightClass"] == "Welterweight"
    assert body["gender"] == "men"
    assert body["modelVersion"] == "test-v0"
    assert len(body["buckets"]) == 2
    assert body["buckets"][0]["binMin"] == pytest.approx(0.5)
    assert body["buckets"][0]["sampleSize"] == 42


# ── Auth tests ────────────────────────────────────────────────────────────────


def test_auth_missing_key_returns_401(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("ML_SERVICE_API_KEY", "secret-key")
    get_settings.cache_clear()

    response = client.get(f"/v1/predict?fight_id={FIGHT_ID}")
    assert response.status_code == 401
    body = response.json()
    assert body["status"] == 401


def test_auth_wrong_key_returns_401(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("ML_SERVICE_API_KEY", "secret-key")
    get_settings.cache_clear()

    response = client.get(
        f"/v1/predict?fight_id={FIGHT_ID}",
        headers={"Authorization": "Bearer wrong-key"},
    )
    assert response.status_code == 401


def test_auth_correct_key_passes(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from ml_service.config import get_settings

    monkeypatch.setenv("ML_SERVICE_API_KEY", "secret-key")
    get_settings.cache_clear()

    mock_db = MagicMock()
    (
        mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value.data
    ) = [STORED_ROW]

    with patch("ml_service.routers.predict.get_db", return_value=mock_db):
        response = client.get(
            f"/v1/predict?fight_id={FIGHT_ID}",
            headers={"Authorization": "Bearer secret-key"},
        )

    assert response.status_code == 200
