"""Tests for the canonical upsert layer (IngestRepository) against a FakeDB."""

from __future__ import annotations

from ingest.db import IngestRepository
from ingest.models import ParsedEvent, ParsedFighter, ParsedRound
from tests.conftest import FakeDB


def _repo() -> tuple[IngestRepository, FakeDB]:
    db = FakeDB()
    return IngestRepository(db), db


def test_resolve_league_creates_then_caches() -> None:
    repo, db = _repo()
    league_id = repo.resolve_league_id("ufc")
    assert league_id
    assert db.tables["leagues"][0]["slug"] == "ufc"
    # second call is cached: no new league row
    assert repo.resolve_league_id("ufc") == league_id
    assert len(db.tables["leagues"]) == 1


def test_resolve_league_uses_existing_row() -> None:
    repo, db = _repo()
    db.tables["leagues"] = [{"id": "fixed-id", "slug": "ufc", "name": "UFC"}]
    assert repo.resolve_league_id("ufc") == "fixed-id"


def test_ingest_run_lifecycle() -> None:
    repo, db = _repo()
    run_id = repo.start_run("ufcstats")
    assert db.tables["ingest_runs"][0]["status"] == "running"
    repo.finish_run(run_id, status="success", records_processed=42)
    row = db.tables["ingest_runs"][0]
    assert row["status"] == "success"
    assert row["records_processed"] == 42
    assert row["finished_at"] is not None


def test_upsert_fighter_stamps_provenance_and_natural_key() -> None:
    repo, db = _repo()
    parsed = ParsedFighter(
        source_uid="x", slug="ilia-topuria", full_name="Ilia Topuria"
    )
    fighter_id = repo.upsert_fighter(parsed, league_id="L", data_source="ufcstats")
    row = db.tables["fighters"][0]
    assert row["id"] == fighter_id
    assert row["data_source"] == "ufcstats"
    assert row["league_id"] == "L"
    assert "updated_at" not in row  # trigger-managed, never set by the worker
    # the upsert targeted the (league_id, slug) natural key
    op = db.calls[-1]
    assert op[0] == "upsert" and op[3] == "league_id,slug"


def test_upsert_fighter_is_idempotent_on_natural_key() -> None:
    repo, db = _repo()
    parsed = ParsedFighter(
        source_uid="x", slug="ilia-topuria", full_name="Ilia Topuria"
    )
    first = repo.upsert_fighter(parsed, league_id="L", data_source="ufcstats")
    second = repo.upsert_fighter(parsed, league_id="L", data_source="ufcstats")
    assert first == second
    assert len(db.tables["fighters"]) == 1


def test_upsert_event_serializes_date() -> None:
    repo, db = _repo()
    parsed = ParsedEvent(slug="ufc-300", name="UFC 300")
    repo.upsert_event(parsed, league_id="L", data_source="ufcstats")
    assert db.tables["events"][0]["event_date"] is None
    assert db.calls[-1][3] == "league_id,slug"


def test_upsert_rounds_targets_round_natural_key() -> None:
    repo, db = _repo()
    rounds = [
        ("fighter-a", ParsedRound(fighter_uid="x", round_number=1, knockdowns=0)),
        ("fighter-b", ParsedRound(fighter_uid="y", round_number=1, knockdowns=1)),
    ]
    written = repo.upsert_rounds(
        rounds, fight_id="F", league_id="L", data_source="ufcstats"
    )
    assert written == 2
    assert db.calls[-1][3] == "fight_id,fighter_id,round_number"
    assert all(r["data_source"] == "ufcstats" for r in db.tables["rounds"])
    assert {r["fighter_id"] for r in db.tables["rounds"]} == {"fighter-a", "fighter-b"}


def test_upsert_rounds_empty_is_noop() -> None:
    repo, db = _repo()
    assert (
        repo.upsert_rounds([], fight_id="F", league_id="L", data_source="ufcstats") == 0
    )
    assert "rounds" not in db.tables
