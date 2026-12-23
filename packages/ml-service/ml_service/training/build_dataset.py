"""CLI script that builds a point-in-time-correct training dataset from Supabase.

Usage::

    python -m ml_service.training.build_dataset \\
        --start 2010-01-01 \\
        --end 2024-12-31 \\
        --output-dir ml_service/data/training \\
        --run-id training_20240101_120000

Produces:
  <output_dir>/<run_id>.parquet   — one row per fight in the date range
  <output_dir>/<run_id>_manifest.json — provenance record
"""

from __future__ import annotations

import argparse
import dataclasses
import hashlib
import json
import math
import sys
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, cast

import pandas as pd
import structlog

from ml_service.config import get_settings
from ml_service.db import get_db
from ml_service.observability import init_observability
from ml_service.training.features import (
    FEATURE_SCHEMA,
    FighterHistory,
    FightRecord,
    InsufficientHistoryError,
    RoundRecord,
    build_features,
)

log = structlog.get_logger(__name__)

Row = dict[str, Any]

_PAGE_SIZE: int = 1000


def _paginate(make_query: Callable[[], Any]) -> list[Row]:
    """Exhaust a PostgREST query, paging past the default 1000-row cap."""
    rows: list[Row] = []
    start = 0
    while True:
        page = cast(
            list[Row],
            make_query().range(start, start + _PAGE_SIZE - 1).execute().data or [],
        )
        rows.extend(page)
        if len(page) < _PAGE_SIZE:
            break
        start += _PAGE_SIZE
    return rows


# ── Manifest ──────────────────────────────────────────────────────────────────


@dataclass
class DatasetManifest:
    run_id: str
    start_date: str
    end_date: str
    row_count: int
    feature_schema: list[str]
    queries_used: list[str]
    dropped_features: list[dict[str, str]]
    dataset_content_hash: str
    created_at: str


# ── CLI ───────────────────────────────────────────────────────────────────────


def _parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise argparse.ArgumentTypeError(
            f"Invalid date '{value}'; expected YYYY-MM-DD."
        ) from None


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m ml_service.training.build_dataset",
        description="Build a point-in-time-correct UFC training dataset.",
    )
    p.add_argument(
        "--start",
        required=True,
        type=_parse_date,
        metavar="YYYY-MM-DD",
        help="Inclusive lower bound on event_date.",
    )
    p.add_argument(
        "--end",
        required=True,
        type=_parse_date,
        metavar="YYYY-MM-DD",
        help="Inclusive upper bound on event_date.",
    )
    p.add_argument(
        "--output-dir",
        metavar="PATH",
        default=None,
        help=(
            "Directory for Parquet + manifest "
            "(default: settings.ml_dataset_output_dir)."
        ),
    )
    p.add_argument(
        "--run-id",
        metavar="ID",
        default=None,
        help="Run identifier used in output filenames.  Auto-generated if omitted.",
    )
    return p


# ── Data loading ──────────────────────────────────────────────────────────────


def _load_all_data() -> tuple[list[Row], list[Row], list[Row], list[Row]]:
    """Bulk-load fights, rounds, fighters, and rating history, paginated."""
    db = get_db()
    fights = _paginate(
        lambda: db.table("fights")
        .select(
            "id, fighter_a_id, fighter_b_id, winner_id, weight_class, status, method, "
            "events!inner(event_date)"
        )
        .eq("status", "completed")
    )
    rounds = _paginate(
        lambda: db.table("rounds").select(
            "fight_id, fighter_id, round_number, sig_strikes_landed, "
            "sig_strikes_attempted, takedowns_landed, takedowns_attempted, "
            "control_time_seconds"
        )
    )
    fighters = _paginate(lambda: db.table("fighters").select("id, stance"))
    # Story 7.4: point-in-time Elo rating entering each rated fight (Story 7.1). Unique
    # on (fight_id, fighter_id) — no data_source filter needed, see Dev Notes.
    rating_history = _paginate(
        lambda: db.table("fighter_rating_history").select(
            "fight_id, fighter_id, rating_before"
        )
    )
    return fights, rounds, fighters, rating_history


def _elo_rating_before_lookup(
    rating_history: list[Row],
) -> dict[tuple[str, str], float]:
    """Return {(fight_id, fighter_id): rating_before} from rating_history rows."""
    return {
        (str(row["fight_id"]), str(row["fighter_id"])): float(row["rating_before"])
        for row in rating_history
    }


# ── History assembly ──────────────────────────────────────────────────────────


def _build_round(row: Row) -> RoundRecord:
    return RoundRecord(
        round_number=int(row["round_number"]),
        sig_strikes_landed=row.get("sig_strikes_landed"),
        sig_strikes_attempted=row.get("sig_strikes_attempted"),
        takedowns_landed=row.get("takedowns_landed"),
        takedowns_attempted=row.get("takedowns_attempted"),
        control_time_seconds=row.get("control_time_seconds"),
    )


