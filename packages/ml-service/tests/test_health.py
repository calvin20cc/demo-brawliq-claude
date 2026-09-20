"""Tests for GET /health endpoint."""

from __future__ import annotations

from starlette.testclient import TestClient


def test_health_returns_200(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200


def test_health_response_body(client: TestClient) -> None:
    response = client.get("/health")
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "ml-service"


def test_health_response_has_request_id_header(client: TestClient) -> None:
    response = client.get("/health")
    assert "x-request-id" in response.headers
    assert len(response.headers["x-request-id"]) > 0


def test_health_echoes_provided_request_id(client: TestClient) -> None:
    rid = "test-request-id-12345"
    response = client.get("/health", headers={"X-Request-ID": rid})
    assert response.headers["x-request-id"] == rid
