"""CLI entrypoint: ``python -m ingest.ratings [--league <slug>]``.

Recomputes every league's Elo ratings from scratch (AC2's full recompute, never
an incremental update) via the pure engine in :mod:`ingest.elo`, then persists
them atomically per league through `IngestRepository.replace_ratings` (the
`replace_fighter_ratings` Postgres function, migration 0016).

A separate CLI and a separate cron job from `ingest.run` (Story 1.6-1.8), not a
step wired inside it: a ratings failure must never be confused with — or mark
failed — an ingest run (AC4). See `.github/workflows/cron-ratings-daily.yml`.
"""

from __future__ import annotations

import argparse
import time

import sentry_sdk

from .config import get_settings
from .db import IngestRepository, get_db
from .elo import compute_ratings
from .observability import get_logger, init_observability
from .revalidate import revalidate_paths

# Identifies the computation, not an external source (AR8's spirit): ratings are
# system-computed from already-ingested fights, not scraped, so this names the
# engine rather than a scrape source like "ufcstats".
DATA_SOURCE = "elo"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ingest.ratings",
        description="BrawlIQ Elo ratings - recompute ratings from fight results.",
    )
    parser.add_argument(
        "--league",
        default=None,
        help="Only recompute this league (slug). Default: every known league.",
    )
    return parser


def _leagues_to_process(repo: IngestRepository, league: str | None) -> list[str]:
    if league is not None:
        return [league]
    return repo.list_league_slugs()


def main(argv: list[str] | None = None) -> int:
    """Run the ratings CLI. Returns a process exit code (0 success, 1 failure)."""
    args = build_parser().parse_args(argv)

    settings = get_settings()
    request_id = init_observability(settings)
    log = get_logger()

    log.info(
        "ratings_run_start",
        league=args.league,
        env=settings.brawliq_env,
        request_id=request_id,
    )

    db_client = get_db()
    repo = IngestRepository(db_client)

    status = "success"
    fights_rated = 0
    fighters_rated = 0
    start = time.monotonic()
    try:
        leagues = _leagues_to_process(repo, args.league)
    except Exception as exc:
        status = "failed"
        log.error("ratings_run_error", error=repr(exc))
        sentry_sdk.capture_exception(exc)
        leagues = []

    for slug in leagues:
        try:
            league_id = repo.resolve_league_id(slug)
            fights = repo.load_completed_fights(league_id)
            history, ratings = compute_ratings(fights)
            repo.replace_ratings(
                league_id=league_id,
                data_source=DATA_SOURCE,
                history=history,
                ratings=ratings,
            )
            # Two history rows per rated fight (one per fighter), except draws,
            # which also write two — so halving the row count always recovers
            # the fight count regardless of outcome type.
            fights_rated += len(history) // 2
            fighters_rated += len(ratings)
        except Exception as exc:  # a bad league must not take down the whole run
            status = "failed"
            log.error("ratings_run_error", league=slug, error=repr(exc))
            sentry_sdk.capture_exception(exc)

    duration_seconds = round(time.monotonic() - start, 2)
    log.info(
        "ratings_run_complete",
        status=status,
        fights_rated=fights_rated,
        fighters_rated=fighters_rated,
        duration_seconds=duration_seconds,
    )

    if status == "success" and settings.revalidate_url and settings.revalidate_secret:
        revalidate_paths(
            [],
            tags=["ratings"],
            settings=settings,
            logger=log,
            request_id=request_id,
        )

    return 0 if status == "success" else 1


if __name__ == "__main__":
    raise SystemExit(main())
