"""Tests for ml_service.predict_upcoming (the scheduled predictor)."""

from __future__ import annotations

from datetime import date
from typing import Any
from unittest.mock import MagicMock, patch
from uuid import UUID

from ml_service.predict_upcoming import (
    main,
    predict_missing,
    predicted_fight_ids,
    upcoming_scheduled_fight_ids,
)

A, B, C = (
    "11111111-1111-1111-1111-111111111111",
    "22222222-2222-2222-2222-222222222222",
    "33333333-3333-3333-3333-333333333333",
)
META = {"model_version": "predictor-test", "feature_list": ["f"]}


class FakeDb:
    """Just enough of the supabase client for the two queries the module makes."""

    def __init__(self, fights: list[str], predicted: set[str]) -> None:
        self.fights = fights
        self.predicted = predicted
        self.calls: list[tuple[str, str, Any]] = []

    def table(self, name: str) -> Any:
        db = self
        query: dict[str, Any] = {"name": name, "filters": []}

        class Q:
            def select(self, *a: Any) -> Q:
                return self

            def eq(self, col: str, val: Any) -> Q:
                query["filters"].append((col, val))
                db.calls.append((name, col, val))
                return self

            def gte(self, col: str, val: Any) -> Q:
                query["filters"].append((col, val))
                db.calls.append((name, col, val))
                return self

            def execute(self) -> Any:
                res = MagicMock()
                if name == "fights":
                    res.data = [{"id": f} for f in db.fights]
                else:
                    res.data = [{"fight_id": f} for f in db.predicted]
                return res

        return Q()


def test_queries_filter_on_status_date_and_model_version() -> None:
    db = FakeDb([A], {B})
    assert upcoming_scheduled_fight_ids(db, date(2026, 12, 16)) == [A]  # type: ignore[arg-type]
    assert predicted_fight_ids(db, "predictor-test") == {B}  # type: ignore[arg-type]
    assert ("fights", "status", "scheduled") in db.calls
    assert ("fights", "events.event_date", "2026-12-16") in db.calls
    assert ("predictions", "model_version", "predictor-test") in db.calls


def test_predict_missing_only_attempts_fights_without_a_prediction() -> None:
    db = FakeDb([A, B, C], {B})
    seen: list[UUID] = []

    def fake_store(fight_id: UUID, model: Any, metadata: Any) -> None:
        seen.append(fight_id)
        if str(fight_id) == A:  # A is predicted; C is skipped (insufficient history)
            db.predicted.add(A)

    with patch(
        "ml_service.predict_upcoming._generate_and_store_prediction", fake_store
    ):
        counts = predict_missing(db, object(), META, date(2026, 12, 16))  # type: ignore[arg-type]

    assert sorted(str(f) for f in seen) == sorted([A, C])  # B already has one
    assert counts == {
        "upcoming": 3,
        "already_predicted": 1,
        "attempted": 2,
        "stored": 1,
        "skipped": 1,
    }


def test_predict_missing_is_a_noop_when_everything_is_predicted() -> None:
    db = FakeDb([A, B], {A, B})
    with patch("ml_service.predict_upcoming._generate_and_store_prediction") as store:
        counts = predict_missing(db, object(), META, date(2026, 12, 16))  # type: ignore[arg-type]
    store.assert_not_called()
    assert counts["attempted"] == 0 and counts["already_predicted"] == 2


def _patched_main(**overrides: Any) -> int:
    settings = MagicMock()
    with (
        patch("ml_service.predict_upcoming.get_settings", return_value=settings),
        patch("ml_service.predict_upcoming.init_observability"),
        patch("ml_service.predict_upcoming.get_db", return_value=MagicMock()),
        patch(
            "ml_service.predict_upcoming._load_model",
            **overrides.get("load", {"return_value": (object(), META)}),
        ),
        patch(
            "ml_service.predict_upcoming.predict_missing",
            **overrides.get("predict", {"return_value": {"stored": 0}}),
        ),
    ):
        return main(["--since", "2026-12-16"])


def test_main_returns_zero_on_success() -> None:
    assert _patched_main() == 0


def test_main_returns_one_when_the_model_cannot_be_loaded() -> None:
    assert _patched_main(load={"side_effect": RuntimeError("no artifact")}) == 1


def test_main_returns_one_when_fights_cannot_be_read() -> None:
    assert _patched_main(predict={"side_effect": RuntimeError("db down")}) == 1
