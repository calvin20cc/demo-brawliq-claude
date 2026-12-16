"""UFCStats parser tests, verified against archived real HTML fixtures (AC#5)."""

from __future__ import annotations

import pytest

from ingest.parsers.ufcstats import (
    absolute_url,
    parse_event,
    parse_events_list,
    parse_fight,
    parse_fighter,
    slugify,
)
from tests.conftest import fixture


def test_slugify_is_stable_and_url_safe() -> None:
    assert slugify("Ilia Topuria") == "ilia-topuria"
    assert slugify("José Aldo Jr.") == "jose-aldo-jr"
    assert slugify("  ") == "unknown"


def test_parse_events_list_extracts_links() -> None:
    events = parse_events_list(fixture("events_list.html"))
    assert len(events) >= 10
    first = events[0]
    assert first.url.startswith("http://ufcstats.com/event-details/")
    assert first.name
    assert first.event_date is not None
    assert first.location


def test_parse_events_list_includes_upcoming_type_first_row() -> None:
    # Regression: the newest event row uses the `_type_first` modifier class only;
    # it must still be discovered (with parsed fields), not silently dropped.
    events = parse_events_list(fixture("events_list.html"))
    upcoming = next((e for e in events if e.url.endswith("48544433372ecfa6")), None)
    assert upcoming is not None
    assert upcoming.name == "UFC Freedom 250"
    assert upcoming.event_date is not None
    assert upcoming.location == "Washington, DC, USA"


def test_parse_event_header_and_bouts() -> None:
    event, bouts = parse_event(fixture("event_detail.html"))
    assert event.name
    assert event.slug == slugify(event.name)
    assert event.event_date is not None
    assert event.location
    assert len(bouts) >= 1
    bout = bouts[0]
    assert bout.fight_url.startswith("http://ufcstats.com/fight-details/")
    assert bout.fighter_a_uid and bout.fighter_b_uid
    assert bout.fighter_a_uid != bout.fighter_b_uid
    assert bout.weight_class
    # main event (first row) carries the highest bout_order
    assert bout.bout_order == len(bouts)


def test_parse_fighter() -> None:
    fighter = parse_fighter(fixture("fighter_detail.html"), "01641ba5df0c69b0")
    assert fighter.full_name
    assert fighter.slug == slugify(fighter.full_name)
    assert fighter.source_uid == "01641ba5df0c69b0"
    assert fighter.is_active is True
    assert fighter.stance in ("orthodox", "southpaw", "switch", None)


def test_parse_fight_result_and_rounds() -> None:
    fight = parse_fight(fixture("fight_detail.html"))
    assert fight.fighter_a_uid and fight.fighter_b_uid
    assert fight.winner_uid in {fight.fighter_a_uid, fight.fighter_b_uid}
    assert fight.weight_class
    assert fight.scheduled_rounds >= 1
    assert fight.status == "completed"
    assert fight.method

    # 5-round decision => 5 rounds × 2 fighters
    assert len(fight.rounds) == fight.scheduled_rounds * 2
    rnd = fight.rounds[0]
    assert rnd.round_number == 1
    assert rnd.fighter_uid in {fight.fighter_a_uid, fight.fighter_b_uid}
    assert rnd.sig_strikes_landed is not None
    assert rnd.sig_strikes_attempted is not None
    assert rnd.sig_strikes_attempted >= rnd.sig_strikes_landed
    # control time parsed to seconds (>= 0), not None for this fight
    assert rnd.control_time_seconds is not None


def _synthetic_fight_with_name_mismatch() -> str:
    """A fight page whose round-table display names differ from the header names,
    but whose round-table anchors carry the same fighter uids as the header."""
    a, b = "aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"
    filler = '<td class="b-fight-details__table-col"></td>'

    def _np(uid: str, label: str) -> str:
        return f"<p><a href=http://ufcstats.com/fighter-details/{uid}>{label}</a></p>"

    name_cell = (
        '<td class="b-fight-details__table-col l-page_align_left">'
        + _np(a, "Totally Different A")
        + _np(b, "Totally Different B")
        + "</td>"
    )
    pair = '<td class="b-fight-details__table-col"><p>{x}</p><p>{y}</p></td>'
    cols = (
        name_cell
        + pair.format(x="0", y="1")  # 1 KD
        + pair.format(x="10 of 20", y="5 of 8")  # 2 sig str
        + filler * 2  # 3,4
        + pair.format(x="1 of 2", y="0 of 0")  # 5 TD
        + filler * 3  # 6,7,8
        + pair.format(x="2:30", y="0:00")  # 9 ctrl
    )
    return (
        "<html><body>"
        '<i class="b-fight-details__fight-title">Lightweight Bout</i>'
        '<div class="b-fight-details__person">'
        '<i class="b-fight-details__person-status">W</i>'
        '<h3 class="b-fight-details__person-name">'
        f"<a href=http://ufcstats.com/fighter-details/{a}>Header Alpha</a></h3></div>"
        '<div class="b-fight-details__person">'
        '<i class="b-fight-details__person-status">L</i>'
        '<h3 class="b-fight-details__person-name">'
        f"<a href=http://ufcstats.com/fighter-details/{b}>Header Beta</a></h3></div>"
        '<i class="b-fight-details__text-item_first">Method: Decision</i>'
        '<i class="b-fight-details__text-item">Round: 1</i>'
        '<i class="b-fight-details__text-item">Time format: 3 Rnd (5-5-5)</i>'
        '<table class="js-fight-table"><thead><tr>'
        "<th>Fighter</th><th>KD</th><th>Sig. str.</th><th>x</th><th>x</th>"
        "<th>Td</th><th>x</th><th>x</th><th>x</th><th>Ctrl</th>"
        "</tr></thead><tbody>"
        f'<tr class="b-fight-details__table-row">{cols}</tr>'
        "</tbody></table></body></html>"
    )


