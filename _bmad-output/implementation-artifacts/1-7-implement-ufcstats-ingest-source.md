# Story 1.7: Implement UFCStats Ingest Source

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer**,
I want **the UFCStats source class implemented end-to-end (events, fighters, fights, rounds)**,
so that **a single ingest run populates the canonical tables with real UFC data**.

## Acceptance Criteria

[Source: epics.md#Story-1.7, lines 593–607]

1. **Given** the ingest worker foundation (Story 1.6) and the canonical schema (Story 1.4), **when** I run `python -m ingest.run --source ufcstats --since 2024-01-01`, **then** events, fighters, fights, and per-round stats from UFCStats are **upserted via `ON CONFLICT DO UPDATE` keyed by natural composite keys** (AR11). [Source: epics.md line 603; AR11 epics.md line 208]
2. **And** every row written carries **`data_source = 'ufcstats'`** (AR8) and the correct **`league_id`** (AR7, the seeded `ufc` league). [Source: epics.md line 604; schema.ts lines 51–56]
3. **And** **Pydantic v2 models validate parsed records at the source/DB boundary**; malformed parses are **logged and skipped without crashing the whole run**. [Source: epics.md line 605; implementation-patterns-consistency-rules.md lines 122–128, 146–147]
4. **And** an **`ingest_runs` row** records `source`, `started_at`, `finished_at`, `status`, `records_processed`, and any `error` trace. [Source: epics.md line 606; schema.ts lines 163–171]
5. **And** the parser handles **UFCStats's actual HTML structure** for events, fighters, and fight rows, **verified against archived fixtures in `packages/ingest/tests/fixtures/`**. [Source: epics.md line 607]

## Scope guardrails (read before coding)

- **In scope:** the real `UFCStatsSource(IngestSource)` (`sources/ufcstats.py`) + its registration; selectolax **parsers** (`parsers/`); Pydantic v2 **record models** (`models.py`: `ParsedFighter`/`ParsedFight`/`ParsedRound`); the **DB upsert layer** (`db.py`) with `ON CONFLICT DO UPDATE`; the **`ingest_runs` lifecycle** row; replacing the dry-run loop in `run.py` with the real fetch→parse→validate→upsert pipeline; **fixture-based parser tests** + a `FakeDB` test double. [Source: epics.md lines 593–607]
- **OUT of scope — Story 1.8:** the GitHub Actions cron (`cron-ingest-daily.yml`), the daily schedule, `--since-days`, and Sentry→Slack alert routing. 1.7 runs on demand via the CLI. [Source: epics.md lines 609–624]
- **OUT of scope — Story 1.9:** the **HMAC-signed `/api/revalidate` call**. Leave `revalidate.py` as the `NotImplementedError` stub; do **not** call it from the run loop yet. (The route handler + HMAC verification are built in 1.9.) [Source: epics.md lines 626–640]
- **OUT of scope:** new DB migrations *unless* the parser needs `rounds` stat columns beyond the representative set — those go in a **follow-up additive migration**, never by regenerating from schema. [Source: schema.ts lines 22–25, 130–131]
- **Do NOT touch the Next.js app** (`app/`). This story is Python-only inside `packages/ingest/`. The worker must not import from, or be imported by, the web app. [Source: project-structure-boundaries.md lines 246–260]

## Tasks / Subtasks

- [x] **Task 0: Anti-bot challenge solver — `ingest/sources/base.py` (+ `_challenge.py`)** (AC: 1, 5) — *SCOPE DISCOVERY, do first*
  - [x] 0.1: `ufcstats.com` serves a self-contained SHA-256 **proof-of-work interstitial** ("Checking your browser…") to datacenter IPs instead of real HTML. A plain `httpx.Client` GET (Story 1.6's `fetch_and_archive`) gets the 2994-byte challenge, never the page — so the production scraper (and the 1.8 CI runner) cannot ingest without solving it. Verified live: solve takes ~13 hash attempts (difficulty `"00"`, 2 hex zeros), POST `nonce`+`n` to `/__c` → `204` + `_fmc` cookie → retry GET returns the real page (619 KB).
  - [x] 0.2: Add a pure-Python solver (`hashlib.sha256`, no browser): detect the challenge in a response body, extract `nonce` + difficulty, brute-force `n` until `sha256(f"{nonce}:{n}")` starts with `"0"*difficulty`, POST form-encoded `nonce`/`n` to `/__c` on the same origin, then retry the original GET on the same `httpx.Client` (cookie jar persists `_fmc`). Bound the brute-force (e.g. ≤ 5_000_000 iterations) and the retry count (once) so a changed scheme fails loudly, not infinitely.
  - [x] 0.3: Wire it into `fetch_and_archive` so all sources benefit (generalize at the fetch layer, not per-parser): on a challenged response, solve once and retry; archive only the real HTML. Keep `ExampleSource` unaffected (no challenge ⇒ no solve). Stay polite: custom UA + RateLimiter already enforce AR5.
  - [x] 0.4: Tests with `pytest-httpx`: a challenge response then a real response ⇒ solver POSTs the correct `n` (assert the hash prefix) and returns real HTML; a non-challenge response passes through untouched; a malformed/again-challenged retry raises a typed error (no infinite loop).
- [x] **Task 1: Pydantic record models — `ingest/models.py`** (AC: 3)
  - [x] 1.1: Define `ParsedFighter`, `ParsedEvent`, `ParsedFight`, `ParsedRound` as Pydantic v2 `BaseModel`s carrying the typed, parsed values the upsert layer needs (see field map in Dev Notes → Data model). These are the validation gate between raw parser output and `db.py`.
  - [x] 1.2: Set `model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)` (`from pydantic.alias_generators import to_camel`). DB columns stay `snake_case`; the camelCase alias is the wire convention (AR15). [Source: implementation-patterns-consistency-rules.md line 99; epics.md line 218]
  - [x] 1.3: Use strict typed fields — `date`/`datetime` are tz-aware (never naive), ints for stat counts (nullable where the schema is nullable), enums constrained to the DB enum values (`fight_status`: `scheduled|completed|cancelled`). Validation failure must raise (caught per-record upstream, not swallowed here). [Source: implementation-patterns-consistency-rules.md line 100]
- [x] **Task 2: selectolax parsers — `ingest/parsers/ufcstats.py`** (AC: 5)
  - [x] 2.1: Parse the **events list** page → list of event detail URLs (+ event name/date where present on the listing). [Source: Dev Notes → UFCStats HTML map]
  - [x] 2.2: Parse an **event detail** page → `ParsedEvent` (name, date, location) + the list of fight rows (each → fight detail URL + the two fighter detail URLs + weight class + bout order).
  - [x] 2.3: Parse a **fight detail** page → `ParsedFight` (status, method, end round, scheduled rounds, winner) **and** the **per-round `ParsedRound`** stats for **both** fighters (knockdowns, sig strikes landed/attempted, takedowns landed/attempted, control time → seconds).
  - [x] 2.4: Parse a **fighter detail** page → `ParsedFighter` (full name, nickname, active flag where derivable). Generate a **stable, URL-safe slug** from the fighter/event name (see Dev Notes → Slugs). Re-running must reproduce the identical slug.
  - [x] 2.5: Parsers take **`str`/`bytes` HTML and return models** — they do **no** HTTP and no DB. Pure functions over HTML so they are unit-testable against fixtures. Use `selectolax.parser.HTMLParser`; `.css()/.css_first()`, `node.text(strip=True)`, `node.attributes`. [Source: pyproject.toml line 9 — selectolax is the mandated parser]
  - [x] 2.6: Convert UFCStats "control time" `M:SS` strings → integer seconds; treat `--`/`---`/empty as `None`, not `0`. Distinguish a real **0** from missing.
- [x] **Task 3: DB upsert layer — `ingest/db.py`** (AC: 1, 2, 4)
  - [x] 3.1: Add upsert functions using the cached `get_db()` supabase-py client and PostgREST: `get_db().table("<t>").upsert(rows, on_conflict="<natural key>").execute()`. **Conflict targets:** fighters/events `league_id,slug`; fights `event_id,fighter_a_id,fighter_b_id`; rounds `fight_id,fighter_id,round_number`. Return the upserted rows (PostgREST returns representation) to read back surrogate `id` UUIDs for FK wiring. [Source: schema.ts unique indexes; AR11]
  - [x] 3.2: **Resolve `league_id`** by selecting `leagues` where `slug = 'ufc'`; if absent, upsert it (`on_conflict="slug"`) then re-select. Never hardcode the UUID. (`ufc` is seeded in `supabase/seed.sql` but the worker must be self-sufficient.) [Source: supabase/seed.sql; schema.ts lines 37–46]
  - [x] 3.3: Stamp **every** fact row with `data_source="ufcstats"` and the resolved `league_id`. **Never set `updated_at`** — the `set_updated_at()` trigger (migration 0001) owns it. Only set business columns + provenance. [Source: db.py lines 4–9; schema.ts lines 19–25]
  - [x] 3.4: **`ingest_runs` lifecycle:** insert a row at run start (`source='ufcstats'`, `status='running'`, `started_at=now()`); on finish update `finished_at`, `status` (`success`/`failed`), `records_processed`, and `error` (trace string) on failure. Enum values exactly `running|success|failed`. [Source: schema.ts lines 163–171, 34]
  - [x] 3.5: Respect **FK ordering + CHECK constraints**: upsert order **leagues → fighters → events → fights → rounds** (resolve parent UUIDs before children). Fights must satisfy `fighter_a_id <> fighter_b_id` and `winner_id ∈ {a,b} or NULL`. [Source: schema.ts lines 117–125]
- [x] **Task 4: UFCStatsSource — `ingest/sources/ufcstats.py`** (AC: 1, 5)
  - [x] 4.1: `class UFCStatsSource(IngestSource)` with `source_name = "ufcstats"`. Implement `discover(self, since: date) -> Iterable[FetchTarget]`: fetch+parse the events list (reuse `self.fetch_and_archive`), filter events with date `>= since`, and yield `FetchTarget`s for the event-detail (and downstream fight-detail) pages. [Source: base.py lines 94–117]
  - [x] 4.2: **Extend `FetchTarget`** (base.py) with an entity discriminator (e.g. `kind: Literal["event","fight","fighter"]` defaulting to keep `ExampleSource` working, or a `context: dict`) so one `discover()`/run loop can route event-list vs detail pages. Keep the change backward-compatible with `ExampleSource`. [Source: base.py lines 27–31 — "and any context the source attaches"]
  - [x] 4.3: **Canonical A/B fighter ordering:** before building a `ParsedFight`, sort the two fighters by slug so `fighter_a` is deterministic. Without this the order-sensitive fights unique key duplicates rematches/re-ingests. [Source: schema.ts lines 110–117]
  - [x] 4.4: Register in `sources/__init__.py`: import `UFCStatsSource`, add `UFCStatsSource.source_name: UFCStatsSource` to `SOURCES`, add to `__all__`. The CLI picks it up via `choices=sorted(SOURCES)` — no other plumbing change (NFR-I2). [Source: sources/__init__.py lines 13–16]
- [x] **Task 5: Run pipeline — `ingest/run.py`** (AC: 1, 3, 4)
  - [x] 5.1: Replace the dry-run block (`run.py` lines ~78–86) with: open `ingest_runs` (running) → `for target in source.discover(since)`: `fetch_and_archive` → parse → Pydantic-validate → upsert; accumulate `records_processed`. [Source: run.py lines 78–86]
  - [x] 5.2: **Per-record resilience (AC#3):** wrap each record's parse/validate/upsert in `try/except`; on failure log a structured `error`/`warn` event with the offending URL + exception (Sentry captures it) and **continue** — one bad record never aborts the run. [Source: implementation-patterns-consistency-rules.md lines 122–128; epics.md line 605]
  - [x] 5.3: Finalize `ingest_runs` in a `finally`/lifecycle wrapper: `success` if the run completed (even with skipped records), `failed` only on a systemic error; always set `finished_at`, `records_processed`, and `error` on failure. Keep `http_client.close()` in `finally`. Return non-zero exit on systemic failure.
  - [x] 5.4: Log run-level structured events (reuse `get_logger()`): `ingest_run_start`, progress, `ingest_run_complete` with counts. Do **not** re-implement logging. [Source: observability.py lines 62–64]
- [x] **Task 6: Tests — `packages/ingest/tests/`** (AC: 1–5)
  - [x] 6.1: **Archive real UFCStats HTML fixtures** into `tests/fixtures/` (one events-list, one event-detail, one fight-detail, one fighter-detail page). Commit them. These are the ground truth for parser tests (AC#5). [Source: epics.md line 607; tests/fixtures/ exists with only .gitkeep]
  - [x] 6.2: `test_parsers.py`: assert each parser produces the expected `Parsed*` models from its fixture (happy path) **and** that a malformed/empty page yields a clean skip/typed error rather than a crash.
  - [x] 6.3: Add a **`FakeDB`** to `conftest.py` (a `.table(name).upsert(rows, on_conflict=...).execute()` double recording calls + returning rows with synthetic `id`s) — none exists yet; only an ad-hoc one in `test_run.py`. Reuse the existing `FakeStorage`/`ingest_env` fixtures and `pytest-httpx` for HTTP. [Source: tests/conftest.py; tests/test_run.py lines 31–34]
  - [x] 6.4: Extend `test_run.py`: the pipeline upserts the right tables with the right `on_conflict` targets, stamps `data_source='ufcstats'` + `league_id`, writes an `ingest_runs` row (running→success), and **skips a malformed record without failing the run** (assert `records_processed` and that the run status is `success`).
  - [x] 6.5: Gate must pass: `uv run ruff check .` · `uv run black --check .` · `uv run mypy ingest` (strict) · `uv run pytest`. No live network / no live Supabase. [Source: packages/ingest/README.md lines 37–43; pyproject.toml lines 47–58]

### Review Findings

_Code review 2026-06-12 (adversarial: Blind Hunter + Edge-Case Hunter + Acceptance Auditor). All 5 ACs PASS; findings below are robustness/correctness improvements. Both High items verified against the committed fixtures._

**Patch (open):**

- [x] [Review][Patch] Round stats joined by display name instead of the fighter uid present in the cell [parsers/ufcstats.py:183-224,243] — `_parse_rounds` matches rounds to fighters via `name_to_uid` (stripped display text), but the round-table name cell carries `<a href=…/fighter-details/UID>` (verified in `fight_detail.html`). Any name mismatch/collision/missing-link silently drops a fighter's rounds (`if not uid: continue`). Fix: extract the uid from the cell's anchor href and key on that. (blind+edge, High)
- [x] [Review][Patch] Newest/upcoming event silently dropped from the events list [parsers/ufcstats.py:89] — selector `tr.b-statistics__table-row` does not match the top row, which UFCStats always renders as the single `tr.b-statistics__table-row_type_first` (verified: "UFC Freedom 250", the next event). The freshest event a daily ingest most wants is never discovered. Fix: broaden the row selector to include `_type_first` and let the `--since`/date filter decide. (edge, High)
- [x] [Review][Patch] `pass_challenge` ignores the POST /__c response status [sources/_challenge.py:64] — a 403/429/500 clearance rejection is treated as success; the caller then wastes a rate-limited retry and surfaces a misleading "still challenged" error. Fix: check the POST status and raise `ChallengeError` with it on a non-2xx/204. (blind, Med)
- [x] [Review][Patch] `solve_nonce` accepts difficulty ≤ 0 [sources/_challenge.py:36] — `"0"*0 == ""` and `"...".startswith("")` is always True, so a `difficulty=0` scheme returns `n=0` and POSTs a garbage clearance. Fix: reject `difficulty <= 0` as scheme drift (raise `ChallengeError`). (blind+edge, Low)
- [x] [Review][Patch] Malformed bout rows skipped silently + non-dense `bout_order` [parsers/ufcstats.py:131-153] — `parse_event` `continue`s on `<7 cols`/`<2 fighter links` with no log, and `bout_order = total - index` uses the pre-filter `total`, so a skipped row breaks the contiguous main-event-highest numbering. Fix: derive `bout_order` from the kept-bouts count and log skipped rows. (edge+blind, Low)

**Deferred:**

- [x] [Review][Defer] `scheduled_rounds` defaults to 3 for 5-round bouts when "Time format" cell is absent/odd [parsers/ufcstats.py:250] — deferred; only manifests on scheduled/future bouts (completed fights always carry the format). Revisit alongside Story 1.8 daily ingest if upcoming events are ingested.
- [x] [Review][Defer] `slugify` is name-only — no `source_uid` disambiguation for name collisions [parsers/ufcstats.py:31] — deferred; Dev Notes already flagged this ("disambiguate with the UFCStats id if name collisions appear"). The fights natural key and the A≠B CHECK depend on slug uniqueness; low probability for UFC roster.
- [x] [Review][Defer] Title bouts keep "Title" in `weight_class` [parsers/ufcstats.py:252] — deferred; `re.sub(r"\s*Bout$", …)` doesn't strip "Title". Usually masked because `upsert_fight` prefers the event-page `weight_class`; only leaks when that is empty.
- [x] [Review][Defer] `get_db()` `lru_cache` client is never closed [db.py:28] — deferred, pre-existing (Story 1.6 foundation). Tolerable for a short-lived CLI; revisit if the worker becomes long-running.

## Dev Notes

### Architecture compliance (guardrails the dev MUST follow)

- **Reuse the foundation — do NOT rebuild it.** `fetch_and_archive`, `RateLimiter`, `build_http_client`, `archive_raw`, `get_db`, `get_settings`, observability, and the `StorageClient` protocol are all done in Story 1.6. Net-new work is only: `UFCStatsSource.discover()`, selectolax parsers, Pydantic models, DB upserts, the `ingest_runs` row, and replacing `run.py` lines 78–86. [Source: 1-6 story File List; sources/base.py]
- **HTML parser is `selectolax` — mandated.** Already pinned (`pyproject.toml` line 9; AR5, core-architectural-decisions.md line 9). Do **NOT** introduce BeautifulSoup/lxml/requests. The arch prose example showing `from bs4` (implementation-patterns-consistency-rules.md ~line 195) is illustrative only — the pinned dependency is authoritative. [Source: pyproject.toml line 9; epics.md line 199]
- **HTTP only via the injected client.** Sources fetch through `self.fetch_and_archive(target)` (which rate-limits, sets the custom UA, archives raw HTML, and returns `RawDocument`). No new `httpx` clients, no raw `requests`. Worker stays **synchronous** (intentional; base.py lines 9–11). [Source: base.py lines 101–126]
- **DB writes use supabase-py PostgREST, NOT Drizzle, NOT raw SQL DDL.** `get_db().table(...).upsert(...).execute()`. The worker writes *outside* Drizzle. [Source: db.py lines 4–9; project-structure-boundaries.md line 330]
- **`updated_at` is trigger-maintained — never set it.** `set_updated_at()` (migration 0001) handles every writer. `audit_log` deliberately has no such trigger (append-only, migration 0003). [Source: schema.ts lines 19–25]
- **Error handling:** domain errors are typed exceptions; log full context, surface friendly messages, **skip malformed records and continue** (AC#3). The run fails only on systemic errors. Sentry is already wired and captures exceptions. [Source: implementation-patterns-consistency-rules.md lines 122–128; observability.py]
- **Python conventions:** `snake_case` files/functions/vars, `PascalCase` classes (`UFCStatsSource`, `ParsedFighter`), `SCREAMING_SNAKE_CASE` constants. `def parseUFCStatsFightRow` (camelCase) is an explicit anti-pattern. Ruff + Black + mypy-strict enforce. [Source: implementation-patterns-consistency-rules.md lines 36–38, 228]

### Data model — Pydantic → DB column map (snake_case DB columns)

| Model | Key fields → DB columns | Natural key (ON CONFLICT) | Notes |
|---|---|---|---|
| `ParsedFighter` | `slug`, `full_name`, `nickname?`, `is_active` | `league_id, slug` | `full_name` NOT NULL; `nickname` nullable |
| `ParsedEvent` | `slug`, `name`, `event_date?`, `location?` | `league_id, slug` | `event_date` = tz-aware `timestamptz`, nullable |
| `ParsedFight` | `event_id`, `fighter_a_id`, `fighter_b_id`, `weight_class`, `scheduled_rounds`, `bout_order?`, `status`, `winner_id?`, `method?`, `end_round?` | `event_id, fighter_a_id, fighter_b_id` | **A/B sorted by slug**; `status` ∈ `scheduled|completed|cancelled`; CHECK: A≠B and winner∈{a,b}∪{null} |
| `ParsedRound` | `fight_id`, `fighter_id`, `round_number`, `knockdowns?`, `sig_strikes_landed?`, `sig_strikes_attempted?`, `takedowns_landed?`, `takedowns_attempted?`, `control_time_seconds?` | `fight_id, fighter_id, round_number` | one row per fighter per round; stat ints nullable — **0 ≠ missing** |

All four fact rows additionally carry `league_id` (FK→`leagues.id`) + `data_source='ufcstats'`. Surrogate `id` UUIDs are DB-generated (`gen_random_uuid()`) — read them back from the upsert response to wire FKs (fighters/events → fights → rounds). [Source: schema.ts lines 47–157]

### UFCStats HTML map (verify against archived fixtures — AC#5)

UFCStats (`ufcstats.com`) page types the parser must handle. **Archive real pages to `tests/fixtures/` and confirm selectors against them — do not trust this map blindly; site markup drifts:**

- **Events list:** `http://ufcstats.com/statistics/events/completed?page=all` — table of events; each row links to an event-detail URL and shows event name + date.
- **Event detail:** `http://ufcstats.com/event-details/{id}` — event name/date/location header + a table of bouts; each bout row links to a fight-detail URL and the two fighter-detail URLs, with weight class and result.
- **Fight detail:** `http://ufcstats.com/fight-details/{id}` — method, round, time, the two fighters + winner; **"Totals" and "Per round" tables** carry the per-round stats (KD, sig. str. `landed of attempted`, TD `landed of attempted`, control time `M:SS`).
- **Fighter detail:** `http://ufcstats.com/fighter-details/{id}` — name, nickname, record.

Parse "X of Y" cells into landed/attempted ints; parse `M:SS` control time → seconds; map `--`/empty → `None`.

### Slugs (stable natural keys)

Slugs are the dedupe key for fighters/events — they MUST be deterministic and reproducible across runs (URL-safe kebab-case from the name, e.g. `Ilia Topuria` → `ilia-topuria`). A drifting slug breaks `ON CONFLICT` and creates duplicates. No TS slug util exists; generate in the worker. Prefer slugging from the UFCStats entity name (and disambiguate with the UFCStats id if name collisions appear). [Source: implementation-patterns-consistency-rules.md lines 7–8; core-architectural-decisions.md line 63]

### Latest tech / API notes (verify exact signatures at impl time)

- **supabase-py v2** (`supabase>=2.6`): upsert via `client.table("fighters").upsert(rows, on_conflict="league_id,slug").execute()`; `.execute()` returns an object whose `.data` is the upserted rows (default representation) — use it to read back `id`. Confirm the current upsert/`on_conflict` signature via **Context7** (`resolve-library-id` → `query-docs` for supabase-py) — the Storage/PostgREST API has shifted across 2.x. [Source: 1-6 Dev Notes "Latest tech"; db.py]
- **selectolax** (`selectolax>=0.3.27`): `from selectolax.parser import HTMLParser`; `tree = HTMLParser(html)`; `tree.css(sel)` → list, `tree.css_first(sel)` → node|None; `node.text(strip=True)`, `node.attributes` (dict, values may be `None`). No stubs — mypy override already present. Guard `css_first` returning `None`.
- **Pydantic v2:** `from pydantic import BaseModel, ConfigDict`; `from pydantic.alias_generators import to_camel`. tz-aware datetimes only.

### Testing standards

- **No live network / no live Supabase.** Mock HTTP with `pytest-httpx` (`httpx_mock.add_response(...)`); fake Storage with the existing `FakeStorage`; add a `FakeDB` for `.table().upsert().execute()`. Tests live in `packages/ingest/tests/`, mirroring module names; fixtures in `tests/fixtures/`. [Source: tests/conftest.py; tests/test_sources.py; 1-6 AC#1]
- **Fixture-based parser tests are the AC#5 deliverable** — assert parsers produce expected models from committed real HTML. Cover happy path + malformed-skip path. No numeric coverage gate is configured; match the existing suite's behavioral coverage (don't invent a `--cov` threshold). [Source: pyproject.toml lines 57–58]
- Full gate: `ruff check` · `black --check` · `mypy ingest` (strict, `pydantic.mypy` plugin) · `pytest`, run via `uv run …`. Wiring Python into GitHub Actions CI is **Story 1.8 / deferred**. [Source: README.md lines 37–43; pyproject.toml lines 47–55]

### Previous-story intelligence (Story 1.6 — the direct predecessor)

- **The whole foundation exists and is green** (1.6: ruff/black/mypy-strict/18 pytest). Extend it; the registry, ABC, rate limiter, archive, and supabase client are done. [Source: 1-6 Completion Notes]
- **`FetchTarget` currently carries only `url`** — the 1.6 docstring anticipates 1.7 attaching context. Extend it (discriminator) backward-compatibly with `ExampleSource`. [Source: base.py lines 27–31; sources/example.py]
- **`models.py` and `parsers/__init__.py` are empty stubs; `revalidate.py` is a `NotImplementedError` stub** with a fixed signature — leave revalidate alone (Story 1.9). [Source: 1-6 File List; revalidate.py]
- **supabase-py talks PostgREST/HTTP** via `SUPABASE_URL` + secret key — it does **not** use `DATABASE_URL`/`DIRECT_URL`. Don't reach for the Postgres connection strings in Python. [Source: deferred-work.md story-1.3; 1-6 Dev Notes]
- **`raw-scrapes` Storage bucket must exist (private)** before archival runs — flagged as a carry-forward from 1.6. Confirm it exists (or create it in the Supabase dashboard) before a live run; tests don't need it (Storage is faked). [Source: 1-6 Completion Notes carry-forward; README.md]
- **`fights` natural key is order-sensitive** — canonical A/B ordering by slug is now THIS story's responsibility. [Source: schema.ts lines 110–117]
- **Don't `audit fix --force` / don't break pins** when adding deps. [Source: deferred-work.md story-1.3]

### Project Structure Notes — known discrepancies

- **Repo uses `npm`, not `pnpm`**, and the Python package is a **standalone `uv` project** under `packages/ingest/` (not a JS/Node workspace member). Architecture docs describe an aspirational pnpm-workspace layout — repo reality wins. Don't add pnpm or a JS workspace. [Source: 1-6 Project Structure Notes; memory `arch-docs-vs-repo-reality`]
- **All new files stay under `packages/ingest/`:** `ingest/sources/ufcstats.py` (NEW), `ingest/parsers/ufcstats.py` (NEW), `ingest/models.py` (EDIT stub), `ingest/db.py` (EDIT), `ingest/run.py` (EDIT), `ingest/sources/__init__.py` (EDIT), `tests/fixtures/*.html` (NEW), `tests/test_parsers.py` (NEW), `tests/conftest.py` + `tests/test_run.py` (EDIT). Never use `app/` or create `src/`. [Source: project-structure-boundaries.md lines 169–183]

### References

- [Source: epics.md#Story-1.7 lines 593–607] — story + acceptance criteria
- [Source: epics.md lines 204–208, 218, 233 — AR7/AR8/AR11/AR15/AR24; line 180 — NFR-I2]
- [Source: app/lib/db/schema.ts lines 37–184] — tables, natural-key unique indexes, CHECK constraints, enums, trigger note
- [Source: supabase/seed.sql] — seeded `ufc` league row (resolve `league_id` by slug)
- [Source: packages/ingest/ingest/sources/base.py] — `IngestSource` ABC, `FetchTarget`/`RawDocument`, `RateLimiter`, `fetch_and_archive`, `build_http_client`
- [Source: packages/ingest/ingest/{db.py, storage.py, models.py, config.py, observability.py, run.py}] — foundation modules to extend
- [Source: packages/ingest/ingest/sources/__init__.py lines 13–16] — `SOURCES` registry (the stub line to replace)
- [Source: packages/ingest/pyproject.toml] — deps (selectolax, pydantic v2, supabase, httpx, structlog), ruff/black/mypy-strict/pytest config
- [Source: packages/ingest/tests/conftest.py] — `FakeStorage`, `ingest_env` fixtures; add `FakeDB`
- [Source: architecture/implementation-patterns-consistency-rules.md lines 36–38, 99, 100, 122–128, 146–147, 228] — Python/Pydantic naming, wire-vs-DB, parse-don't-validate, error handling
- [Source: architecture/core-architectural-decisions.md lines 9, 23–24, 27, 63] — AR5 stack, AR8 provenance, raw archive, URL slug scheme
- [Source: _bmad-output/implementation-artifacts/1-6-build-python-ingest-worker-foundation.md] — foundation story + carry-forwards
- [Source: deferred-work.md] — 1.3/1.4 connection + env learnings

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context)

### Debug Log References

- Full gate (run via `uv run` in `packages/ingest/`): `ruff check .` ✅ · `black --check .` ✅ (25 files) · `mypy ingest` (strict) ✅ (no issues, 15 source files) · `pytest` ✅ **42 passed**.
- Environment note: `uv` repeatedly attempted to re-sync a corrupted `cryptography` dist-info and tripped a Windows/OneDrive directory lock on `.venv/.../sboms`. Worked around by running the gate with `uv run --no-sync` once the environment was resolved; this is an env-state issue, not a code defect.

### Completion Notes List

- Story was found already implemented on disk (prior in-progress session) with all task boxes unchecked. This session **verified** the implementation against every AC and the full quality gate rather than rewriting working code; all tasks confirmed complete and checked off.
- **AC1** ✅ `ingest/db.py::IngestRepository` upserts events/fighters/fights/rounds via PostgREST `upsert(..., on_conflict=<natural key>)` — `league_id,slug` (fighters/events), `event_id,fighter_a_id,fighter_b_id` (fights), `fight_id,fighter_id,round_number` (rounds). FK ordering leagues→fighters→events→fights→rounds; surrogate ids read back from the upsert representation.
- **AC2** ✅ Every fact row stamps `data_source="ufcstats"` + resolved `league_id` (`resolve_league_id("ufc")`, self-sufficient — selects or creates the league, never hardcodes the UUID). Asserted in `test_run.py`.
- **AC3** ✅ Pydantic v2 `Parsed*` models are the source→DB boundary; per-target (`run.py`) and per-bout (`sources/ufcstats.py`) `try/except` log + skip malformed records and continue. `test_run_skips_failing_target_without_aborting` proves the run still finalizes `success`.
- **AC4** ✅ `ingest_runs` lifecycle: `start_run` (status=`running`) → `finish_run` (status `success`/`failed`, `finished_at`, `records_processed`, `error`). Asserted for both success and systemic-failure paths.
- **AC5** ✅ selectolax parsers verified against committed **real** UFCStats fixtures (30–58 KB each: events-list, event-detail, fight-detail, fighter-detail) in `tests/fixtures/`. Happy-path + malformed-skip paths covered in `test_parsers.py`.
- **Task 0 (anti-bot challenge solver)** ✅ Pure-Python SHA-256 proof-of-work solver (`sources/_challenge.py`) wired into the shared `_get()`/`fetch_and_archive()` fetch layer so all sources benefit and `ExampleSource` is unaffected; bounded brute-force + single retry (raises `ChallengeError`, never loops). Covered by `test_challenge.py`.
- Out-of-scope items left untouched as specified: `revalidate.py` remains the 1.9 `NotImplementedError` stub; no cron/CI wiring (1.8); no new migrations; `app/` untouched.
- Carry-forward (live run only, not needed for tests): create the private **`raw-scrapes`** Supabase Storage bucket before the first live ingest.

### File List

NEW:
- packages/ingest/ingest/sources/ufcstats.py
- packages/ingest/ingest/sources/_challenge.py
- packages/ingest/ingest/parsers/ufcstats.py
- packages/ingest/tests/test_parsers.py
- packages/ingest/tests/test_challenge.py
- packages/ingest/tests/fixtures/events_list.html
- packages/ingest/tests/fixtures/event_detail.html
- packages/ingest/tests/fixtures/fight_detail.html
- packages/ingest/tests/fixtures/fighter_detail.html

EDIT:
- packages/ingest/ingest/models.py
- packages/ingest/ingest/db.py
- packages/ingest/ingest/run.py
- packages/ingest/ingest/sources/base.py
- packages/ingest/ingest/sources/__init__.py
- packages/ingest/tests/conftest.py
- packages/ingest/tests/test_run.py

## Change Log

| Date | Change |
|---|---|
| 2026-06-12 | Story 1.7 implemented end-to-end (UFCStats source: anti-bot solver, selectolax parsers, Pydantic v2 models, PostgREST `ON CONFLICT` upserts, `ingest_runs` lifecycle, real-fixture parser tests). Verified against all 5 ACs; gate green (ruff/black/mypy-strict/42 pytest). Status → review. |
| 2026-06-12 | Code review (3 adversarial layers): all 5 ACs PASS. Applied 5 patches — rounds keyed by fighter uid (not display name); upcoming `_type_first` event row no longer dropped; `pass_challenge` checks POST status; `solve_nonce` rejects difficulty ≤ 0; dense `bout_order` over kept rows. Added 4 regression tests. 4 items deferred (see Review Findings / deferred-work.md). Gate green (ruff/black/mypy-strict/**46 pytest**). Status → done. |
