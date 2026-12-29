"""Tests for the ratings CLI pipeline (Story 7.1, AC4)."""

from __future__ import annotations

import pytest

from ingest import ratings
from ingest.config import get_settings
from ingest.db import IngestRepository
from tests.conftest import FakeDB


def _seed_one_completed_fight(db: FakeDB, *, league_slug: str = "ufc") -> None:
    repo = IngestRepository(db)
    league_id = repo.resolve_league_id(league_slug)
    db.tables["events"] = [
        {"id": "e1", "league_id": league_id, "event_date": "2026-01-01T00:00:00+00:00"}
    ]
    db.tables["fights"] = [
        {
            "id": "f1",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 1,
            "status": "completed",
            "league_id": league_id,
            "created_at": "2026-01-01T00:00:00+00:00",
        }
    ]


def test_help_exits_zero(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        ratings.main(["--help"])
    assert exc.value.code == 0
    assert "ingest.ratings" in capsys.readouterr().out


def test_missing_env_fails_fast(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "BRAWLIQ_ENV"):
        monkeypatch.delenv(key, raising=False)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        ratings.main([])
    get_settings.cache_clear()


def test_recomputes_and_persists_ratings_for_all_leagues(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)
    _seed_one_completed_fight(db)

    exit_code = ratings.main([])

    assert exit_code == 0
    assert len(db.tables["fighter_rating_history"]) == 2  # two fighters, one fight
    assert len(db.tables["fighter_ratings"]) == 2
    assert all(r["data_source"] == "elo" for r in db.tables["fighter_ratings"])


def test_league_flag_scopes_to_one_league(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)
    repo = IngestRepository(db)
    ufc_id = repo.resolve_league_id("ufc")
    other_id = repo.resolve_league_id("bellator")
    db.tables["events"] = [
        {"id": "e1", "league_id": ufc_id, "event_date": "2026-01-01T00:00:00+00:00"},
        {"id": "e2", "league_id": other_id, "event_date": "2026-01-01T00:00:00+00:00"},
    ]
    db.tables["fights"] = [
        {
            "id": "f1",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 1,
            "status": "completed",
            "league_id": ufc_id,
            "created_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": "f2",
            "event_id": "e2",
            "fighter_a_id": "c",
            "fighter_b_id": "d",
            "winner_id": "c",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 1,
            "status": "completed",
            "league_id": other_id,
            "created_at": "2026-01-01T00:00:00+00:00",
        },
    ]

    exit_code = ratings.main(["--league", "ufc"])

    assert exit_code == 0
    rated_fighters = {r["fighter_id"] for r in db.tables["fighter_ratings"]}
    assert rated_fighters == {"a", "b"}  # bellator's fighters were never touched


def test_no_completed_fights_is_a_harmless_success(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)
    IngestRepository(db).resolve_league_id("ufc")

    exit_code = ratings.main([])

    assert exit_code == 0
    assert "fighter_ratings" not in db.tables or db.tables["fighter_ratings"] == []


def test_a_failure_in_one_league_fails_the_run_and_reports_to_sentry(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)

    def _boom(self: IngestRepository, league_id: str) -> list[object]:
        raise RuntimeError("boom")

    monkeypatch.setattr(IngestRepository, "load_completed_fights", _boom)
    IngestRepository(db).resolve_league_id("ufc")

    captured: list[Exception] = []
    monkeypatch.setattr(
        "ingest.ratings.sentry_sdk.capture_exception", lambda exc: captured.append(exc)
    )

    exit_code = ratings.main([])

    assert exit_code == 1
    assert len(captured) == 1


def test_a_failure_in_one_league_does_not_skip_the_others(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)
    repo = IngestRepository(db)
    ufc_id = repo.resolve_league_id("ufc")
    bellator_id = repo.resolve_league_id("bellator")
    db.tables["events"] = [
        {
            "id": "e1",
            "league_id": bellator_id,
            "event_date": "2026-01-01T00:00:00+00:00",
        }
    ]
    db.tables["fights"] = [
        {
            "id": "f1",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 1,
            "status": "completed",
            "league_id": bellator_id,
            "created_at": "2026-01-01T00:00:00+00:00",
        }
    ]

    real_load = IngestRepository.load_completed_fights

    def _boom_for_ufc_only(self: IngestRepository, league_id: str) -> list[object]:
        if league_id == ufc_id:
            raise RuntimeError("boom")
        return real_load(self, league_id)

    monkeypatch.setattr(IngestRepository, "load_completed_fights", _boom_for_ufc_only)

    captured: list[Exception] = []
    monkeypatch.setattr(
        "ingest.ratings.sentry_sdk.capture_exception", lambda exc: captured.append(exc)
    )

    exit_code = ratings.main([])

    # ufc failed (reported), but bellator — processed after it alphabetically-unordered
    # league list — must still have been rated: one bad league isn't allowed to take
    # down the whole run.
    assert exit_code == 1
    assert len(captured) == 1
    rated_fighters = {r["fighter_id"] for r in db.tables["fighter_ratings"]}
    assert rated_fighters == {"a", "b"}


def test_rerun_is_idempotent_not_additive(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    monkeypatch.setattr(ratings, "get_db", lambda: db)
    _seed_one_completed_fight(db)

    ratings.main([])
    ratings.main([])

    assert len(db.tables["fighter_ratings"]) == 2  # not 4
    assert len(db.tables["fighter_rating_history"]) == 2
