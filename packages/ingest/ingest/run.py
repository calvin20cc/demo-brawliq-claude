"""CLI entrypoint: ``python -m ingest.run --source <name> [--since YYYY-MM-DD]``.

Resolves a source, opens an ``ingest_runs`` row, then for each discovered target
fetches → parses → validates → upserts (Story 1.7). One malformed target is logged
and skipped without aborting the run (AR-resilience); the run is finalized
``success``/``failed`` with ``records_processed`` and any error trace.
"""

from __future__ import annotations

import argparse
import contextlib
from datetime import UTC, date, datetime, timedelta
from typing import cast

import sentry_sdk

from .config import get_settings
from .db import IngestRepository, get_db
from .observability import get_logger, init_observability
from .revalidate import revalidate_paths
from .sources import SOURCES, RateLimiter, build_http_client
from .storage import StorageClient


def _parse_since(value: str) -> date:
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            f"--since must be YYYY-MM-DD, got {value!r}"
        ) from exc


def _parse_since_days(value: str) -> int:
    try:
        days = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(
            f"--since-days must be a positive integer, got {value!r}"
        ) from exc
    if days <= 0:
        raise argparse.ArgumentTypeError(
            f"--since-days must be a positive integer, got {value!r}"
        )
    return days


def _resolve_since(since: date | None, since_days: int | None, today: date) -> date:
    """Resolve the effective lower-bound date from the CLI window options.

    ``--since-days N`` wins over ``--since`` (argparse makes them mutually
    exclusive); with neither, fall back to ``date.min`` (ingest everything).
    ``today`` is injected so the resolution is deterministically testable.
    """
    if since_days is not None:
        return today - timedelta(days=since_days)
    return since or date.min


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="ingest.run",
        description="BrawlIQ ingest worker - fetch and archive MMA stats sources.",
    )
    parser.add_argument(
        "--source",
        required=True,
        choices=sorted(SOURCES),
        help="Which configured source to ingest.",
    )
    window = parser.add_mutually_exclusive_group()
    window.add_argument(
        "--since",
        type=_parse_since,
        default=None,
        help="Only ingest data on/after this date (YYYY-MM-DD).",
    )
    window.add_argument(
        "--since-days",
        type=_parse_since_days,
        default=None,
        dest="since_days",
        help="Only ingest data from the last N days "
        "(mutually exclusive with --since).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    """Run the ingest CLI. Returns a process exit code (0 success, 1 failure)."""
    args = build_parser().parse_args(argv)

    settings = get_settings()
    request_id = init_observability(settings)
    log = get_logger()

    since = _resolve_since(args.since, args.since_days, datetime.now(UTC).date())
    log.info(
        "ingest_run_start",
        source=args.source,
        since=since.isoformat(),
        since_days=args.since_days,
        env=settings.brawliq_env,
        request_id=request_id,
    )

    source_cls = SOURCES[args.source]
    http_client = build_http_client(settings.ingest_user_agent)
    db_client = get_db()
    repo = IngestRepository(db_client)
    run_id = repo.start_run(args.source)
    records = 0
    target_errors = 0
    status = "success"
    error: str | None = None
    try:
        source = source_cls(
            http_client=http_client,
            # We only use the ``from_`` slice; cast to our minimal protocol.
            storage_client=cast(StorageClient, db_client.storage),
            bucket=settings.raw_scrapes_bucket,
            rate_limiter=RateLimiter(settings.ingest_rate_limit_rps),
            logger=log,
        )
        for target in source.discover(since):
            try:
                records += source.process(target, repo)
            except Exception as exc:  # one bad target must not abort the whole run
                target_errors += 1
                log.error("ingest_target_failed", url=target.url, error=repr(exc))
                sentry_sdk.capture_exception(exc)
    except Exception as exc:  # systemic failure (discovery / connectivity)
        status = "failed"
        error = repr(exc)
        log.error("ingest_run_error", source=args.source, error=error)
        sentry_sdk.capture_exception(exc)
    else:
        # All targets were attempted but every one failed — treat as failed so
        # monitoring alerts fire and the ingest_runs row tells the truth.
        if target_errors > 0 and records == 0:
            status = "failed"
            error = f"all {target_errors} target(s) failed; 0 records written"
            log.error("ingest_all_targets_failed", target_errors=target_errors)
    finally:
        try:
            repo.finish_run(
                run_id, status=status, records_processed=records, error=error
            )
        except Exception as exc:
            log.error("ingest_finish_run_failed", error=repr(exc))
            sentry_sdk.capture_exception(exc)
        with contextlib.suppress(Exception):
            http_client.close()
        if (
            status == "success"
            and records > 0
            and settings.revalidate_url
            and settings.revalidate_secret
        ):
            revalidate_paths(
                [],
                tags=["fighters", "events", "fights"],
                settings=settings,
                logger=log,
                request_id=request_id,
            )

    log.info(
        "ingest_run_complete",
        source=args.source,
        status=status,
        records_processed=records,
    )
    return 0 if status == "success" else 1


if __name__ == "__main__":
    raise SystemExit(main())
