# Story 1.6: Build Python Ingest Worker Foundation

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer**,
I want **a Python ingest worker package scaffolded with HTTP fetching, raw HTML archival, and a pluggable source abstraction**,
so that **a UFCStats implementation can be plugged in without rewriting the worker plumbing**.

## Acceptance Criteria

[Source: epics.md#Story-1.6, lines 576–591]

1. **Given** the monorepo workspace layout (AR30), **when** I scaffold `packages/ingest/` with `pyproject.toml`, `Dockerfile`, and the directory structure from the Architecture project-structure section, **then** the package installs and runs as a standalone Python project. [Source: architecture/project-structure-boundaries.md lines 169–183; epics.md line 585]
2. **And** the worker uses `httpx` for HTTP fetching with **rate limiting (1–2 req/sec)** and a **custom `User-Agent`**. [Source: epics.md line 586; architecture/core-architectural-decisions.md line 9 (AR5)]
3. **And** an **`IngestSource` abstract base class** defines the contract for adding sources (so UFCStats in Story 1.7 plugs in without touching the plumbing). [Source: epics.md line 587; NFR-I2]
4. **And** raw HTML fetched is archived to **Supabase Storage** at `raw-scrapes/{source}/{date}/{url-hash}.html` (AR10). [Source: epics.md line 588; architecture/core-architectural-decisions.md line 27]
5. **And** **`supabase-py`** is configured for database writes (client construction + connection only — no upserts yet). [Source: epics.md line 589]
6. **And** **structured JSON logs** with `request_id` are emitted (AR24). [Source: epics.md line 590; architecture/implementation-patterns-consistency-rules.md lines 149–152]
7. **And** the **Sentry SDK** is wired with **`BRAWLIQ_ENV`** environment-tagging. [Source: epics.md line 591; architecture/core-architectural-decisions.md line 79]

## Scope guardrails (read before coding)

- **In scope:** the `packages/ingest/` scaffold + the *plumbing modules* (`config`, `observability`, `storage`, `db`, `sources/base`, `run` CLI skeleton) + a stub/example source proving the `IngestSource` contract + unit tests for the plumbing (mock HTTP/Storage/Sentry — no live network). The package must **import, lint, type-check, and `python -m ingest.run --help` cleanly**.
- **OUT of scope — belongs to Story 1.7 (UFCStats source):** the real UFCStats `IngestSource` implementation, the HTML **parsers** (`parsers/`), Pydantic **record models** (`ParsedFight`/`ParsedFighter`), and the **`ON CONFLICT DO UPDATE` upserts** keyed by natural keys (AR11). Story 1.6 builds the *contract and the write client*, **not** the writes. [Source: epics.md lines 593–607]
- **OUT of scope — belongs to Story 1.8:** the GitHub Actions cron workflow (`cron-ingest-daily.yml`), the daily schedule, and Sentry→Slack alert routing. 1.6 only *wires the Sentry SDK*; it does not schedule or alert. [Source: epics.md lines 609–620]
- **OUT of scope — belongs to the first web story that renders remote avatars (Story 1.10, not here):** the `next.config.ts` `images.remotePatterns` follow-up logged against "1-6" in `sprint-status.yaml`. That is a **Next.js/web** config item; Story 1.6 is **Python-only** and cannot address it. Re-home it to the fighter-page route story; do not touch `next.config.ts` in this story. [Source: sprint-status.yaml 2026-06-09 follow-up; this story's package is `packages/ingest/`]
- **OUT of scope:** the `/api/revalidate` call (the `revalidate.py` module). A placeholder module/signature is fine, but the HMAC-signed call is exercised in Story 1.7/1.8 once there is data to revalidate. [Source: epics.md line 588 omits revalidate; AR13]

## Tasks / Subtasks

- [x] **Task 1: Scaffold `packages/ingest/`** (AC: 1) — *do first*
  - [x] 1.1: Create the directory tree exactly per the architecture project-structure section: `packages/ingest/{pyproject.toml, Dockerfile, ingest/{run.py, config.py, observability.py, storage.py, db.py, revalidate.py, sources/__init__.py, sources/base.py, parsers/__init__.py, models.py}, tests/{__init__.py, fixtures/}}`. [Source: architecture/project-structure-boundaries.md lines 169–183]
  - [x] 1.2: `pyproject.toml` — package name `ingest`, **Python `>=3.12`**, managed by **`uv`** (the project's stated Python tool — `uv run python -m ingest.run`). Dev deps: **Ruff + Black + mypy** (the project's Python linters/formatter/types) + `pytest` + `pytest-httpx` (or `respx`) for mocking. Configure `[tool.ruff]`, `[tool.black]`, `[tool.mypy]` (strict). [Source: architecture/project-structure-boundaries.md line 379; architecture/implementation-patterns-consistency-rules.md lines 37, 169]
  - [x] 1.3: Runtime deps (pin latest stable via `uv add`; major lines below): `httpx`, `selectolax`, `pydantic` (**v2**), `supabase` (supabase-py **v2**), `sentry-sdk`, and a JSON-logging lib (**`structlog`** recommended). [Source: architecture/core-architectural-decisions.md lines 9, 24; epics.md lines 586–591; "Latest Tech" notes below]
  - [x] 1.4: `Dockerfile` — slim Python 3.12 base, install via `uv`, entrypoint `python -m ingest.run`. Containerized for Railway/Fly deploy (Story 1.8 wires CI). [Source: architecture/core-architectural-decisions.md line 73; project-structure-boundaries.md line 382]
  - [x] 1.5: `README.md` in `packages/ingest/` documenting `uv sync` + `uv run python -m ingest.run --help` + the env vars (Task 2).
- [x] **Task 2: `config.py` — typed env config** (AC: 2, 4, 5, 7)
  - [x] 2.1: Load config from env via a **Pydantic v2 `BaseSettings`** model. Required: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BRAWLIQ_ENV`. Optional: `SENTRY_DSN`, `INGEST_USER_AGENT`, `INGEST_RATE_LIMIT_RPS` (default 1.5), `RAW_SCRAPES_BUCKET` (default `raw-scrapes`).
  - [x] 2.2: **Supabase keys — use the NEW key scheme.** The worker authenticates with the **secret** key (`sb_secret_…`), server-side only — **never** the legacy `service_role`/`anon` keys. `SUPABASE_URL` is the same project URL the web app uses (value of `NEXT_PUBLIC_SUPABASE_URL`). [Source: memory `supabase-new-api-keys`; CONTRIBUTING.md "Supabase API keys"; .env.example `SUPABASE_SECRET_KEY=sb_secret_…`]
  - [x] 2.3: Fail fast with a clear message if a required var is missing (mirror the `client.ts`/`drizzle.config.ts` precedent of an explicit throw, not a silent `undefined`). [Source: app/lib/db/client.ts; drizzle.config.ts]
  - [x] 2.4: Add the new vars to the committed **`.env.example`** with placeholder values + a one-line comment each (Python-services block). Do not commit real secrets. [Source: architecture/project-structure-boundaries.md line 372]
- [x] **Task 3: `observability.py` — JSON logging + Sentry** (AC: 6, 7)
  - [x] 3.1: Configure **structured JSON logging, one event per line**, with required fields `timestamp` (ISO 8601), `level`, `message`, `service` (`"ingest"`), `request_id`, plus arbitrary context. Generate a `request_id` (uuid4) **per ingest run** and bind it to the logger context. [Source: architecture/implementation-patterns-consistency-rules.md lines 149–152 (AR24)]
  - [x] 3.2: Initialize **Sentry SDK** with the DSN from config and **tag the environment with `BRAWLIQ_ENV`** (`sentry_sdk.init(dsn=..., environment=settings.brawliq_env)`). No-op gracefully when `SENTRY_DSN` is unset (local dev). [Source: epics.md line 591; architecture/core-architectural-decisions.md line 79]
  - [x] 3.3: Expose a `get_logger()` / `init_observability(request_id)` helper the rest of the package uses. Separate log context from user-facing messages. [Source: architecture/implementation-patterns-consistency-rules.md line 128]
- [x] **Task 4: `sources/base.py` — `IngestSource` ABC** (AC: 3)
  - [x] 4.1: Define `IngestSource(ABC)` with the **contract** a source must implement, e.g. `source_name: str` (the `data_source` value written to every row — AR8), and async methods like `async def discover(self, since: date) -> Iterable[FetchTarget]` and `async def fetch_and_archive(self, target) -> RawDocument`. Keep the surface minimal but sufficient that Story 1.7's UFCStats source plugs in with **no plumbing changes** (NFR-I2). Document each method.
  - [x] 4.2: The base class **owns the shared plumbing** so sources don't re-implement it: rate-limited `httpx.AsyncClient` (1–2 req/sec via an async limiter), the custom `User-Agent`, retry/backoff, and the call into `storage.archive_raw()`. Subclasses implement only *what to fetch and how to interpret* — not *how to fetch/archive*. [Source: epics.md line 586–587; "altitude" — generalize the mechanism, don't special-case per source]
  - [x] 4.3: Provide a tiny **example/stub source** (e.g. `ExampleSource`) used only by tests to prove the contract end-to-end against a mocked HTTP server. (The real UFCStats source is Story 1.7.)
- [x] **Task 5: `storage.py` — raw HTML archive** (AC: 4)
  - [x] 5.1: `async def archive_raw(source: str, url: str, html: str) -> str` — compute the object key `raw-scrapes/{source}/{date}/{url-hash}.html` (`date` = UTC `YYYY-MM-DD`, `url-hash` = sha256 hex of the URL), upload to the Supabase Storage bucket via supabase-py, return the storage path. Idempotent (upsert/overwrite same key). [Source: epics.md line 588; architecture/core-architectural-decisions.md line 27]
  - [x] 5.2: **The `raw-scrapes` bucket must exist** (private). It does **not** exist yet (`supabase/` has only `migrations/` + `seed.sql`). Either create it via the Supabase dashboard and **document the step in the package README**, or add an idempotent create-bucket call guarded for first run. Note the **90-day retention** policy (indefinite for events) as a documented operational concern — do not implement lifecycle rules in this story. [Source: architecture/core-architectural-decisions.md line 27; verified: no bucket configured in repo]
- [x] **Task 6: `db.py` — supabase-py write client** (AC: 5)
  - [x] 6.1: Construct and expose the supabase-py `Client` from `SUPABASE_URL` + `SUPABASE_SECRET_KEY`. Provide a thin accessor (e.g. `get_db()`); do **not** implement table upserts (Story 1.7). Mirror the web client's lazy/singleton spirit so cold starts don't open redundant connections. [Source: epics.md line 589; deferred-work.md story-1.3 "eager module-scope connection"]
  - [x] 6.2: Document that **writes happen outside Drizzle**, so `updated_at` is maintained by the DB **`set_updated_at()` trigger** (migration 0001), and every fact row must later carry `data_source` (AR8) + `league_id` (AR7) — enforced in Story 1.7, noted here so the write layer is designed for it. [Source: app/lib/db/schema.ts lines 16–25, 44; supabase/migrations/0001_set_updated_at_trigger.sql]
- [x] **Task 7: `run.py` — CLI entrypoint skeleton** (AC: 1, 6)
  - [x] 7.1: `python -m ingest.run` CLI (argparse or `typer`) accepting `--source <name>` and `--since <YYYY-MM-DD>` (and `--help`). For 1.6 it: loads config, inits observability (new `request_id`), resolves the named source from a registry, and runs a **no-op / dry-run** loop (real fetching is per-source in 1.7). Exit non-zero on config/init failure. [Source: architecture/project-structure-boundaries.md lines 174, 379; epics.md line 602 shows the 1.7 invocation shape]
  - [x] 7.2: A source **registry** maps `--source` name → `IngestSource` subclass, so adding a source is one registration line (NFR-I2). [Source: epics.md line 587]
- [x] **Task 8: Tests** (AC: 1–7) — `packages/ingest/tests/`
  - [x] 8.1: Plumbing unit tests with **mocked HTTP** (`pytest-httpx`/`respx`) and **mocked Supabase Storage/DB** — no live network, no live Supabase. Cover: rate limiter enforces ≤2 req/sec; `User-Agent` header is sent; `archive_raw` builds the correct `raw-scrapes/{source}/{date}/{hash}.html` key; JSON log lines contain the required fields incl. `request_id`; `config` fails fast on missing required env; the `ExampleSource` satisfies the `IngestSource` contract.
  - [x] 8.2: `python -m ingest.run --help` works and `ruff check` / `black --check` / `mypy` are clean. (Wiring a Python job into the GitHub Actions `ci.yml` is **Story 1.8 / deferred** — this story only ensures the commands pass locally.)

## Dev Notes

### Architecture compliance (guardrails the dev MUST follow)

- **Tech stack is fixed (AR5):** Python ingest worker = `httpx` + `selectolax` + **Pydantic v2**, plus `supabase-py` (DB), `sentry-sdk` (errors), JSON logging. Do **not** substitute requests/BeautifulSoup/lxml — `httpx` (async, rate-limited) and `selectolax` are the chosen libraries. [Source: architecture/core-architectural-decisions.md lines 8–9, 24]
- **Python conventions:** files / functions / variables `snake_case`; classes `PascalCase`; constants `SCREAMING_SNAKE_CASE`. Linted by **Ruff + Black + mypy**. (Do NOT write camelCase Python functions — explicitly called out as a violation in the patterns doc.) [Source: architecture/implementation-patterns-consistency-rules.md lines 37, 169, 228]
- **Wire-format vs DB naming:** JSON field names over the wire are `camelCase` (Pydantic `alias_generator=to_camel`); DB columns stay `snake_case`. Relevant when 1.7 builds record models — for 1.6, just know the convention. [Source: architecture/implementation-patterns-consistency-rules.md line 99]
- **Error handling:** domain errors are **typed exceptions**; always log full context, surface friendly messages. Malformed parses (1.7) are logged and skipped without crashing the whole run — design the plumbing so one failure doesn't abort the process. [Source: architecture/implementation-patterns-consistency-rules.md lines 126–128; epics.md line 605]
- **Service boundary:** the ingest worker **owns** `ingest_runs` + the raw-HTML Storage archive; it **writes** canonical fact tables and **pings** `/api/revalidate`. It must never be imported by, or import from, the Next.js app — it is a separate process/package. [Source: architecture/project-structure-boundaries.md lines 246–260]

### File structure (exact locations — do not deviate)

`packages/ingest/` is a **standalone Python package**, sibling to the Next.js app. The canonical tree (architecture lines 169–183):

```
packages/ingest/
├── pyproject.toml
├── Dockerfile
├── README.md
├── ingest/
│   ├── __init__.py
│   ├── run.py            # CLI entrypoint  (Task 7)
│   ├── config.py         # typed env settings (Task 2)
│   ├── observability.py  # JSON logging + Sentry (Task 3)
│   ├── storage.py        # raw HTML archive (Task 5)
│   ├── db.py             # supabase-py client (Task 6)
│   ├── revalidate.py     # placeholder only (1.7/1.8)
│   ├── models.py         # placeholder only (Pydantic records → 1.7)
│   ├── sources/
│   │   ├── __init__.py
│   │   └── base.py       # IngestSource ABC + shared plumbing (Task 4)
│   └── parsers/
│       └── __init__.py   # placeholder only (parsers → 1.7)
└── tests/
    ├── __init__.py
    └── fixtures/         # archived HTML fixtures land here in 1.7
```

### Env vars (add to committed `.env.example`)

| Var | Purpose | Notes |
|---|---|---|
| `SUPABASE_URL` | Supabase project URL for supabase-py | same value as `NEXT_PUBLIC_SUPABASE_URL` |
| `SUPABASE_SECRET_KEY` | server-only DB/Storage auth | **already in `.env.example`** (`sb_secret_…`); new-key scheme, NOT `service_role` |
| `BRAWLIQ_ENV` | Sentry environment tag | e.g. `local` / `preview` / `production` |
| `SENTRY_DSN` | Sentry ingestion DSN | optional; no-op when unset |
| `INGEST_USER_AGENT` | custom UA for scraping | sensible default in code |
| `RAW_SCRAPES_BUCKET` | Storage bucket name | default `raw-scrapes` |

### Project Structure Notes — KNOWN DISCREPANCIES (important)

- **This repo uses `npm`, not `pnpm`.** The architecture project-structure section shows `pnpm-workspace.yaml` / `pnpm-lock.yaml`, but the actual repo is npm-based (`package-lock.json`, `npm run …` scripts). **Do NOT introduce pnpm or a JS workspace.** The Python package is **not** a Node workspace member — it is a standalone `uv`-managed Python project that lives under `packages/ingest/`. Create `packages/` (it does not exist yet). [Verified: no `pnpm-workspace.yaml`, no `packages/` in repo; `package-lock.json` present]
- **This is the first Python in the repo** — there is no existing Python toolchain. You are establishing it: `uv`, Python 3.12+, Ruff/Black/mypy config all originate here. Keep config self-contained in `packages/ingest/` (do not pollute repo root with Python tooling). [Verified: no `*.py` / `pyproject.toml` anywhere]
- **Alias note (JS side, FYI only):** the web app imports via `@/app/...`. Irrelevant to Python, included so you don't confuse the two trees.

### Previous-story intelligence (most relevant: 1.3 DB connection, 1.4 schema)

> The workflow's "previous story" is 1.5 (frontend stat components) — **not relevant** to a Python worker. The load-bearing prior context is Stories **1.3** (Supabase + DB connection) and **1.4** (schema), plus `deferred-work.md`:

- **Connection-pooler vs direct split (from 1.3/1.4):** the web runtime uses the **transaction pooler** (`…pooler.supabase.com:6543`, `prepare:false`); migrations use **`DIRECT_URL`** (port 5432). supabase-py talks to **PostgREST/HTTP** (via `SUPABASE_URL` + secret key), so it does **not** use either Postgres connection string directly — don't reach for `DATABASE_URL`/`DIRECT_URL` in the Python worker. [Source: deferred-work.md story-1.3; CONTRIBUTING.md "DATABASE_URL vs DIRECT_URL"]
- **`updated_at` trigger exists (1.4):** the DB keeps `updated_at` current for **all** writers including this worker (migration 0001) — the worker must not try to manage `updated_at` itself. `audit_log` deliberately has **no** such trigger (append-only, migration 0003). [Source: supabase/migrations/0001, 0003; schema.ts lines 19–24]
- **`fights` natural key is order-sensitive (1.4):** the unique index `(event_id, fighter_a_id, fighter_b_id)` will NOT dedupe an A/B-swapped rematch. Story **1.7** must emit a canonical A/B ordering (e.g. by fighter slug). Not 1.6's job, but design `IngestSource` aware that the source layer owns canonical ordering. [Source: app/lib/db/schema.ts lines 106–114]
- **Fail-fast env precedent:** both `client.ts` and `drizzle.config.ts` throw an explicit, human-readable error on missing env rather than passing `undefined` downstream — `config.py` should do the same. [Source: app/lib/db/client.ts; drizzle.config.ts]
- **Don't `audit fix --force`** on toolchain advisories — a 1.3 learning about not breaking pins; applies equally to pinning Python deps deliberately. [Source: deferred-work.md story-1.3]

### Latest tech information (verify exact pins with `uv add` at implementation time)

Knowledge cutoff is Jan 2026; resolve exact latest-stable versions when adding. Target major lines:
- **`httpx`** — async client; use `httpx.AsyncClient`. Rate-limit with an async limiter (e.g. a small semaphore + sleep, or `aiolimiter`) at **1–2 req/sec**; set the custom `User-Agent` on the client `headers`.
- **`selectolax`** — fast HTML parsing (parsers are 1.7; only declare the dep here).
- **`pydantic` v2** — `BaseSettings` now lives in **`pydantic-settings`** (separate package in v2). Add `pydantic-settings` for `config.py`.
- **`supabase` (supabase-py) v2** — `create_client(url, key)`; Storage via `client.storage.from_(bucket).upload(...)`. Confirm the current upload/upsert signature against docs (use Context7 / supabase-py docs) — the API has changed across 2.x.
- **`sentry-sdk` v2** — `sentry_sdk.init(dsn=..., environment=...)`.
- **`structlog`** — JSON renderer (`structlog.processors.JSONRenderer`) for one-event-per-line logs; bind `request_id` via `structlog.contextvars`.

> Prefer **Context7** (`resolve-library-id` → `query-docs`) for supabase-py, httpx, and pydantic-settings current APIs rather than relying on memory — supabase-py's Storage API in particular has shifted across 2.x releases.

### Testing standards

- **No live network / no live Supabase in tests.** Mock `httpx` (`pytest-httpx` or `respx`) and the supabase-py client. [Source: AC#1; architecture/core-architectural-decisions.md line 78 — CI runs unit tests]
- Tests live in `packages/ingest/tests/`, mirroring module names. `fixtures/` is reserved for archived HTML (populated in 1.7).
- Gate locally: `ruff check`, `black --check`, `mypy`, `pytest`. Wiring these into GitHub Actions CI is **Story 1.8 / deferred** — note it, don't build it here.

### References

- [Source: epics.md#Story-1.6 lines 576–591] — story + acceptance criteria
- [Source: epics.md#Story-1.7 lines 593–607, #Story-1.8 lines 609–620] — scope boundaries (what is NOT 1.6)
- [Source: architecture/project-structure-boundaries.md lines 169–183, 246–260, 369–383] — package tree, service boundaries, dev workflow
- [Source: architecture/core-architectural-decisions.md lines 8–9, 24, 27, 73, 79] — AR5 stack, Pydantic, raw-scrape archive, hosting, monitoring
- [Source: architecture/implementation-patterns-consistency-rules.md lines 37, 99, 126–128, 149–152, 169, 228] — Python naming, wire vs DB naming, error handling, JSON logging (AR24), linters
- [Source: prd.md lines 54–61, 148, 173, 180, 198–199, 206] — FR1/FR3/FR7, NFR-R2/O3/I2, AR5/AR9
- [Source: app/lib/db/schema.ts, supabase/migrations/0001, 0003] — schema, triggers, fights natural-key ordering
- [Source: deferred-work.md] — 1.3/1.4 connection + env learnings
- [Source: CONTRIBUTING.md "Supabase API keys", memory `supabase-new-api-keys`] — new key scheme
- [Source: sprint-status.yaml] — the `images.remotePatterns` follow-up logged on "1-6" is mis-homed (web, not ingest); re-home to the fighter-page story

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (1M context)

### Debug Log References

- Toolchain: `uv` was not installed; added it via `pip install uv` (uv 0.11.19) — reversible, pip-compatible. Python 3.12.7.
- `uv pip install` initially targeted the Anaconda base env; re-ran with `--python ./.venv/Scripts/python.exe` to install into the project venv. Gate is run via `./.venv/Scripts/python.exe -m {pytest,ruff,black,mypy}`.
- mypy: supabase **does** ship types (not stub-less as assumed) — `get_db().storage` is `SyncStorageClient`, which structurally conflicts with our minimal `StorageClient` protocol. Resolved by making `StorageClient.from_` positional-only and `cast(...)` at the single call site in `run.py` (we only use the `from_` slice).

### Completion Notes List

Implemented the ingest worker **foundation** (plumbing only — UFCStats source/parsers/upserts are Story 1.7, per the scope guardrails). All 7 ACs satisfied:

- **AC#1** `packages/ingest/` scaffolded (pyproject + Dockerfile + dir tree); installs editable; `python -m ingest.run --help` works.
- **AC#2** `httpx.Client` with custom `User-Agent` + `RateLimiter` (1–2 req/sec, configurable). **Design note:** the worker is **synchronous** — a polite, serialized scraper gains nothing from async at this layer; simpler to type-check and test.
- **AC#3** `IngestSource` ABC owns the shared fetch/archive plumbing; subclasses implement only `discover()`. `ExampleSource` proves the contract; a name→class registry makes adding a source one line (NFR-I2).
- **AC#4** `storage.archive_raw` → `raw-scrapes/{source}/{date}/{sha256(url)}.html`, idempotent upsert. **Bucket `raw-scrapes` must be created (private) — documented in README; not yet created in Supabase.**
- **AC#5** `db.get_db()` builds the supabase-py client from `SUPABASE_URL` + secret key (cached singleton). Upserts deferred to 1.7.
- **AC#6** `observability` emits one-line JSON logs (structlog) with `timestamp`/`level`/`message`/`service`/`request_id` (AR24); fresh `request_id` per run.
- **AC#7** Sentry SDK initialized with `environment=BRAWLIQ_ENV`; no-op when `SENTRY_DSN` unset.

**Gate (all green):** ruff ✓ · black ✓ · mypy (strict) ✓ · pytest **18 passed** · CLI `--help` ✓. JS-side gate unaffected: prettier ✓ · eslint ✓ (`packages/ingest` added to `.prettierignore`).

**Carry-forward for review / 1.7:** create the `raw-scrapes` Storage bucket; the `images.remotePatterns` item once logged on "1-6" is a web concern (re-homed to 1.10); fights A/B canonical ordering belongs to the UFCStats source.

### File List

**New — `packages/ingest/`:**
- `pyproject.toml`, `Dockerfile`, `README.md`, `.gitignore`
- `ingest/__init__.py`, `ingest/config.py`, `ingest/observability.py`, `ingest/storage.py`, `ingest/db.py`, `ingest/revalidate.py` (placeholder), `ingest/models.py` (placeholder), `ingest/run.py`
- `ingest/sources/__init__.py`, `ingest/sources/base.py`, `ingest/sources/example.py`
- `ingest/parsers/__init__.py` (placeholder)
- `tests/__init__.py`, `tests/conftest.py`, `tests/test_config.py`, `tests/test_observability.py`, `tests/test_storage.py`, `tests/test_sources.py`, `tests/test_run.py`, `tests/fixtures/.gitkeep`

**Modified (repo root):**
- `.env.example` — added ingest worker block (`SUPABASE_URL`, `BRAWLIQ_ENV`, optional tuning vars)
- `.prettierignore` — exclude `packages/ingest`

## Change Log

- 2026-06-09: Implemented Story 1.6 (Python ingest worker foundation). New standalone `packages/ingest/` package; all 7 ACs met; full Python gate + JS gate green. Status → review.
- 2026-06-09: Code review (review → done). No blocking defects; 5 minor/latent findings deferred (see deferred-work.md "code review of story-1.6"): fetch_and_archive decode/re-encode (→1.7), RateLimiter double-monotonic, logger cache, `--since` default (→1.7 discover filter), raw-scrapes bucket (operational carry-forward). Gate confirmed green.