def test_rounds_attributed_by_uid_not_display_name() -> None:
    # Regression: round attribution joins on the fighter uid in the cell anchor,
    # so rounds are kept even when the round-table names differ from the header.
    fight = parse_fight(_synthetic_fight_with_name_mismatch())
    assert len(fight.rounds) == 2  # 1 round × 2 fighters — none dropped
    uids = {r.fighter_uid for r in fight.rounds}
    assert uids == {"aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"}
    by_uid = {r.fighter_uid: r for r in fight.rounds}
    assert by_uid["aaaaaaaaaaaaaaaa"].sig_strikes_landed == 10
    assert by_uid["aaaaaaaaaaaaaaaa"].sig_strikes_attempted == 20
    assert by_uid["aaaaaaaaaaaaaaaa"].control_time_seconds == 150
    assert by_uid["bbbbbbbbbbbbbbbb"].control_time_seconds == 0  # 0:00 ≠ missing


@pytest.mark.parametrize("html", ["", "<html><body>nope</body></html>"])
def test_parsers_handle_malformed_without_crashing(html: str) -> None:
    assert parse_events_list(html) == []
    event, bouts = parse_event(html)
    assert event.name == ""
    assert bouts == []
    fighter = parse_fighter(html, "deadbeef")
    assert fighter.source_uid == "deadbeef"
    # a fight page with no fighters is a hard error the caller skips per-bout
    with pytest.raises(ValueError, match="two fighters"):
        parse_fight(html)


# ── site-relative hrefs (regression, 2026-12-16) ─────────────────────────────
# ufcstats switched its markup from absolute hrefs
# ("http://ufcstats.com/event-details/<uid>") to site-relative ones
# ("/event-details/<uid>"). The parsers handed those straight to the HTTP client, so
# every target failed with "unknown url type" and the daily ingest processed 0 records
# while still reporting success. Everything we fetch must be absolute.


def _relative(html: str) -> str:
    """The same page as the live site serves it now: hrefs without the scheme/host."""
    return html.replace("http://ufcstats.com", "")


def test_parse_events_list_resolves_relative_hrefs() -> None:
    html = fixture("events_list.html")
    assert 'href="/event-details/' in _relative(html)
    relative = parse_events_list(_relative(html))
    assert [e.url for e in relative] == [e.url for e in parse_events_list(html)]
    assert all(e.url.startswith("http://ufcstats.com/event-details/") for e in relative)


def test_parse_event_resolves_relative_hrefs() -> None:
    html = fixture("event_detail.html")
    _, original = parse_event(html)
    _, relative = parse_event(_relative(html))
    assert len(relative) == len(original) > 0
    for rel, orig in zip(relative, original, strict=True):
        assert rel == orig
        assert rel.fight_url.startswith("http://ufcstats.com/fight-details/")
        assert rel.fighter_a_url.startswith("http://ufcstats.com/fighter-details/")
        assert rel.fighter_b_url.startswith("http://ufcstats.com/fighter-details/")


def test_parse_event_reads_data_href_bout_rows() -> None:
    # Live markup now puts the bout URL in `data-href` (site-relative) instead of
    # `data-link` (absolute); a parser that only knew `data-link` found zero bouts.
    html = fixture("event_detail.html")
    _, original = parse_event(html)
    live = _relative(html).replace("data-link=", "data-href=")
    assert "data-link=" not in live
    _, bouts = parse_event(live)
    assert len(bouts) == len(original) > 0
    assert bouts == original


# ── off-host links are never followed (security review, 2026-12-16) ───────────
# The parsed HTML is untrusted and the extracted URLs are fetched, so a link that points
# anywhere but ufcstats.com must be dropped instead of becoming a fetch target (SSRF).


@pytest.mark.parametrize(
    "href",
    [
        "http://evil.example/event-details/0123456789abcdef",
        "https://evil.example/x",
        "//evil.example/event-details/0123456789abcdef",
        "http://169.254.169.254/latest/meta-data/",
        "http://ufcstats.com.evil.example/event-details/0123456789abcdef",
        "ftp://ufcstats.com/event-details/0123456789abcdef",
        "javascript:alert(1)",
        "",
    ],
)
def test_absolute_url_rejects_off_host_links(href: str) -> None:
    assert absolute_url(href) == ""


@pytest.mark.parametrize(
    "href",
    [
        "/event-details/0123456789abcdef",
        "event-details/0123456789abcdef",
        "http://ufcstats.com/event-details/0123456789abcdef",
        "https://www.ufcstats.com/event-details/0123456789abcdef",
    ],
)
def test_absolute_url_keeps_ufcstats_links(href: str) -> None:
    out = absolute_url(href)
    assert out.endswith("/event-details/0123456789abcdef")
    assert out.startswith(("http://ufcstats.com/", "https://www.ufcstats.com/"))


def test_parse_events_list_drops_off_host_rows() -> None:
    html = fixture("events_list.html")
    evil = html.replace(
        "http://ufcstats.com/event-details/", "http://evil.example/event-details/"
    )
    assert len(parse_events_list(evil)) == 0 < len(parse_events_list(html))


def test_parse_event_drops_off_host_bout_rows() -> None:
    html = fixture("event_detail.html")
    evil = html.replace(
        'data-link="http://ufcstats.com/', 'data-link="http://evil.example/'
    )
    assert len(parse_event(evil)[1]) == 0 < len(parse_event(html)[1])
