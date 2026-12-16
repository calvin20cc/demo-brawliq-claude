"""Supabase write client + canonical upsert layer for the ingest worker.

`get_db()` is the cached supabase-py client (Story 1.6). `IngestRepository`
(Story 1.7) maps parsed records to canonical rows via PostgREST
``upsert(..., on_conflict=<natural key>)`` (AR11), stamping every fact row with
``data_source`` (AR8) + ``league_id`` (AR7).

Writes happen OUTSIDE Drizzle, so ``updated_at`` is maintained by the DB
``set_updated_at()`` trigger (migration 0001) — never set here. Insertion order
respects FKs: leagues → fighters → events → fights → rounds.
"""

from __future__ import annotations

from datetime import UTC, datetime
from functools import lru_cache
from typing import TYPE_CHECKING, Any, cast

from supabase import create_client

from .config import get_settings
from .models import ParsedEvent, ParsedFight, ParsedFighter, ParsedRound

if TYPE_CHECKING:  # supabase ships no stubs; only needed for annotations.
    from supabase import Client


@lru_cache
def get_db() -> Client:
    """Return the cached supabase-py client (authed with the secret key)."""
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_secret_key)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _first_id(response: Any) -> str:
    """Read the surrogate `id` from a PostgREST upsert/insert representation."""
    data = response.data or []
    if not data:
        raise RuntimeError("expected a returned row with an id, got none")
    return cast(str, data[0]["id"])


