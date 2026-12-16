"""Tests for the CLI run pipeline and UFCStatsSource end-to-end (AC#1–#5)."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date

import httpx
import pytest
from pytest_httpx import HTTPXMock

from ingest import run
from ingest.config import get_settings
from ingest.db import IngestRepository
from ingest.parsers.ufcstats import parse_event, uid_from_url
from ingest.sources import FetchTarget, RateLimiter, build_http_client
from ingest.sources.ufcstats import UFCStatsSource
from tests.conftest import FakeDB, FakeStorage, fixture


def _route(request: httpx.Request) -> httpx.Response:
    """Serve archived fixtures by URL type (fighters get a unique synthetic page)."""
    url = str(request.url)
    if "fight-details" in url:
        return httpx.Response(200, text=fixture("fight_detail.html"))
    if "fighter-details" in url:
        uid = uid_from_url(url)
        body = (
            "<html><span class='b-content__title-highlight'>"
            f"Fighter {uid}</span></html>"
        )
        return httpx.Response(200, text=body)
    if "event-details" in url:
        return httpx.Response(200, text=fixture("event_detail.html"))
    if "events/completed" in url:
        return httpx.Response(200, text=fixture("events_list.html"))
    return httpx.Response(404)


def _ufcstats_source(client: httpx.Client) -> UFCStatsSource:
    return UFCStatsSource(
        http_client=client,
        storage_client=FakeStorage(),
        bucket="raw-scrapes",
        rate_limiter=RateLimiter(1_000_000),  # no real throttling in tests
    )


# ── CLI surface (unchanged from 1.6) ─────────────────────────────────────────


def test_help_exits_zero(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as exc:
        run.main(["--help"])
    assert exc.value.code == 0
    assert "ingest.run" in capsys.readouterr().out


def test_unknown_source_is_rejected() -> None:
    with pytest.raises(SystemExit) as exc:
        run.main(["--source", "does-not-exist"])
    assert exc.value.code != 0


def test_missing_env_fails_fast(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in ("SUPABASE_URL", "SUPABASE_SECRET_KEY", "BRAWLIQ_ENV"):
        monkeypatch.delenv(key, raising=False)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        run.main(["--source", "example"])
    get_settings.cache_clear()


# ── --since-days window resolution (deterministic; clock injected) ────────────


def test_since_days_resolves_to_n_days_before_today() -> None:
    today = date(2026, 6, 13)
    assert run._resolve_since(None, 7, today) == date(2026, 6, 6)


def test_since_explicit_is_used_verbatim() -> None:
    today = date(2026, 6, 13)
    assert run._resolve_since(date(2024, 1, 1), None, today) == date(2024, 1, 1)


def test_no_window_defaults_to_date_min() -> None:
    assert run._resolve_since(None, None, date(2026, 6, 13)) == date.min


def test_since_and_since_days_are_mutually_exclusive() -> None:
    with pytest.raises(SystemExit) as exc:
        run.main(["--source", "ufcstats", "--since", "2024-01-01", "--since-days", "7"])
    assert exc.value.code != 0


def test_since_days_rejects_nonpositive() -> None:
    with pytest.raises(SystemExit) as exc:
        run.main(["--source", "ufcstats", "--since-days", "0"])
    assert exc.value.code != 0


# ── UFCStatsSource.process end-to-end (against real fixtures) ─────────────────


def test_ufcstats_process_upserts_full_hierarchy(httpx_mock: HTTPXMock) -> None:
    httpx_mock.add_callback(_route, is_reusable=True)
    db = FakeDB()
    repo = IngestRepository(db)
    expected_bouts = len(parse_event(fixture("event_detail.html"))[1])

    client = build_http_client("UA")
    try:
        source = _ufcstats_source(client)
        records = source.process(
            FetchTarget("http://ufcstats.com/event-details/abc", kind="event"), repo
        )
    finally:
        client.close()

    assert records > 0
    assert len(db.tables["events"]) == 1
    assert len(db.tables["fights"]) == expected_bouts
    assert len(db.tables["fighters"]) >= 2
    assert db.tables.get("rounds")  # the bout matching the fight fixture has rounds

    league_id = repo.resolve_league_id("ufc")
    for table in ("events", "fighters", "fights", "rounds"):
        for row in db.tables[table]:
            assert row["data_source"] == "ufcstats"
            assert row["league_id"] == league_id
            assert "updated_at" not in row  # trigger-managed

    # canonical A/B ordering: fighter_a's slug sorts before fighter_b's, every fight
    slug_by_id = {f["id"]: f["slug"] for f in db.tables["fighters"]}
    for fight in db.tables["fights"]:
        assert slug_by_id[fight["fighter_a_id"]] < slug_by_id[fight["fighter_b_id"]]


# ── Run lifecycle (ingest_runs + resilience) ─────────────────────────────────


def test_run_ufcstats_records_successful_run(
    ingest_env: None, httpx_mock: HTTPXMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("INGEST_RATE_LIMIT_RPS", "1000000")
    get_settings.cache_clear()
    httpx_mock.add_callback(_route, is_reusable=True)
    db = FakeDB()
    monkeypatch.setattr(run, "get_db", lambda: db)

    # --since bounds discovery to the single most-recent fixture event.
    exit_code = run.main(["--source", "ufcstats", "--since", "2026-06-06"])

    assert exit_code == 0
    assert len(db.tables["ingest_runs"]) == 1
    run_row = db.tables["ingest_runs"][0]
    assert run_row["status"] == "success"
    assert run_row["records_processed"] > 0
    assert run_row["finished_at"] is not None
    assert db.tables["events"]  # at least one event ingested
    get_settings.cache_clear()


def test_run_skips_failing_target_without_aborting(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    class FlakySource(UFCStatsSource):
        source_name = "flaky"

        def discover(self, since: date) -> Iterable[FetchTarget]:
            return [FetchTarget("http://x/1", kind="event")]

        def process(self, target: FetchTarget, repo: IngestRepository) -> int:
            raise ValueError("boom")

    db = FakeDB()
    monkeypatch.setattr(run, "get_db", lambda: db)
    monkeypatch.setitem(run.SOURCES, "flaky", FlakySource)

    exit_code = run.main(["--source", "flaky"])

    # one bad target is logged + skipped; run finalizes (finish_run called),
    # but status is "failed" when 0 records were written (all-targets-fail guard).
    assert exit_code == 1
    run_row = db.tables["ingest_runs"][0]
    assert run_row["status"] == "failed"
    assert run_row["records_processed"] == 0
    assert run_row["finished_at"] is not None


def test_run_finalizes_failed_on_systemic_error(
    ingest_env: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    class BrokenSource(UFCStatsSource):
        source_name = "broken"

        def discover(self, since: date) -> Iterable[FetchTarget]:
            raise RuntimeError("discovery exploded")

    db = FakeDB()
    monkeypatch.setattr(run, "get_db", lambda: db)
    monkeypatch.setitem(run.SOURCES, "broken", BrokenSource)

    exit_code = run.main(["--source", "broken"])

    assert exit_code == 1
    run_row = db.tables["ingest_runs"][0]
    assert run_row["status"] == "failed"
    assert run_row["error"] is not None


# ── cancelling fights that dropped off an event card (regression) ─────────────
# Ingest only ever added/updated fights, so a fight announced and then scrapped or
# replaced stayed 'scheduled' forever (46 stale fights in production). After a
# fully-parsed event page, fights we still hold as scheduled that the page no longer
# lists are cancelled.


def _process_event(db: FakeDB, httpx_mock: HTTPXMock) -> str:
    httpx_mock.add_callback(_route, is_reusable=True)
    repo = IngestRepository(db)
    client = build_http_client("UA")
    try:
        _ufcstats_source(client).process(
            FetchTarget("http://ufcstats.com/event-details/abc", kind="event"), repo
        )
    finally:
        client.close()
    return str(db.tables["events"][0]["id"])


def _stale_fight(event_id: str, n: int) -> dict[str, object]:
    return {
        "id": f"stale-{n}",
        "event_id": event_id,
        "fighter_a_id": f"ghost-a-{n}",
        "fighter_b_id": f"ghost-b-{n}",
        "status": "scheduled",
    }


def test_fights_no_longer_on_the_card_are_cancelled(httpx_mock: HTTPXMock) -> None:
    db = FakeDB()
    event_id = _process_event(db, httpx_mock)
    listed = {f["id"]: f["status"] for f in db.tables["fights"]}
    db.tables["fights"].append(_stale_fight(event_id, 1))

    _process_event(db, httpx_mock)  # second pass: page unchanged, one fight dropped off

    by_id = {f["id"]: f["status"] for f in db.tables["fights"]}
    assert by_id["stale-1"] == "cancelled"
    for fight_id, status in listed.items():  # everything the page lists is untouched
        assert by_id[fight_id] == status


def test_cancellation_is_skipped_when_the_page_looks_truncated(
    httpx_mock: HTTPXMock,
) -> None:
    db = FakeDB()
    event_id = _process_event(db, httpx_mock)
    listed_count = len(db.tables["fights"])
    # More vanished fights than the page still lists: far more likely a broken page.
    for n in range(listed_count + 1):
        db.tables["fights"].append(_stale_fight(event_id, n))

    _process_event(db, httpx_mock)

    assert all(
        f["status"] == "scheduled"
        for f in db.tables["fights"]
        if str(f["id"]).startswith("stale-")
    )


def test_nothing_is_cancelled_when_a_bout_fails_to_parse(
    httpx_mock: HTTPXMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    db = FakeDB()
    event_id = _process_event(db, httpx_mock)
    db.tables["fights"].append(_stale_fight(event_id, 1))

    original = UFCStatsSource._process_bout
    calls = {"n": 0}

    def flaky(self: UFCStatsSource, *args: object, **kwargs: object) -> tuple[int, str]:
        calls["n"] += 1
        if calls["n"] == 1:
            raise ValueError("malformed bout")
        return original(self, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(UFCStatsSource, "_process_bout", flaky)
    _process_event(db, httpx_mock)

    stale = next(f for f in db.tables["fights"] if f["id"] == "stale-1")
    assert (
        stale["status"] == "scheduled"
    )  # an incomplete read must never cancel a fight
