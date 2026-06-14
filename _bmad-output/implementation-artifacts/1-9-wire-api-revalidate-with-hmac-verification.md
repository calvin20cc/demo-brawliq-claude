# Story 1.9: Wire /api/revalidate with HMAC Verification

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **system**,
I want **a signed cache-invalidation endpoint that the ingest worker and admin dashboard can call after data writes**,
so that **CDN-cached fighter, event, and fight pages reflect new data within seconds of the underlying DB change**.

## Acceptance Criteria

[Source: epics.md#Story-1.9, lines 626–640]

1. **Given** the canonical schema and ingest worker exist (Stories 1.4, 1.7), **when** the ingest worker calls `POST /api/revalidate` with a JSON body listing affected paths/tags and an HMAC `Authorization: Bearer <token>` header, **then** the Route Handler at `app/api/revalidate/route.ts` verifies the HMAC against `REVALIDATE_SECRET` with a 60-second timestamp window.
2. **And** valid requests invoke `revalidatePath` for each path and `revalidateTag` for each tag in the request body.
3. **And** invalid HMACs (wrong signature, expired timestamp, missing header) receive a `401` response shaped as an RFC 7807 problem document (AR14).
4. **And** the endpoint accepts an `idempotency-key` request header and de-dupes calls within a 24-hour window — a repeat call with the same key within 24h returns `200` without re-invalidating (AR18).
5. **And** the ingest worker's `revalidate.py` module implements `revalidate_paths` — replacing the current `NotImplementedError` stub — and is called from `run.py` after every successful UPSERT batch (i.e., after a successful run). [Source: revalidate.py lines 1–19; run.py]

## Scope guardrails (read before coding)

- **In scope (TS):** (a) `app/api/revalidate/route.ts` — POST handler with HMAC verification + idempotency; (b) a Drizzle migration adding a `revalidate_idempotency_keys` table for 24h dedup; (c) Zod for request body parsing (AR14); (d) Vitest unit tests for the route handler.
- **In scope (Python):** (a) implement `revalidate.py` — HMAC token generation + `httpx.post` call; (b) add `REVALIDATE_SECRET` + `REVALIDATE_URL` to `config.py` Settings; (c) call `revalidate_paths` in `run.py` after a successful run; (d) pytest tests for `revalidate.py`.
- **OUT of scope:** Slack/Sentry alerting changes (Story 6.4). Admin UI for manual cache purge (Story 6.3 — the admin dashboard will call the same endpoint but that's deferred). Fighter/event/fight page routes (Story 1.10+). ML service calling this endpoint (Epic 4).
- **No Redis.** Architecture explicitly defers Redis/in-app cache to post-MVP. Use a Postgres table (`revalidate_idempotency_keys`) for 24h dedup — requires one new Drizzle migration. [Source: architecture core-architectural-decisions.md — "no Redis or in-app cache in MVP"]

## Tasks / Subtasks

- [x] **Task 1: New Drizzle migration — `revalidate_idempotency_keys` table** (AC: 4)
  - [x] 1.1: Add a Drizzle schema entry for `revalidate_idempotency_keys`: columns `(id uuid PK default gen_random_uuid(), key text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`. Follow existing schema conventions in `app/lib/db/schema.ts` (snake_case columns, `timestamptz`, UUID PK). [Source: app/lib/db/schema.ts conventions; implementation-patterns-consistency-rules.md]
  - [x] 1.2: Run `npx drizzle-kit generate` to produce the migration SQL, then apply it to local/Supabase. Add an index on `expires_at` for the TTL query. [Source: drizzle.config.ts; supabase/migrations/ pattern]
  - [x] 1.3: Add a cleanup helper (called inside the route handler, not a cron) that deletes `expires_at < now()` rows before each upsert check — keeps the table small without a separate job.

- [x] **Task 2: Route Handler — `app/api/revalidate/route.ts`** (AC: 1, 2, 3, 4)
  - [x] 2.1: **Read `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` and `node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md` before writing any code** (AGENTS.md requirement — Next.js 16.2.6 has breaking changes from training data). Key: use `import { revalidatePath, revalidateTag } from 'next/cache'`; export a named `POST` function accepting `(request: Request)`. [Source: node_modules/next/dist/docs/…; AGENTS.md]
  - [x] 2.2: Parse and validate request body with Zod. Schema: `{ paths?: string[], tags?: string[] }` (both optional but at least one required; max 50 entries each to prevent abuse). Return `400` RFC 7807 on Zod failure. [Source: AR14; implementation-patterns-consistency-rules.md "Parse, don't validate"]
  - [x] 2.3: Implement HMAC verification. Token format: `Authorization: Bearer {unix_ts_seconds}.{hex_hmac}` where `hex_hmac = HMAC-SHA256(key=REVALIDATE_SECRET, msg="{unix_ts_seconds}.{raw_body_utf8}")`. Reject if `|Date.now()/1000 - unix_ts| > 60`. Use Node's built-in `crypto.createHmac("sha256", secret)` — no extra library. Return `401` RFC 7807 on any failure (missing header, malformed token, wrong signature, expired). **Do NOT reveal whether the failure was signature vs. expiry in the 401 body — unified "Unauthorized" message.** [Source: AR13; AR14; epics.md line 636]
  - [x] 2.4: Implement idempotency dedup. Read `idempotency-key` header (lowercase per AR pattern). If present: (a) delete expired rows; (b) attempt INSERT into `revalidate_idempotency_keys` with `expires_at = now() + 24h`; (c) if INSERT succeeds → proceed; (d) if unique violation (`23505`) → return `200` immediately with `{ revalidated: false, reason: "duplicate" }`. If header absent → skip dedup, proceed normally. [Source: AR18; epics.md line 639]
  - [x] 2.5: Call `revalidatePath(path)` for each path in `paths[]` and `revalidateTag(tag, "max")` for each tag in `tags[]`. Return `200` with `{ revalidated: true, pathCount: N, tagCount: M }`. [Source: AC#2; epics.md line 637]
  - [x] 2.6: Route Handler must be marked with `export const dynamic = 'force-dynamic'` (it reads request headers/body — must not be statically cached). [Source: node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md caching section]

- [x] **Task 3: Route Handler tests — `app/api/revalidate/route.test.ts`** (AC: 1–4)
  - [x] 3.1: Mock `next/cache` (`vi.mock('next/cache', ...)`) so `revalidatePath`/`revalidateTag` are spies. Mock the Drizzle db client (reuse the `server-only` alias approach from Story 1.4 — see deferred-work note about Vitest + `import "server-only"`). [Source: app/lib/db/client.ts:1; deferred-work.md "import 'server-only' throws in Vitest"]
  - [x] 3.2: Test: valid HMAC + valid body → 200, both revalidate functions called with correct args.
  - [x] 3.3: Test: expired timestamp (> 60s) → 401 RFC 7807.
  - [x] 3.4: Test: wrong HMAC signature → 401 RFC 7807.
  - [x] 3.5: Test: missing `Authorization` header → 401 RFC 7807.
  - [x] 3.6: Test: duplicate `idempotency-key` (mock DB unique violation) → 200 `{ revalidated: false }` without calling revalidate fns.
  - [x] 3.7: Test: invalid Zod body (e.g. empty `paths` and `tags`) → 400 RFC 7807.
  - [x] 3.8: Verify no stack traces leak in any error response. [Source: implementation-patterns-consistency-rules.md "never expose stack traces"]

- [x] **Task 4: Python `revalidate.py` implementation** (AC: 5)
  - [x] 4.1: Replace the `NotImplementedError` stub. New signature: `revalidate_paths(paths: Sequence[str], tags: Sequence[str] = (), *, settings: Settings, logger: BoundLogger) -> None`. Generates an HMAC token matching the TS verifier: `ts = int(time.time()); body = json.dumps({"paths": list(paths), "tags": list(tags)}, separators=(",", ":")); sig = hmac.new(settings.revalidate_secret.encode(), f"{ts}.{body}".encode(), sha256).hexdigest(); token = f"{ts}.{sig}"`. [Source: revalidate.py lines 1–19; AC#1; must match Task 2.3 format exactly]
  - [x] 4.2: POST to `settings.revalidate_url + "/api/revalidate"` using `httpx.post` with `Authorization: Bearer {token}`, `Content-Type: application/json`, `Idempotency-Key: {request_id}` (reuse the ingest `request_id` from `observability.py`), body = the JSON body. Timeout: 10s. Log result at `info`; log non-2xx at `warn` but do NOT raise — a cache-invalidation failure must not abort the ingest run. [Source: run.py patterns; observability.py; implementation-patterns-consistency-rules.md "Communication Patterns — Retries"]
  - [x] 4.3: If `settings.revalidate_url` is unset (`None`/empty), log at `debug` and skip — preserves local dev where the web app isn't running. No exception.

- [x] **Task 5: Update `config.py` — add revalidate env vars** (AC: 5)
  - [x] 5.1: Add to `Settings`: `revalidate_secret: str | None = None` and `revalidate_url: str | None = None`. Both optional — absent = skip revalidation (local dev, CI tests). Document in the class docstring alongside existing fields. [Source: packages/ingest/ingest/config.py]
  - [x] 5.2: Update `.env.example` at repo root: add commented lines `# REVALIDATE_SECRET=<shared-secret>` and `# REVALIDATE_URL=https://your-vercel-app.vercel.app`. DIRECT_URL was already present in the file (deferred-work item already resolved). [Source: deferred-work.md — ".env.example missing DIRECT_URL"]

- [x] **Task 6: Wire `revalidate_paths` call into `run.py`** (AC: 5)
  - [x] 6.1: After `repo.finish_run(...)` in the `finally` block, if `status == "success"` and both `settings.revalidate_url` and `settings.revalidate_secret` are set, call `revalidate_paths(paths=[], tags=["fighters", "events", "fights"], settings=settings, logger=log)`. Pass empty `paths` (no specific fighter pages exist yet — routes land in Story 1.10) and the three coarse-grain tags. [Source: run.py lines 134–144; AC#5]
  - [x] 6.2: Import `revalidate_paths` at the top of `run.py`. The call is in the `finally` block after `finish_run` — do NOT place it inside the `try` where an exception could abort it. [Source: run.py structure]

- [x] **Task 7: Python tests — `packages/ingest/tests/test_revalidate.py`** (AC: 5)
  - [x] 7.1: Mock `httpx.post` (use `respx` or `httpx_mock` — already in the test suite). Test: valid settings → correct HMAC token format `{ts}.{hex}`, correct headers, correct JSON body, no exception on 200.
  - [x] 7.2: Test: non-2xx response (e.g. 401) → logs `warn`, does NOT raise. Run exits 0.
  - [x] 7.3: Test: `revalidate_url` is `None` → function skips, no HTTP call, no exception.
  - [x] 7.4: Test: HMAC correctness — generate token in Python, verify it would pass the TS verifier logic (timestamp within 60s window, correct HMAC computation). Assert `ts` part is close to `int(time.time())` (freeze time via `freezegun` or parametrize). [Source: tests/test_run.py deterministic testing patterns]

- [x] **Task 8: Gate green** (AC: all)
  - [x] 8.1: TypeScript gate: `npm run lint && npm run typecheck && npm run test` — all pass. Verify `route.test.ts` is discovered by Vitest (co-located in `app/api/revalidate/`).
  - [x] 8.2: Python gate (from `packages/ingest/`): `uv run ruff check . && uv run black --check . && uv run pytest`. ⚠️ mypy unrunnable locally (machine crash, same as 1.8) — CI enforces it.
  - [x] 8.3: Confirm `REVALIDATE_SECRET` and `REVALIDATE_URL` are documented in `.env.example` and listed as optional in the ingest README.

## Dev Notes

### CRITICAL: Next.js 16.2.6 — Read the actual docs first

**Per `AGENTS.md`:** this Next.js version has breaking changes from training data. Before writing `route.ts`, read:
- `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`
- `node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md`

Key differences confirmed in those docs:
- Route Handlers use Web `Request`/`Response` (not `NextApiRequest`/`NextApiResponse`) — `export async function POST(request: Request) {}`
- `revalidatePath` and `revalidateTag` import from `'next/cache'` — unchanged
- POST handlers are **not cached** by default — no need for `export const dynamic = 'force-dynamic'` unless you want to be explicit (still add it for clarity — it's harmless)
- `revalidateTag(tag, staleness?)` — second arg sets stale window; omit for default

### HMAC token wire format (Python → TypeScript must agree exactly)

```
Authorization: Bearer {unix_ts_seconds}.{hex_signature}
```

where:
- `unix_ts_seconds` = `int(time.time())` (Python) / `Math.floor(Date.now() / 1000)` (TS)
- `message` = `"{unix_ts_seconds}.{raw_json_body_utf8}"` — the request body as-sent, unmodified
- `signature` = `HMAC-SHA256(key=REVALIDATE_SECRET, msg=message).hexdigest()`

**Python sender** (`revalidate.py`):
```python
import hashlib, hmac, json, time

body = json.dumps({"paths": list(paths), "tags": list(tags)}, separators=(",", ":"))
ts = int(time.time())
sig = hmac.new(settings.revalidate_secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
headers = {"Authorization": f"Bearer {ts}.{sig}", "Idempotency-Key": request_id}
```

**TypeScript verifier** (`route.ts`):
```typescript
import { createHmac, timingSafeEqual } from "crypto";

const [ts, sig] = bearer.split(".");
const now = Math.floor(Date.now() / 1000);
if (Math.abs(now - Number(ts)) > 60) return 401;
const expected = createHmac("sha256", REVALIDATE_SECRET).update(`${ts}.${rawBody}`).digest("hex");
if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return 401;
```

**Important:** Use `crypto.timingSafeEqual` (not `===`) to prevent timing attacks. [Source: AR13; NFR-S security]

### Idempotency key storage

Since Vercel is serverless (no persistent in-process state), use a Postgres table. Table: `revalidate_idempotency_keys`. Unique constraint on `key` column prevents concurrent duplicate-inserts from racing. The route handler should:
1. Try `INSERT INTO revalidate_idempotency_keys (key, expires_at) VALUES ($1, NOW() + '24 hours')`.
2. On `23505` (unique violation) → already seen, return early `200`.
3. Before the INSERT, delete expired rows (`WHERE expires_at < NOW()`) — housekeeping without a cron.

Use Drizzle's `db.insert(...).onConflictDoNothing()` + check rows-inserted == 0 to detect the duplicate case. [Source: AR18; app/lib/db/client.ts; schema.ts patterns]

### Fixing the `import "server-only"` Vitest issue (carry-forward from Story 1.4 deferred-work)

Before writing `route.test.ts`, resolve the known issue from deferred-work.md:
> `import "server-only"` throws in Vitest when `client.ts` is imported as a module — add `"server-only": require.resolve("./node_modules/server-only/empty.js")` to `vitest.config.ts` `resolve.alias`.

If the test file needs to import the Drizzle db client (for mocking the idempotency INSERT), add this alias first. Alternatively, mock the entire db module so `server-only` is never imported at all. [Source: deferred-work.md story-1.3 code review section]

### RFC 7807 error shape (AR14)

All 4xx responses must follow this structure. No deviation:
```json
{
  "type": "about:blank",
  "title": "Unauthorized",
  "status": 401,
  "detail": "Invalid or expired authorization token."
}
```
Never include signature details, stack traces, or which check failed. [Source: implementation-patterns-consistency-rules.md "Format Patterns — API Response Formats"; epics.md AC#3]

### Where `revalidate_paths` is called in the Python run loop

`run.py` structure:
```python
finally:
    repo.finish_run(run_id, status=status, records_processed=records, error=error)
    http_client.close()
    # 1.9: revalidate after a successful run
    if status == "success" and settings.revalidate_url and settings.revalidate_secret:
        revalidate_paths([], tags=["fighters", "events", "fights"], settings=settings, logger=log)
```

Tags `"fighters"`, `"events"`, `"fights"` are coarse-grain — the fighter/event pages don't exist yet (Story 1.10). When pages are built, they'll apply `cacheTag("fighters")` etc. These tags will silently no-op until those pages exist — safe. [Source: run.py lines 134–144; AR12/AR13]

### No fighter-specific path revalidation yet

Story 1.9 only wires the plumbing. Specific paths like `/ufc/fighter/ilia-topuria` can't be enumerated until Story 1.10's DB queries exist. Pass `paths=[]` and coarse `tags` for now. Per-fighter path revalidation is a Story 1.10 concern. [Source: epics.md Story 1.10 lines 642–658]

### TypeScript environment variable

Add `REVALIDATE_SECRET` to the Next.js server environment. It must **never** be prefixed `NEXT_PUBLIC_` (that would bundle it to the client). Access it server-side in the Route Handler as `process.env.REVALIDATE_SECRET`. Fail fast if missing (throw a clear error at handler boot, not a silent empty-string comparison). [Source: core-architectural-decisions.md "Secrets management — never bundled to client"; NFR-S7]

### Previous story intelligence (Story 1.8 — direct predecessor)

- **Story 1.8 is `done`** — the daily cron + CI Python gate + `--since-days` are all live. This story adds the revalidation call as the last piece of the ingest pipeline. [Source: 1-8 story Completion Notes]
- **`revalidate.py` is currently a `NotImplementedError` stub** — it was intentionally deferred from 1.7/1.8. The stub's public signature `revalidate_paths(paths: Sequence[str]) -> None` needs expanding to accept `tags` and the settings/logger dependencies. [Source: revalidate.py lines 15–19]
- **`run.py` `finally` block** currently only calls `finish_run` and `close`. Add the revalidate call there — after `finish_run`, so the DB record is committed before the cache purge fires. [Source: run.py lines 134–144]
- **`httpx` is already a dependency** — don't add it again. `respx` is already in dev deps for mocking. [Source: packages/ingest/pyproject.toml]

### Project structure for the new TS file

```
app/
  api/
    revalidate/
      route.ts          ← NEW (Route Handler)
      route.test.ts     ← NEW (Vitest unit tests)
```

No `page.tsx` in that directory (Route Handlers and page files cannot coexist at the same level). [Source: implementation-patterns-consistency-rules.md "file structure rules"; 15-route-handlers.md "Route Resolution" table]

### References

- [Source: epics.md#Story-1.9 lines 626–640] — story + acceptance criteria
- [Source: epics.md lines 212–221 (AR12, AR13, AR14, AR18)] — caching, HMAC, RFC 7807, idempotency rules
- [Source: packages/ingest/ingest/revalidate.py] — stub to implement
- [Source: packages/ingest/ingest/run.py lines 134–144] — `finally` block where call lands
- [Source: packages/ingest/ingest/config.py] — Settings to extend
- [Source: app/lib/db/schema.ts] — Drizzle schema conventions for migration
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — `import "server-only"` Vitest issue; `.env.example` DIRECT_URL gap
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md] — Route Handler API (Next.js 16.2.6)
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md] — `revalidatePath`/`revalidateTag` API
- [Source: _bmad-output/implementation-artifacts/1-8-schedule-daily-ingest-and-wire-observability.md] — predecessor story
- [Source: memory `supabase-new-api-keys`, `arch-docs-vs-repo-reality`] — secret-key standard; npm/uv reality

## Dev Agent Record

### Agent Model Used

<!-- to be filled by dev agent -->

### Debug Log References

### Completion Notes List

### File List

NEW:
- app/api/revalidate/route.ts
- app/api/revalidate/route.test.ts
- supabase/migrations/XXXX_revalidate_idempotency_keys.sql
- packages/ingest/tests/test_revalidate.py

EDIT:
- app/lib/db/schema.ts (add revalidate_idempotency_keys table)
- packages/ingest/ingest/revalidate.py (implement stub)
- packages/ingest/ingest/config.py (add REVALIDATE_SECRET, REVALIDATE_URL)
- packages/ingest/ingest/run.py (call revalidate_paths after success)
- .env.example (add REVALIDATE_SECRET, REVALIDATE_URL, fix DIRECT_URL gap)
- vitest.config.ts (add server-only alias — if not already present)

## Change Log

| Date | Change |
|---|---|
| 2026-06-13 | Story 1.9 created: HMAC route handler + idempotency table migration + Python revalidate.py implementation + run.py wiring. Status → ready-for-dev. |