class IngestRepository:
    """Typed canonical-table writes over a supabase-py client.

    All fact upserts stamp ``data_source`` + ``league_id`` and key on the table's
    natural composite index so re-ingests update in place rather than duplicate.
    """

    def __init__(self, client: Client) -> None:
        self._c = client
        self._league_ids: dict[str, str] = {}

    # ── leagues (dimension) ──────────────────────────────────────────────
    def resolve_league_id(self, slug: str = "ufc") -> str:
        """Return the league id for ``slug``, creating the row if absent."""
        if slug in self._league_ids:
            return self._league_ids[slug]
        found = self._c.table("leagues").select("id").eq("slug", slug).execute()
        rows = found.data or []
        if rows:
            league_id = cast(str, cast("dict[str, Any]", rows[0])["id"])
        else:
            created = (
                self._c.table("leagues")
                .upsert({"slug": slug, "name": slug.upper()}, on_conflict="slug")
                .execute()
            )
            league_id = _first_id(created)
        self._league_ids[slug] = league_id
        return league_id

    # ── ingest_runs lifecycle ────────────────────────────────────────────
    def start_run(self, source: str) -> str:
        """Insert an ingest_runs row (status='running') and return its id."""
        res = (
            self._c.table("ingest_runs")
            .insert({"source": source, "status": "running", "started_at": _now_iso()})
            .execute()
        )
        return _first_id(res)

    def finish_run(
        self,
        run_id: str,
        *,
        status: str,
        records_processed: int,
        error: str | None = None,
    ) -> None:
        """Finalize an ingest_runs row (status, finished_at, counts, error)."""
        res = (
            self._c.table("ingest_runs")
            .update(
                {
                    "status": status,
                    "finished_at": _now_iso(),
                    "records_processed": records_processed,
                    "error": error,
                }
            )
            .eq("id", run_id)
            .execute()
        )
        if not (res.data or []):
            raise RuntimeError(
                f"finish_run: no ingest_runs row matched id={run_id!r}; "
                "row may have been deleted"
            )

    # ── fact upserts (AR11 natural keys) ─────────────────────────────────
    def upsert_fighter(
        self, parsed: ParsedFighter, *, league_id: str, data_source: str
    ) -> str:
        row = {
            "slug": parsed.slug,
            "full_name": parsed.full_name,
            "nickname": parsed.nickname,
            "stance": parsed.stance,
            "is_active": parsed.is_active,
            "league_id": league_id,
            "data_source": data_source,
        }
        res = (
            self._c.table("fighters")
            .upsert(row, on_conflict="league_id,slug")
            .execute()
        )
        return _first_id(res)

    def upsert_event(
        self, parsed: ParsedEvent, *, league_id: str, data_source: str
    ) -> str:
        row = {
            "slug": parsed.slug,
            "name": parsed.name,
            "event_date": parsed.event_date.isoformat() if parsed.event_date else None,
            "location": parsed.location,
            "league_id": league_id,
            "data_source": data_source,
        }
        res = (
            self._c.table("events").upsert(row, on_conflict="league_id,slug").execute()
        )
        return _first_id(res)

    def find_renamed_event(
        self,
        *,
        league_id: str,
        event_date: datetime | None,
        new_slug: str,
        fighter_pairs: set[frozenset[str]],
    ) -> str | None:
        """Id of an existing event that is the same card as one now named ``new_slug``.

        Events are keyed by a name-derived slug, so when ufcstats renames an event (e.g.
        the headliner changes) a plain upsert creates a second event and strands the
        first with its fights still 'scheduled'. The same event has the same date and at
        least one identical matchup (two different events never share a bout). Returns
        None when there is no such event, when ``new_slug`` already exists (nothing to
        rename), or when several events qualify (ambiguous: never guess).
        """
        if event_date is None or not fighter_pairs:
            return None
        res = (
            self._c.table("events")
            .select("id, slug")
            .eq("league_id", league_id)
            .eq("event_date", event_date.isoformat())
            .execute()
        )
        rows = cast(list[dict[str, Any]], res.data or [])
        if any(str(r["slug"]) == new_slug for r in rows):
            return None
        matches: list[str] = []
        for row in rows:
            fres = (
                self._c.table("fights")
                .select("fighter_a_id, fighter_b_id")
                .eq("event_id", str(row["id"]))
                .execute()
            )
            fights = cast(list[dict[str, Any]], fres.data or [])
            shared = any(
                frozenset((str(f["fighter_a_id"]), str(f["fighter_b_id"])))
                in fighter_pairs
                for f in fights
            )
            if shared:
                matches.append(str(row["id"]))
        return matches[0] if len(matches) == 1 else None

    def rename_event(self, event_id: str, new_slug: str) -> None:
        """Re-key an event to ``new_slug``; the row (and what references it) is kept."""
        self._c.table("events").update({"slug": new_slug}).eq("id", event_id).execute()

    def upsert_fight(
        self,
        parsed: ParsedFight,
        *,
        event_id: str,
        fighter_a_id: str,
        fighter_b_id: str,
        winner_id: str | None,
        weight_class: str | None,
        bout_order: int | None,
        league_id: str,
        data_source: str,
    ) -> str:
        resolved_weight_class = weight_class or parsed.weight_class
        if not resolved_weight_class:
            raise ValueError(
                "weight_class is required but both bout listing and fight page "
                "returned empty"
            )
        row = {
            "event_id": event_id,
            "fighter_a_id": fighter_a_id,
            "fighter_b_id": fighter_b_id,
            "winner_id": winner_id,
            "weight_class": resolved_weight_class,
            "scheduled_rounds": parsed.scheduled_rounds,
            "bout_order": bout_order,
            "status": parsed.status,
            "method": parsed.method,
            "end_round": parsed.end_round,
            "league_id": league_id,
            "data_source": data_source,
        }
        res = (
            self._c.table("fights")
            .upsert(row, on_conflict="event_id,fighter_a_id,fighter_b_id")
            .execute()
        )
        return _first_id(res)

    def unlisted_scheduled_fight_ids(
        self, event_id: str, listed_fight_ids: set[str]
    ) -> list[str]:
        """Fights of the event still 'scheduled' and not in ``listed_fight_ids``."""
        res = (
            self._c.table("fights")
            .select("id")
            .eq("event_id", event_id)
            .eq("status", "scheduled")
            .execute()
        )
        # supabase-py types `.data` as a loose JSON union; PostgREST rows are dicts.
        rows = cast(list[dict[str, Any]], res.data or [])
        return [str(r["id"]) for r in rows if str(r["id"]) not in listed_fight_ids]

    def cancel_fights(self, fight_ids: list[str]) -> None:
        """Mark fights cancelled; a later ingest that lists one again restores it."""
        for fight_id in fight_ids:
            self._c.table("fights").update({"status": "cancelled"}).eq(
                "id", fight_id
            ).execute()

    def upsert_rounds(
        self,
        rounds: list[tuple[str, ParsedRound]],
        *,
        fight_id: str,
        league_id: str,
        data_source: str,
    ) -> int:
        """Upsert per-round rows from (resolved fighter_id, ParsedRound) pairs."""
        payload = [
            {
                "fight_id": fight_id,
                "fighter_id": fighter_id,
                "round_number": r.round_number,
                "knockdowns": r.knockdowns,
                "sig_strikes_landed": r.sig_strikes_landed,
                "sig_strikes_attempted": r.sig_strikes_attempted,
                "takedowns_landed": r.takedowns_landed,
                "takedowns_attempted": r.takedowns_attempted,
                "control_time_seconds": r.control_time_seconds,
                "league_id": league_id,
                "data_source": data_source,
            }
            for fighter_id, r in rounds
        ]
        if not payload:
            return 0
        res = (
            self._c.table("rounds")
            .upsert(payload, on_conflict="fight_id,fighter_id,round_number")
            .execute()
        )
        return len(res.data or [])
