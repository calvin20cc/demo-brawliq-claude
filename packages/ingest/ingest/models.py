"""Pydantic v2 records validated at the source→DB boundary (Story 1.7).

Parsers emit these typed models; the DB layer (`db.IngestRepository`) maps them
to canonical rows. "Parse, don't validate": raw scraped strings are converted to
typed values here, before any DB write. Fighters are joined across pages by their
stable UFCStats id (`source_uid`), while the DB natural key is the `slug`.

Wire/JSON field names are camelCase (`alias_generator=to_camel`, AR15); DB columns
stay snake_case — translation happens only at I/O.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

FightStatus = Literal["scheduled", "completed", "cancelled"]


class _Record(BaseModel):
    """Base config for all boundary records."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ParsedFighter(_Record):
    """A fighter parsed from a UFCStats fighter-details page."""

    source_uid: str
    slug: str
    full_name: str
    nickname: str | None = None
    stance: str | None = None
    is_active: bool = True


class ParsedEvent(_Record):
    """An event parsed from a UFCStats event-details page header."""

    slug: str
    name: str
    event_date: datetime | None = None
    location: str | None = None


class ParsedRound(_Record):
    """Per-round stats for one fighter in one round (UFCStats fight-details)."""

    fighter_uid: str
    round_number: int
    knockdowns: int | None = None
    sig_strikes_landed: int | None = None
    sig_strikes_attempted: int | None = None
    takedowns_landed: int | None = None
    takedowns_attempted: int | None = None
    control_time_seconds: int | None = None


class ParsedFight(_Record):
    """A fight parsed from a UFCStats fight-details page, with per-round stats.

    Fighters are referenced by `source_uid`; the source resolves them to DB ids
    and applies canonical A/B ordering (by slug) before upsert.
    """

    fighter_a_uid: str
    fighter_b_uid: str
    winner_uid: str | None = None
    weight_class: str
    scheduled_rounds: int
    status: FightStatus = "completed"
    method: str | None = None
    end_round: int | None = None
    rounds: list[ParsedRound] = Field(default_factory=list)


# ── Intra-parser references (not DB rows) ────────────────────────────────────


@dataclass(frozen=True)
class EventLink:
    """A row from the completed-events listing: where to find an event and when."""

    url: str
    name: str
    event_date: datetime | None
    location: str | None


@dataclass(frozen=True)
class BoutRef:
    """A bout row on an event page: the fight + its two fighters' detail URLs."""

    fight_url: str
    fighter_a_uid: str
    fighter_a_url: str
    fighter_b_uid: str
    fighter_b_url: str
    weight_class: str | None
    bout_order: int | None
