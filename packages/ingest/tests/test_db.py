"""Tests for the canonical upsert layer (IngestRepository) against a FakeDB."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from ingest import db as db_module
from ingest.db import IngestRepository
from ingest.elo import FighterRatingResult, RatingHistoryRow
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


# ── Elo ratings (Story 7.1) ───────────────────────────────────────────────────


def test_list_league_slugs_returns_every_league() -> None:
    repo, db = _repo()
    repo.resolve_league_id("ufc")
    db.tables["leagues"].append({"id": "x", "slug": "bellator", "name": "BELLATOR"})
    assert sorted(repo.list_league_slugs()) == ["bellator", "ufc"]


def test_load_completed_fights_only_returns_completed_fights_in_the_league() -> None:
    repo, db = _repo()
    db.tables["events"] = [
        {"id": "e1", "league_id": "L", "event_date": "2026-01-01T00:00:00+00:00"}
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
            "league_id": "L",
            "created_at": "2026-01-01T00:00:00+00:00",
        },
        {
            "id": "f2",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": None,
            "method": None,
            "weight_class": "Lightweight",
            "bout_order": 2,
            "status": "scheduled",  # not completed: excluded
            "league_id": "L",
            "created_at": "2026-01-02T00:00:00+00:00",
        },
        {
            "id": "f3",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 3,
            "status": "completed",
            "league_id": "OTHER-LEAGUE",  # different league: excluded
            "created_at": "2026-01-03T00:00:00+00:00",
        },
    ]

    fights = repo.load_completed_fights("L")

    assert [f.fight_id for f in fights] == ["f1"]
    assert fights[0].winner_id == "a"
    assert fights[0].event_date == datetime(2026, 1, 1, tzinfo=UTC)
    assert fights[0].created_at == datetime(2026, 1, 1, tzinfo=UTC)


def test_load_completed_fights_handles_a_missing_event_date() -> None:
    repo, db = _repo()
    db.tables["events"] = [{"id": "e1", "league_id": "L", "event_date": None}]
    db.tables["fights"] = [
        {
            "id": "f1",
            "event_id": "e1",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": None,
            "status": "completed",
            "league_id": "L",
            "created_at": "2026-01-01T00:00:00+00:00",
        }
    ]
    fights = repo.load_completed_fights("L")
    assert fights[0].event_date is None
    assert fights[0].bout_order is None


def test_load_completed_fights_pages_past_the_default_row_cap(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A plain `.select().execute()` silently truncates at PostgREST's default
    1000-row cap; this would have made AC2's "full recompute" quietly rate only
    a fraction of a large league (the real UFC league has 9,000+ completed
    fights). Shrink the page size so a small fixture still exercises the
    multi-page loop.
    """
    monkeypatch.setattr(db_module, "_PAGE_SIZE", 3)
    repo, db = _repo()
    n = 10  # more than 3x the shrunk page size, so at least one full page is hit
    db.tables["events"] = [
        {"id": f"e{i}", "league_id": "L", "event_date": "2026-01-01T00:00:00+00:00"}
        for i in range(n)
    ]
    db.tables["fights"] = [
        {
            "id": f"f{i}",
            "event_id": f"e{i}",
            "fighter_a_id": "a",
            "fighter_b_id": "b",
            "winner_id": "a",
            "method": "KO/TKO",
            "weight_class": "Lightweight",
            "bout_order": 1,
            "status": "completed",
            "league_id": "L",
            "created_at": "2026-01-01T00:00:00+00:00",
        }
        for i in range(n)
    ]

    fights = repo.load_completed_fights("L")

    assert len(fights) == n
    assert {f.fight_id for f in fights} == {f"f{i}" for i in range(n)}
    assert all(f.event_date is not None for f in fights)  # every event was found


def test_replace_ratings_calls_the_rpc_and_fake_persists_rows() -> None:
    repo, db = _repo()
    history = [
        RatingHistoryRow(
            fight_id="f1",
            fighter_id="a",
            rating_before=1500.0,
            rating_after=1516.0,
            k_factor=32.0,
            rated_at=datetime(2026, 1, 1, tzinfo=UTC),
            weight_class="Lightweight",
        ),
        RatingHistoryRow(
            fight_id="f1",
            fighter_id="b",
            rating_before=1500.0,
            rating_after=1484.0,
            k_factor=32.0,
            rated_at=datetime(2026, 1, 1, tzinfo=UTC),
            weight_class="Lightweight",
        ),
    ]
    ratings = [
        FighterRatingResult(
            fighter_id="a",
            rating=1516.0,
            rated_fights=1,
            last_fought_at=None,
            weight_class="Lightweight",
        ),
        FighterRatingResult(
            fighter_id="b",
            rating=1484.0,
            rated_fights=1,
            last_fought_at=None,
            weight_class="Lightweight",
        ),
    ]

    repo.replace_ratings(
        league_id="L", data_source="elo", history=history, ratings=ratings
    )

    assert len(db.tables["fighter_rating_history"]) == 2
    assert len(db.tables["fighter_ratings"]) == 2
    assert all(r["league_id"] == "L" for r in db.tables["fighter_ratings"])
    assert all(r["data_source"] == "elo" for r in db.tables["fighter_rating_history"])
    op = db.calls[-1]
    assert op[0] == "rpc" and op[1] == "replace_fighter_ratings"


def test_replace_ratings_replaces_rather_than_appends_on_rerun() -> None:
    repo, db = _repo()
    ratings_v1 = [
        FighterRatingResult(
            fighter_id="a",
            rating=1516.0,
            rated_fights=1,
            last_fought_at=None,
            weight_class="Lightweight",
        )
    ]
    repo.replace_ratings(
        league_id="L", data_source="elo", history=[], ratings=ratings_v1
    )
    repo.replace_ratings(
        league_id="L", data_source="elo", history=[], ratings=ratings_v1
    )
    assert len(db.tables["fighter_ratings"]) == 1
