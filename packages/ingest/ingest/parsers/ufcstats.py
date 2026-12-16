"""UFCStats HTML parsers (selectolax). Verified against archived fixtures.

Pure functions over HTML — no HTTP, no DB — so they are unit-testable against the
real pages saved in ``tests/fixtures/``. Selectors target UFCStats' actual markup
(``b-statistics__table``, ``b-fight-details__*``); see the fixtures for ground truth.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import UTC, datetime
from urllib.parse import urljoin, urlsplit

from selectolax.parser import HTMLParser, Node

from ..models import (
    BoutRef,
    EventLink,
    ParsedEvent,
    ParsedFight,
    ParsedFighter,
    ParsedRound,
)

# ufcstats now serves site-relative hrefs ("/event-details/<uid>"); they used to be
# absolute ("http://ufcstats.com/event-details/<uid>"). Everything we FETCH must be
# absolute, so resolve against this base — absolute URLs pass through unchanged.
_BASE_URL = "http://ufcstats.com/"

_UID_RE = re.compile(r"/(?:fighter|event|fight)-details/([0-9a-f]+)", re.IGNORECASE)
_XOFY_RE = re.compile(r"(\d+)\s+of\s+(\d+)")
_CTRL_RE = re.compile(r"(\d+):([0-5]\d)$")
_RNDFMT_RE = re.compile(r"(\d+)\s*Rnd")


def slugify(text: str) -> str:
    """URL-safe, deterministic kebab-case slug (stable across runs ⇒ dedupes)."""
    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", normalized).strip("-").lower()
    return slug or "unknown"


def absolute_url(href: str | None) -> str:
    """Resolve a UFCStats href to an absolute http(s) URL on ufcstats.com.

    Returns '' for a missing href AND for anything that resolves off-host (an absolute
    URL or protocol-relative ``//host/..`` pointing elsewhere, another scheme): the
    parsed HTML is untrusted input and these URLs are fetched, so never follow it to
    another host.
    """
    if not href:
        return ""
    resolved = urljoin(_BASE_URL, href.strip())
    parts = urlsplit(resolved)
    host = (parts.hostname or "").lower()
    on_site = host == "ufcstats.com" or host.endswith(".ufcstats.com")
    if parts.scheme not in ("http", "https") or not on_site:
        return ""
    return resolved


def uid_from_url(url: str | None) -> str:
    """Extract the stable UFCStats hex id from a detail URL ('' if none)."""
    if not url:
        return ""
    match = _UID_RE.search(url)
    return match.group(1) if match else ""


def _row_fight_href(row: Node) -> str | None:
    return row.attributes.get("data-link") or row.attributes.get("data-href")


def _text(node: Node | None) -> str:
    return node.text(strip=True) if node is not None else ""


def _ps(col: Node) -> list[str]:
    """The (usually two) per-fighter `<p>` values in a stat cell."""
    return [p.text(strip=True) for p in col.css("p")]


def _parse_int(text: str) -> int | None:
    stripped = text.strip()
    return int(stripped) if stripped.isdecimal() else None


def _parse_x_of_y(text: str) -> tuple[int | None, int | None]:
    """Parse a UFCStats 'X of Y' landed/attempted cell."""
    match = _XOFY_RE.search(text)
    if match is None:
        return None, None
    return int(match.group(1)), int(match.group(2))


def _parse_ctrl_seconds(text: str) -> int | None:
    """Parse a control-time 'M:SS' cell to seconds; '--'/empty ⇒ None (≠ 0)."""
    match = _CTRL_RE.match(text.strip())
    if match is None:
        return None
    return int(match.group(1)) * 60 + int(match.group(2))


def _parse_event_date(text: str) -> datetime | None:
    """Parse 'June 06, 2026' (optionally prefixed 'Date:') to a tz-aware datetime."""
    candidate = text.split(":", 1)[-1].strip() if "Date" in text else text.strip()
    try:
        return datetime.strptime(candidate, "%B %d, %Y").replace(tzinfo=UTC)
    except ValueError:
        return None


def parse_events_list(html: str) -> list[EventLink]:
    """Parse the completed-events listing into event links (name/url/date/loc)."""
    tree = HTMLParser(html)
    links: list[EventLink] = []
    # The newest/upcoming event is rendered with the `_type_first` modifier class
    # (its only class token — not the base class), so it must be matched explicitly
    # or the freshest event is silently dropped from discovery.
    selector = "tr.b-statistics__table-row, tr.b-statistics__table-row_type_first"
    for row in tree.css(selector):
        anchor = row.css_first("a.b-link")
        href = anchor.attributes.get("href") if anchor is not None else None
        url = absolute_url(href)
        if not url:  # header / spacer rows, or a link that is not on ufcstats.com
            continue
        date_el = row.css_first("span.b-statistics__date")
        cols = row.css("td.b-statistics__table-col")
        location = _text(cols[-1]) if cols else None
        links.append(
            EventLink(
                url=url,
                name=_text(anchor),
                event_date=_parse_event_date(_text(date_el)) if date_el else None,
                location=location or None,
            )
        )
    return links


def parse_event(html: str) -> tuple[ParsedEvent, list[BoutRef]]:
    """Parse an event-details page into the event header + its bout references."""
    tree = HTMLParser(html)
    name = _text(tree.css_first("span.b-content__title-highlight"))
    event_date: datetime | None = None
    location: str | None = None
    for li in tree.css("li.b-list__box-list-item"):
        txt = " ".join(li.text(strip=True).split())
        if txt.startswith("Date:"):
            event_date = _parse_event_date(txt)
        elif txt.startswith("Location:"):
            location = txt[len("Location:") :].strip() or None

    event = ParsedEvent(
        slug=slugify(name), name=name, event_date=event_date, location=location
    )

    # The bout URL lives in `data-link` (old markup, absolute) or `data-href` (current
    # markup, site-relative).
    data_rows = [
        row for row in tree.css("tr.b-fight-details__table-row") if _row_fight_href(row)
    ]
    # Collect only the well-formed bout rows first, then number them densely.
    # Numbering off the pre-filter row count would leave gaps — and mislabel the
    # main event — whenever a malformed row is skipped.
    valid: list[tuple[str, str | None, str | None, str | None]] = []
    for row in data_rows:
        fight_url = absolute_url(_row_fight_href(row))
        cols = row.css("td.b-fight-details__table-col")
        if not fight_url or len(cols) < 7:
            continue
        fighter_links = cols[1].css("a")
        if len(fighter_links) < 2:
            continue
        valid.append(
            (
                fight_url,
                fighter_links[0].attributes.get("href"),
                fighter_links[1].attributes.get("href"),
                _text(cols[6]) or None,
            )
        )

    bouts: list[BoutRef] = []
    total = len(valid)
    # Event pages list the main event first; number from the bottom so the main
    # event gets the highest (and contiguous) bout_order.
    for index, (fight_url, a_url, b_url, weight_class) in enumerate(valid):
        bouts.append(
            BoutRef(
                fight_url=fight_url,
                fighter_a_uid=uid_from_url(a_url),
                fighter_a_url=absolute_url(a_url),
                fighter_b_uid=uid_from_url(b_url),
                fighter_b_url=absolute_url(b_url),
                weight_class=weight_class,
                bout_order=total - index,
            )
        )
    return event, bouts


def parse_fighter(html: str, source_uid: str) -> ParsedFighter:
    """Parse a fighter-details page into a ParsedFighter."""
    tree = HTMLParser(html)
    full_name = _text(tree.css_first("span.b-content__title-highlight"))
    nickname = _text(tree.css_first("p.b-content__Nickname")) or None
    stance: str | None = None
    for li in tree.css("li.b-list__box-list-item"):
        txt = " ".join(li.text(strip=True).split())
        if txt.startswith("STANCE:"):
            value = txt[len("STANCE:") :].strip().lower() or None
            stance = value if value in ("orthodox", "southpaw", "switch") else None
            break
    return ParsedFighter(
        source_uid=source_uid,
        slug=slugify(full_name),
        full_name=full_name,
        nickname=nickname,
        stance=stance,
        is_active=True,
    )


def _fight_meta(tree: HTMLParser) -> dict[str, str]:
    meta: dict[str, str] = {}
    selector = "i.b-fight-details__text-item, i.b-fight-details__text-item_first"
    for item in tree.css(selector):
        txt = " ".join(item.text(strip=True).split())
        key, sep, value = txt.partition(":")
        if sep:
            meta[key.strip()] = value.strip()
    return meta


def _parse_rounds(tree: HTMLParser, name_to_uid: dict[str, str]) -> list[ParsedRound]:
    """Parse the per-round 'general' stats table (KD / sig str / TD / control)."""
    general: Node | None = None
    for table in tree.css("table"):
        if "js-fight-table" not in (table.attributes.get("class") or ""):
            continue
        headers = [_text(th) for th in table.css("th")]
        if any(h.startswith("Ctrl") for h in headers):
            general = table
            break
    if general is None:
        return []

    rounds: list[ParsedRound] = []
    rows = general.css("tbody tr.b-fight-details__table-row")
    for round_number, row in enumerate(rows, start=1):
        cols = row.css("td.b-fight-details__table-col")
        if len(cols) < 10:
            continue
        # The name cell carries one <a href=.../fighter-details/UID> per fighter.
        # Key rounds on that stable uid (not the rendered name) so a name collision
        # or markup drift can never silently misattribute or drop a round.
        name_cells = cols[0].css("p")
        kd, sig, td, ctrl = _ps(cols[1]), _ps(cols[2]), _ps(cols[5]), _ps(cols[9])
        for j, name_cell in enumerate(name_cells):
            anchor = name_cell.css_first("a")
            uid = uid_from_url(anchor.attributes.get("href") if anchor else None)
            if not uid:  # fall back to the header name→uid map if the link is absent
                uid = name_to_uid.get(name_cell.text(strip=True), "")
            if not uid:
                continue
            sig_l, sig_a = _parse_x_of_y(sig[j]) if j < len(sig) else (None, None)
            td_l, td_a = _parse_x_of_y(td[j]) if j < len(td) else (None, None)
            rounds.append(
                ParsedRound(
                    fighter_uid=uid,
                    round_number=round_number,
                    knockdowns=_parse_int(kd[j]) if j < len(kd) else None,
                    sig_strikes_landed=sig_l,
                    sig_strikes_attempted=sig_a,
                    takedowns_landed=td_l,
                    takedowns_attempted=td_a,
                    control_time_seconds=(
                        _parse_ctrl_seconds(ctrl[j]) if j < len(ctrl) else None
                    ),
                )
            )
    return rounds


def parse_fight(html: str) -> ParsedFight:
    """Parse a fight-details page: result, fighters, winner, and per-round stats."""
    tree = HTMLParser(html)

    fighters: list[tuple[str, str, str]] = []  # (uid, name, status W/L/D/NC)
    for person in tree.css("div.b-fight-details__person"):
        anchor = person.css_first("h3.b-fight-details__person-name a")
        status_el = person.css_first("i.b-fight-details__person-status")
        uid = uid_from_url(anchor.attributes.get("href") if anchor else None)
        name = _text(anchor) or _text(
            person.css_first("h3.b-fight-details__person-name")
        )
        fighters.append((uid, name, _text(status_el).upper()))
    if len(fighters) < 2:
        raise ValueError("fight-details page is missing its two fighters")

    name_to_uid = {name: uid for uid, name, _ in fighters if name and uid}
    winner_uid = next(
        (uid or None for uid, _, status in fighters if status == "W"), None
    )

    meta = _fight_meta(tree)
    end_round = _parse_int(meta.get("Round", ""))
    method = meta.get("Method") or None
    fmt_match = _RNDFMT_RE.search(meta.get("Time format", ""))
    scheduled_rounds = (
        int(fmt_match.group(1))
        if fmt_match
        else (end_round if end_round is not None else 3)
    )
    weight_class = _text(tree.css_first("i.b-fight-details__fight-title"))
    weight_class = re.sub(r"\s*Bout$", "", weight_class).strip()
    # A non-empty fighter status (W/L/D/NC) indicates the bout produced a result
    # and is completed even when there is no outright winner (draws, no contests).
    any_result = any(s for _, _, s in fighters)
    if "cancel" in (method or "").lower():
        status = "cancelled"
    elif winner_uid or method or any_result:
        status = "completed"
    else:
        status = "scheduled"

    return ParsedFight(
        fighter_a_uid=fighters[0][0],
        fighter_b_uid=fighters[1][0],
        winner_uid=winner_uid,
        weight_class=weight_class,
        scheduled_rounds=scheduled_rounds,
        status=status,
        method=method,
        end_round=end_round,
        rounds=_parse_rounds(tree, name_to_uid),
    )
