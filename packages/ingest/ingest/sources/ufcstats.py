"""The UFCStats ingest source (Story 1.7): events → fighters → fights → rounds.

`discover()` lists completed events (filtered by ``--since``); `process()` ingests
one event end-to-end — upserting the event, both fighters of each bout, the fight
(with canonical A/B ordering by slug, AR-dedupe), and per-round stats. Fetching,
rate-limiting, raw-HTML archival, and the anti-bot challenge are inherited from
`IngestSource`; this class only knows *what to fetch and how to interpret it*.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from typing import TYPE_CHECKING

import httpx

from ..models import BoutRef
from ..observability import Logger
from ..parsers.ufcstats import parse_event, parse_fight, parse_fighter
from ..parsers.ufcstats import parse_events_list as _parse_events_list
from ..storage import StorageClient
from .base import FetchTarget, IngestSource, RateLimiter

if TYPE_CHECKING:
    from ..db import IngestRepository

_EVENTS_URL = "http://ufcstats.com/statistics/events/completed?page=all"
_LEAGUE_SLUG = "ufc"


class UFCStatsSource(IngestSource):
    """Ingests UFC data from ufcstats.com."""

    source_name = "ufcstats"

    def __init__(
        self,
        *,
        http_client: httpx.Client,
        storage_client: StorageClient,
        bucket: str,
        rate_limiter: RateLimiter,
        logger: Logger | None = None,
    ) -> None:
        super().__init__(
            http_client=http_client,
            storage_client=storage_client,
            bucket=bucket,
            rate_limiter=rate_limiter,
            logger=logger,
        )
        # uid → (fighter_id, slug); fetch each fighter at most once per run.
        self._fighters: dict[str, tuple[str, str]] = {}

    def discover(self, since: date) -> Iterable[FetchTarget]:
        """Yield event targets for events on/after ``since`` (unknown dates kept)."""
        raw = self.fetch_and_archive(FetchTarget(_EVENTS_URL, kind="events-list"))
        for link in _parse_events_list(raw.html):
            if link.event_date is not None and link.event_date.date() < since:
                continue
            yield FetchTarget(link.url, kind="event", label=link.name)

    def process(self, target: FetchTarget, repo: IngestRepository) -> int:
        """Ingest one event end-to-end; return canonical rows written."""
        league_id = repo.resolve_league_id(_LEAGUE_SLUG)
        data_source = self.source_name

        raw = self.fetch_and_archive(target)
        event, bouts = parse_event(raw.html)

        # If this card was renamed on ufcstats, re-key the existing event instead of
        # letting the upsert create a duplicate. Needs the fighter ids, so resolve them
        # first (the per-fighter fetch is cached for the bouts below).
        pairs, new_fighters = self._bout_fighter_pairs(
            bouts, repo, league_id, data_source
        )
        renamed_id = repo.find_renamed_event(
            league_id=league_id,
            event_date=event.event_date,
            new_slug=event.slug,
            fighter_pairs=pairs,
        )
        if renamed_id is not None:
            repo.rename_event(renamed_id, event.slug)
            self._log.info("event_renamed", event_id=renamed_id, new_slug=event.slug)

        event_id = repo.upsert_event(
            event, league_id=league_id, data_source=data_source
        )
        records = 1 + new_fighters

        listed_fight_ids: set[str] = set()
        failed_bouts = 0
        for bout in bouts:
            try:
                written, fight_id = self._process_bout(
                    bout, repo, event_id, league_id, data_source
                )
                records += written
                listed_fight_ids.add(fight_id)
            except Exception as exc:  # one malformed bout must not abort the event
                failed_bouts += 1
                self._log.error(
                    "bout_failed",
                    event_slug=event.slug,
                    fight_url=bout.fight_url,
                    error=repr(exc),
                )
        # Trust the page as "the whole card" only if it listed bouts and all parsed.
        if bouts and failed_bouts == 0:
            self._cancel_unlisted(event.slug, event_id, listed_fight_ids, repo)
        return records

    def _bout_fighter_pairs(
        self,
        bouts: list[BoutRef],
        repo: IngestRepository,
        league_id: str,
        data_source: str,
    ) -> tuple[set[frozenset[str]], int]:
        """Resolve each bout's fighters; return ({fighter-id pairs}, fighters created).

        A bout whose fighters cannot be resolved is skipped here; ``_process_bout``
        reports the failure for it later, exactly as before.
        """
        pairs: set[frozenset[str]] = set()
        created = 0
        for bout in bouts:
            if not bout.fighter_a_uid or not bout.fighter_b_uid:
                continue
            try:
                a_id, _, a_new = self._ensure_fighter(
                    bout.fighter_a_uid, bout.fighter_a_url, repo, league_id, data_source
                )
                b_id, _, b_new = self._ensure_fighter(
                    bout.fighter_b_uid, bout.fighter_b_url, repo, league_id, data_source
                )
            except Exception:
                continue
            created += int(a_new) + int(b_new)
            pairs.add(frozenset((a_id, b_id)))
        return pairs, created

    def _cancel_unlisted(
        self,
        event_slug: str,
        event_id: str,
        listed_fight_ids: set[str],
        repo: IngestRepository,
    ) -> None:
        """Cancel fights still held as 'scheduled' that the event page no longer lists.

        Cards change after announcement (fights are scrapped or replaced) and ingest
        only ever adds or updates fights, so the dropped ones stayed 'scheduled' forever
        and showed up as stale fights (and got predictions). If the page is later seen
        listing one again, upserting it restores its real status.
        """
        stale = repo.unlisted_scheduled_fight_ids(event_id, listed_fight_ids)
        if not stale:
            return
        # Guard: a card where more fights vanished than remain looks like a truncated
        # or broken page, not a real card change. Cancel nothing; let a human look.
        if len(stale) > len(listed_fight_ids):
            self._log.warning(
                "cancel_unlisted_skipped",
                event_slug=event_slug,
                unlisted=len(stale),
                listed=len(listed_fight_ids),
            )
            return
        repo.cancel_fights(stale)
        self._log.info(
            "fights_cancelled_not_listed", event_slug=event_slug, count=len(stale)
        )

    def _process_bout(
        self,
        bout: BoutRef,
        repo: IngestRepository,
        event_id: str,
        league_id: str,
        data_source: str,
    ) -> tuple[int, str]:
        """Ingest one bout; return (canonical rows written, the fight's id)."""
        if not bout.fighter_a_uid or not bout.fighter_b_uid:
            raise ValueError(f"bout missing fighter ids: {bout.fight_url}")
        if bout.fighter_a_uid == bout.fighter_b_uid:
            raise ValueError(
                f"bout has identical fighter uids ({bout.fighter_a_uid!r}): "
                f"{bout.fight_url}"
            )

        written = 0
        a_id, a_slug, a_new = self._ensure_fighter(
            bout.fighter_a_uid, bout.fighter_a_url, repo, league_id, data_source
        )
        b_id, b_slug, b_new = self._ensure_fighter(
            bout.fighter_b_uid, bout.fighter_b_url, repo, league_id, data_source
        )
        written += int(a_new) + int(b_new)

        raw = self.fetch_and_archive(FetchTarget(bout.fight_url, kind="fight"))
        fight = parse_fight(raw.html)

        by_uid: dict[str, tuple[str, str]] = {
            bout.fighter_a_uid: (a_id, a_slug),
            bout.fighter_b_uid: (b_id, b_slug),
        }
        # Canonical A/B ordering by slug so an A/B-swapped re-ingest dedupes (AR11).
        (_, (fa_id, _fa_slug)), (_, (fb_id, _fb_slug)) = sorted(
            by_uid.items(), key=lambda item: item[1][1]
        )
        winner_id = None
        if fight.winner_uid:
            if fight.winner_uid in by_uid:
                winner_id = by_uid[fight.winner_uid][0]
            else:
                self._log.warning(
                    "winner_uid_not_in_bout_fighters",
                    winner_uid=fight.winner_uid,
                    fight_url=bout.fight_url,
                )

        fight_id = repo.upsert_fight(
            fight,
            event_id=event_id,
            fighter_a_id=fa_id,
            fighter_b_id=fb_id,
            winner_id=winner_id,
            weight_class=bout.weight_class or fight.weight_class,
            bout_order=bout.bout_order,
            league_id=league_id,
            data_source=data_source,
        )
        written += 1

        for r in fight.rounds:
            if r.fighter_uid not in by_uid:
                self._log.warning(
                    "round_unknown_fighter",
                    fight_url=bout.fight_url,
                    fighter_uid=r.fighter_uid,
                    round_number=r.round_number,
                )
        round_rows = [
            (by_uid[r.fighter_uid][0], r)
            for r in fight.rounds
            if r.fighter_uid in by_uid
        ]
        written += repo.upsert_rounds(
            round_rows, fight_id=fight_id, league_id=league_id, data_source=data_source
        )
        return written, fight_id

    def _ensure_fighter(
        self,
        uid: str,
        url: str,
        repo: IngestRepository,
        league_id: str,
        data_source: str,
    ) -> tuple[str, str, bool]:
        """Return (fighter_id, slug, created_this_run); fetch the page once per run."""
        if uid in self._fighters:
            fighter_id, slug = self._fighters[uid]
            return fighter_id, slug, False
        raw = self.fetch_and_archive(FetchTarget(url, kind="fighter"))
        parsed = parse_fighter(raw.html, uid)
        fighter_id = repo.upsert_fighter(
            parsed, league_id=league_id, data_source=data_source
        )
        self._fighters[uid] = (fighter_id, parsed.slug)
        return fighter_id, parsed.slug, True