def _assemble_histories(
    fights: list[Row],
    rounds: list[Row],
    fighters: list[Row],
) -> dict[str, FighterHistory]:
    """Return {fighter_id: FighterHistory} with ALL fights for each fighter."""
    stance_by_id: dict[str, str | None] = {
        str(f["id"]): f.get("stance") for f in fighters
    }

    # Index rounds by (fight_id, fighter_id)
    rounds_idx: dict[tuple[str, str], list[RoundRecord]] = defaultdict(list)
    for row in rounds:
        key = (str(row["fight_id"]), str(row["fighter_id"]))
        rounds_idx[key].append(_build_round(row))

    histories: dict[str, FighterHistory] = {}

    for row in fights:
        fight_id = str(row["id"])
        fa_id = str(row["fighter_a_id"])
        fb_id = str(row["fighter_b_id"])
        winner_id_raw = row.get("winner_id")
        method: str | None = row.get("method")
        method_str = str(method or "")
        # Draw: no winner and method is not a No Contest
        is_draw = winner_id_raw is None and "No Contest" not in method_str
        is_no_contest = winner_id_raw is None and "No Contest" in method_str

        event_date_str: str = row["events"]["event_date"]
        event_date = date.fromisoformat(event_date_str[:10])

        weight_class: str = str(row.get("weight_class") or "")

        fa_rounds = sorted(rounds_idx[(fight_id, fa_id)], key=lambda r: r.round_number)
        fb_rounds = sorted(rounds_idx[(fight_id, fb_id)], key=lambda r: r.round_number)

        for fighter_id, opp_id, own_rounds, opp_rounds in [
            (fa_id, fb_id, fa_rounds, fb_rounds),
            (fb_id, fa_id, fb_rounds, fa_rounds),
        ]:
            won = winner_id_raw is not None and str(winner_id_raw) == fighter_id
            if fighter_id not in histories:
                histories[fighter_id] = FighterHistory(
                    fighter_id=fighter_id,
                    stance=stance_by_id.get(fighter_id),
                )
            histories[fighter_id].fights.append(
                FightRecord(
                    fight_id=fight_id,
                    event_date=event_date,
                    opponent_id=opp_id,
                    won=won,
                    draw=is_draw,
                    no_contest=is_no_contest,
                    method=method,
                    weight_class=weight_class,
                    rounds_data=own_rounds,
                    opponent_rounds_data=opp_rounds,
                    opponent_prior_win_pct=None,  # filled in below
                )
            )

    # Fill opponent_prior_win_pct for each FightRecord
    for history in histories.values():
        history.fights.sort(key=lambda f: f.event_date)
        for fight in history.fights:
            opp_hist = histories.get(fight.opponent_id)
            if opp_hist is None:
                continue
            opp_prior = [f for f in opp_hist.fights if f.event_date < fight.event_date]
            if opp_prior:
                opp_wins = sum(1 for f in opp_prior if f.won)
                fight.opponent_prior_win_pct = opp_wins / len(opp_prior)

    return histories


# ── Dataset construction ──────────────────────────────────────────────────────


def _compute_row(
    fight: Row,
    histories: dict[str, FighterHistory],
    elo_rating_before: dict[tuple[str, str], float],
) -> Row | None:
    """Return one dataset row for a completed fight, or None if skipped."""
    fa_id = str(fight["fighter_a_id"])
    fb_id = str(fight["fighter_b_id"])
    winner_id = fight.get("winner_id")
    if winner_id is None:
        return None

    fight_id = str(fight["id"])
    winner_id_str = str(winner_id)
    if winner_id_str not in {fa_id, fb_id}:
        log.warning(
            "winner_not_a_participant",
            fight_id=fight_id,
            winner_id=winner_id_str,
        )
        return None

    event_date_str: str = fight["events"]["event_date"]
    event_date = date.fromisoformat(event_date_str[:10])
    weight_class: str = str(fight.get("weight_class") or "")

    label = 1 if winner_id_str == fa_id else 0

    hist_a = histories.get(fa_id)
    hist_b = histories.get(fb_id)
    if hist_a is None or hist_b is None:
        log.warning("missing_fighter_history", fight_id=fight_id)
        return None

    try:
        feats_a = build_features(
            fa_id,
            event_date,
            history=hist_a,
            elo_rating_before=elo_rating_before.get((fight_id, fa_id)),
        )
    except InsufficientHistoryError as exc:
        log.warning(
            "insufficient_history", fighter=fa_id, fight_id=fight_id, reason=str(exc)
        )
        return None

    try:
        feats_b = build_features(
            fb_id,
            event_date,
            history=hist_b,
            elo_rating_before=elo_rating_before.get((fight_id, fb_id)),
        )
    except InsufficientHistoryError as exc:
        log.warning(
            "insufficient_history", fighter=fb_id, fight_id=fight_id, reason=str(exc)
        )
        return None

    row: Row = {
        "fight_id": fight_id,
        "event_date": event_date.isoformat(),
        "weight_class": weight_class,
        "label": label,
    }
    # Fighter A features (no prefix)
    row.update(feats_a)
    # Fighter B features (b_ prefix)
    for k, v in feats_b.items():
        row[f"b_{k}"] = v
    # Differential features
    for key in FEATURE_SCHEMA:
        va = feats_a[key]
        vb = feats_b[key]
        if math.isnan(va) or math.isnan(vb):
            row[f"fighter_a_minus_fighter_b_{key}"] = float("nan")
        else:
            row[f"fighter_a_minus_fighter_b_{key}"] = va - vb

    return row


# ── main ──────────────────────────────────────────────────────────────────────


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    settings = get_settings()
    init_observability(settings)

    start_date: date = args.start
    end_date: date = args.end
    output_dir = str(args.output_dir or settings.ml_dataset_output_dir)
    run_id: str = args.run_id or datetime.now(UTC).strftime("training_%Y%m%d_%H%M%S")

    if start_date > end_date:
        log.error(
            "invalid_date_range",
            start=start_date.isoformat(),
            end=end_date.isoformat(),
        )
        return 1

    try:
        log.info(
            "dataset_build_started",
            run_id=run_id,
            start=start_date.isoformat(),
            end=end_date.isoformat(),
        )

        fights, rounds, fighters, rating_history = _load_all_data()
        queries_used = [
            "SELECT id,fighter_a_id,fighter_b_id,winner_id,weight_class,"
            "status,method,events!inner(event_date) FROM fights WHERE status=completed",
            "SELECT fight_id,fighter_id,round_number,sig_strikes_landed,"
            "sig_strikes_attempted,takedowns_landed,takedowns_attempted,"
            "control_time_seconds FROM rounds",
            "SELECT id,stance FROM fighters",
            "SELECT fight_id,fighter_id,rating_before FROM fighter_rating_history",
        ]

        histories = _assemble_histories(fights, rounds, fighters)
        elo_rating_before = _elo_rating_before_lookup(rating_history)

        # Filter fights to the requested date range
        target_fights = [
            f
            for f in fights
            if f.get("winner_id") is not None
            and start_date
            <= date.fromisoformat(str(f["events"]["event_date"])[:10])
            <= end_date
        ]

        rows: list[Row] = []
        for fight in target_fights:
            result = _compute_row(fight, histories, elo_rating_before)
            if result is not None:
                rows.append(result)

        if not rows:
            log.warning("dataset_empty", run_id=run_id)

        df = pd.DataFrame(rows)

        # Drop features with >30% missingness
        dropped: list[dict[str, str]] = []
        if not df.empty:
            cols_to_drop: list[str] = []
            for col in df.columns:
                if col in {"fight_id", "event_date", "weight_class", "label"}:
                    continue
                nan_count = df[col].isna().sum()
                pct = float(nan_count) / len(df)
                if pct > 0.30:
                    cols_to_drop.append(col)
                    dropped.append({"name": col, "reason": f"{pct * 100:.1f}% missing"})
                    log.info("feature_dropped", column=col, pct_missing=f"{pct:.2%}")
            if cols_to_drop:
                df = df.drop(columns=cols_to_drop)

        retained_features = [k for k in FEATURE_SCHEMA if k in df.columns]

        # Write Parquet
        output_path = Path(output_dir) / f"{run_id}.parquet"
        output_path.parent.mkdir(parents=True, exist_ok=True)
        df.to_parquet(output_path, engine="pyarrow", index=False)

        # Content hash
        parquet_bytes = output_path.read_bytes()
        content_hash = hashlib.sha256(parquet_bytes).hexdigest()

        # Write manifest
        manifest = DatasetManifest(
            run_id=run_id,
            start_date=start_date.isoformat(),
            end_date=end_date.isoformat(),
            row_count=len(df),
            feature_schema=retained_features,
            queries_used=queries_used,
            dropped_features=dropped,
            dataset_content_hash=content_hash,
            created_at=datetime.now(UTC).isoformat(),
        )
        manifest_path = Path(output_dir) / f"{run_id}_manifest.json"
        manifest_path.write_text(
            json.dumps(dataclasses.asdict(manifest), indent=2), encoding="utf-8"
        )

        log.info(
            "dataset_build_complete",
            run_id=run_id,
            rows=len(df),
            dropped=len(dropped),
            output=str(output_path),
        )
        return 0

    except Exception as exc:
        log.error("dataset_build_failed", error=repr(exc))
        try:
            import sentry_sdk

            sentry_sdk.capture_exception(exc)
        except Exception:
            pass
        return 1


if __name__ == "__main__":
    sys.exit(main())
