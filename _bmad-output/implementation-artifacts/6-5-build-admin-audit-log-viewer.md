# Story 6.5: Build /admin/audit Log Viewer

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer or compliance reviewer**,
I want **a searchable audit log of ingest runs and admin actions**,
so that **I can investigate "what changed and when" without querying the DB directly** (FR7).

## Acceptance Criteria

AC1 is the epic's. AC2–AC10 are the guardrails this repo needs to make it real, grounded in an exhaustive grep of every current `audit_log` write site (listed in Dev Notes) rather than invented ones. **Read "The traps" before `dev-story`** — the two sharpest ones are the pagination cursor (timestamp is not unique, unlike every prior cursor-paginated page in this repo) and the NULL `actor_id`/`target_id` rows left behind by account deletion's anonymization.

1. **The epic's.** Given the `audit_log` table receives entries from ingest and admin actions, when I navigate to `/admin/audit` as an admin, then the page lists audit entries paginated by timestamp DESC, and filters allow restricting by `actor_id`, `actor_role`, `action`, `target_table`, and date range, and each entry expands to show the full payload JSON, and export-to-CSV action lets me extract a filtered audit log for offline review, and the page enforces admin-only access via Story 6.1.
2. **Admin gate is `requireAdminStrict`, not the weaker `requireAdmin`.** This page exposes real operational and compliance data (exactly the `/admin/ingest` precedent, not `/admin/cache`'s) — a revoked or banned admin must lose access at the next request, not when their JWT expires.
3. **Filter option lists come from the database, not a hardcoded enum.** `action`, `actor_role`, and `target_table` each get their dropdown options via a `SELECT DISTINCT` query (same pattern as `fetchWeightClasses()` in `fighters-directory.ts`), not a literal list baked into the UI. A hardcoded list would silently go stale the next time a story adds a new action string (6.6, Epic 7, ...) — this page must stay correct without a code change every time that happens. As of this story, the real distinct `action` values in the data are: `admin.role.granted`, `admin.role.revoked`, `admin.ingest.rerun`, `admin.cache.purge`, `account.data_export.requested`, `account.deletion.requested`, `account.deletion.purged` (full write-site list in Dev Notes) — these ground the UI's expectations and tests, but the query must not hardcode them.
4. **Pagination uses a composite `(timestamp, id)` keyset cursor, not a single-column one.** Every existing cursor-paginated page in this repo (`/{league}/fighter`) cursors on a single unique column (`fighters.slug`). `audit_log.timestamp` is **not** unique — multiple rows can share a timestamp (e.g. a transaction that writes more than one row, or two admin actions in the same millisecond) — so a single-column `timestamp < cursor` condition can silently skip or duplicate rows at a page boundary. The cursor must encode both `timestamp` and `id` (`audit_log`'s primary key, from `baseColumns` — stable and unique) and compare as a row: `(timestamp, id) < (cursorTimestamp, cursorId)` ordered `DESC, DESC`. Postgres supports row-wise comparison directly (`WHERE (col_a, col_b) < (:a, :b)`); use that, not an `OR` expansion.
5. **NULL `actor_id`/`target_id` render gracefully, not as an error.** `purge_deleted_accounts()` (migration `0013`) nulls both columns on existing rows as part of a hard-delete's anonymization — the one sanctioned mutation against this table's otherwise append-only convention. A row with a null `actor_id` is normal, expected data (not corruption), and must display as something like "—" or "(anonymized)", never crash the row or the filter.
6. **`actor_id` filter is exact-match, not fuzzy.** It's a UUID column; the filter input accepts a UUID and matches it exactly (reuse the existing `isUuid()` helper from `app/lib/utils/isUuid.ts` to validate before querying — an invalid/partial UUID is simply ignored as a filter, not passed to the database, mirroring `fighters-directory.ts`'s own defensive filter-parsing).
7. **Date range filters `timestamp`, inclusive, using date-only inputs.** `dateFrom`/`dateTo` search params are plain `YYYY-MM-DD`; parsed as the start of `dateFrom`'s day and the end of `dateTo`'s day (UTC) so a reviewer picking "2026-12-01 to 2026-12-01" gets that whole day, not zero rows.
8. **CSV export respects the current filters and a hard row cap — it is not an unbounded dump.** It calls the same filtered query (no separate, divergent code path) and caps at a fixed maximum row count (Open Question 2) rather than streaming the entire table. Properly escaped per RFC 4180 (quote values containing commas, quotes, or newlines; double embedded quotes) — there is no existing CSV helper anywhere in this codebase (confirmed by grep; Story 5.8's `dataExport.ts` is JSON-only) to extend, so this is new, small, and purpose-built — do not reach for a CSV library for one call site.
9. **No new `audit_log` write sites, no new actions, no payload redaction added.** This story is read-only against the table. Every current write site already writes a `payloadJsonb` shape that's safe to display as-is (confirmed by reading `exportRequests.ts`, `deleteAccount.ts`, `adminCache.ts`, `adminIngest.ts`, and migrations `0013`/`0014`): `status`/`bytes`, `stage`/`outcome`, cache purge `mode`/`tags`/`paths`, ingest `source`/run metadata. None contain secrets or raw PII beyond a user id already stored unredacted elsewhere in this table. Do not add a redaction/allowlist layer that nothing here asks for.
10. **Not cached.** Like `/admin/ingest`'s `getIngestDashboard`, the query must **not** use `"use cache"` — this is live operational/compliance data for admins, and the `/admin` proxy already sets `Cache-Control: private, no-store` on the response. Tests + typecheck/lint/prettier/vitest green; `next build` once.

## Tasks / Subtasks

- [x] Task 1: Query layer — `app/lib/db/queries/auditLog.ts` (AC: 3, 4, 5, 6, 7, 10)
  - [x] 1a. `AuditLogFilters` interface: `actorId?`, `actorRole?`, `action?`, `targetTable?`, `dateFrom?`, `dateTo?` (all strings from `searchParams`), `cursor?: { timestamp: string; id: string }`.
  - [x] 1b. `getAuditLogPage(filters, pageSize = PAGE_SIZE)`: builds `and(...)` conditions from whichever filters are present (skip absent ones, same style as `fighters-directory.ts`), applies the composite `(timestamp, id) < (cursor.timestamp, cursor.id)` row comparison via `sql` when a cursor is given, orders `desc(auditLog.timestamp), desc(auditLog.id)`, fetches `pageSize + 1` to detect `nextCursor` without a count query (reuse the exact pattern from `getFighterDirectoryPage`). No `"use cache"`. The `pageSize` parameter (not in the original sketch) is what lets the CSV export route reuse this exact function instead of a second, divergent query path (AC8).
  - [x] 1c. `fetchDistinctActions()`, `fetchDistinctActorRoles()`, `fetchDistinctTargetTables()`: each a `selectDistinct` against `auditLog`, mirroring `fetchWeightClasses()`.
  - [x] 1d. Tests: filter combinations (including the `actorId` UUID-validation short-circuit and the date-range inclusivity), the composite cursor actually produced from the last row of a page, pagination across a timestamp tie (two rows with an identical `timestamp`, different `id` — the case a single-column cursor would get wrong), and a NULL `actor_id`/`target_id` row round-tripping without error.
- [x] Task 2: CSV builder — `app/lib/admin/auditCsv.ts` (AC: 8)
  - [x] 2a. A small, from-scratch `toAuditCsv(rows: AuditLogEntry[]): string` — header row (the 9 `audit_log` columns, `payloadJsonb` serialized as a single JSON-string cell), RFC 4180 escaping (quote a cell containing `,`, `"`, or a newline; double any embedded `"`). `AUDIT_EXPORT_ROW_CAP = 5000` (Open Question 2) also lives here, next to the builder it bounds.
  - [x] 2b. Tests: a value containing a comma, a quote, a newline, and a NULL field each round-trip correctly; the header constant is checked against the real `auditLog` schema column `.name`s (not just against itself), so a future column rename is caught, not silently mismatched.
- [x] Task 3: `/admin/audit` page (AC: 1, 2, 3, 5, 6, 7)
  - [x] 3a. `app/admin/audit/page.tsx` + `AuditLogContent.tsx` split (mirrors `/admin/ingest`'s `page.tsx`/`IngestDashboardContent.tsx`): `page.tsx` sets `metadata` (`noindex`, title) and wraps `AuditLogContent` in `<Suspense>`; `AuditLogContent` calls `requireAdminStrict()` first, reads `searchParams`, calls `getAuditLogPage` plus the three distinct-value fetches, renders the table.
  - [x] 3b. Each row: `timestamp` (via `AdminJobStatus.tsx`'s existing `formatUtc()`, reused rather than re-implemented), `actorId`/`actorRole` (or "—" when null), `action`, `targetTable`/`targetId` (or "—" when null), a `<details>`/`<summary>` expand control (same convention as `AdminJobStatus.tsx`'s own "Inspect" rows) revealing the full `payloadJsonb` pretty-printed in a `<pre>`.
  - [x] 3c. **Deviation from the original sketch, by design, not an oversight**: `AuditFilterBar` is a plain server-rendered `<form method="get">`, not a `"use client"` component mirroring `FilterChips.tsx`. `FilterChips`'s instant-apply chip toggle fits a handful of discrete choices (weight class, gender, status); this page mixes a free-text UUID and a date range, which don't suit a toggle-on-click chip, and an internal review tool doesn't need the fighter directory's snappier UX. A plain GET form needs no client JS, no `useSearchParams`, and gets "any filter change resets pagination" for free — submitting a GET form always replaces the whole query string, so a prior `cursorTs`/`cursorId` is dropped automatically without `FilterChips`'s explicit `params.delete("cursor")` call. Dropdown options come from the server-fetched distinct lists, passed as props.
  - [x] 3d. "Load more" `<Link>` using `nextCursor`, encoded as two plain query params, `cursorTs`/`cursorId` (Open Question 3, recommended answer) — not JS-driven infinite scroll, matching the fighter directory's convention.
  - [x] 3e. Updated `app/admin/AdminHome.tsx`: replaced the "Audit log — coming in Story 6.5" placeholder `<li>` with a real `<Link href="/admin/audit">`.
- [x] Task 4: CSV export endpoint (AC: 8, 2)
  - [x] 4a. `app/api/admin/audit/export/route.ts`: `GET`, re-validates admin via `requireAdminAction()` (cookie-based; a Route Handler, so no layout gate applies) and returns `forbiddenResponse()` on failure — **this is the first real call site for `forbiddenResponse()`**, which existed and was tested (`app/lib/auth/admin.test.ts`) but had never actually been wired into a route before this story. Parses the same filter query params as the page (shared `parseAuditFilters()` helper in `app/lib/admin/auditFilters.ts` — written once, used by both, so the two can never silently diverge on what a query string means), calls `getAuditLogPage(filters, AUDIT_EXPORT_ROW_CAP)` **once** (not a loop — the `pageSize` parameter added in Task 1b makes this a single query, not N round trips), builds the CSV via `toAuditCsv`, returns it with `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="audit-log.csv"`, and `Cache-Control: private, no-store`.
  - [x] 4b. An "Export CSV" link on `/admin/audit` pointing at that endpoint with the current filters appended as query params (plain `<a>` to a GET URL — no client-side fetch/blob-download machinery needed for a same-origin, cookie-authed download), plus a static caption ("Capped at 5,000 rows for the current filters") so the cap is always visible up front rather than only discoverable by being surprised by a truncated file.
  - [x] 4c. Tests: a non-admin request gets the same 404-empty-body shape as every other `forbiddenResponse()` use; an admin request gets a CSV body with the correct headers (`Content-Type`, `Content-Disposition`, `Cache-Control`) and content; filter query params are forwarded to the query layer; the export calls `getAuditLogPage` with exactly `AUDIT_EXPORT_ROW_CAP` (5000) as `pageSize`, not the page viewer's smaller `PAGE_SIZE`.
- [x] Task 5: Docs (AC: none directly — supports 2, 3, 8)
  - [x] 5a. New `docs/admin-audit.md` (mirrors `docs/admin-ingest.md`'s structure): what the page shows, the filter semantics (especially the NULL-after-anonymization behavior and the UUID-exact-match rule for `actorId`), the CSV export's row cap and why, a link back to `docs/runbook/admin-access.md`.
  - [x] 5b. `docs/runbook/admin-access.md`'s "Related" list: added `docs/admin-audit.md`.
- [x] Task 6: Verification (AC: 10)
  - [x] 6a. `npm run typecheck`, `npm run lint`, `npx prettier --write` (then `--check`), `npm test -- --run` — **1808/1809 passing, 1 pre-existing unrelated failure** in `trackers.test.tsx` (same one carried since at least 6.2's review — left alone, not this story's to fix). 54 new tests added across 8 files; one pre-existing `AdminHome.test.tsx` test updated (its assertion that "6.5 is still a placeholder" is no longer true) and one ambiguous `getByText` query in a new test fixed (both "admin.cache.purge" the dropdown option and "admin.cache.purge" the table cell matched before scoping to `{ selector: "td" }`).
  - [x] 6b. `next build` — clean, exit 0. `/admin/audit` renders `◐` (Partial Prerender), the same tier as `/admin/ingest` and `/admin/cache`; `/api/admin/audit/export` renders `ƒ` (Dynamic), the same tier as the other `/api/*` routes. No route/tier budget regression.

## Dev Notes

### Scope boundaries (do not expand)

- In: a new read-only query module against the existing `audit_log` table, a new admin page with filters/pagination/expand, a new from-scratch CSV builder, a new CSV export Route Handler, docs, the `AdminHome.tsx` link update.
- Out: any new `audit_log` write site or new `action` string (none of this story's own actions should ever appear as a filter option — this page reads, it does not write to its own subject), payload redaction (AC9 — nothing in the real data needs it today), the operational runbooks (6.6 — `docs/runbook/ingest-failure.md` etc. are not this story's job, though `docs/admin-audit.md`'s own existence is), any change to how `purge_deleted_accounts()` anonymizes rows (this story only has to *display* the result gracefully, not change the anonymization logic itself), a general-purpose CSV library dependency (one small hand-written function is enough for one call site), real-time/live updates to the log (no polling/websocket — a manual refresh is enough, unlike `/admin/ingest`'s `IngestAutoRefresh`, since an audit trail is reviewed, not watched for live incidents).

### What exists today (read these before editing)

- **`audit_log` schema** (`app/lib/db/schema.ts`): `id`, `createdAt`/`updatedAt` (baseColumns), `timestamp` (event time, `defaultNow()`), `actorId` (uuid, nullable), `actorRole` (text, nullable), `action` (text, NOT NULL, dotted convention like `admin.cache.purge`), `targetTable` (text, nullable), `targetId` (uuid, nullable), `payloadJsonb` (jsonb, nullable), `requestId` (uuid, nullable).
- **Every current write site**, found by grepping `auditLog`/`audit_log` across `app/` and `supabase/migrations/`:
  - `admin.role.granted` / `admin.role.revoked` — migration `0014_admin_role_audit.sql`'s `audit_admin_role_change()` trigger on `auth.users`; `actorRole = coalesce(nullif(auth.role(), ''), 'system')`; `actorId = auth.uid()` (NULL when run from the SQL editor, dashboard, or service role).
  - `admin.ingest.rerun` — `app/lib/ingest/rerun.ts`'s `RERUN_ACTION`, written by `app/actions/adminIngest.ts`; `actorRole: "admin"`; `payloadJsonb: { source, ...payload }`.
  - `admin.cache.purge` — `app/lib/ingest/cachePurge.ts`'s `AUDIT_ACTION_CACHE_PURGE`, written by `app/actions/adminCache.ts`; `actorRole: "admin"`.
  - `account.data_export.requested` — `app/lib/account/exportRequests.ts`'s `AUDIT_ACTION_EXPORT_REQUESTED`; `actorRole: "user"`; `payloadJsonb: { status, bytes? }`.
  - `account.deletion.requested` — `app/lib/account/deleteAccount.ts`'s `AUDIT_ACTION_DELETION_REQUESTED`; `actorRole: "user"`.
  - `account.deletion.purged` — SQL-only, migration `0013_account_deletion.sql`'s `purge_deleted_accounts()` SECURITY DEFINER function; `actorRole: "system"`; both `actorId` and `targetId` NULL; `targetTable: "users"`; `payloadJsonb: {}`. **This same function also runs `UPDATE audit_log SET actor_id = NULL WHERE actor_id = rec.id` (and the same for `target_id`)** against every *other* historical row belonging to the deleted user — the one sanctioned mutation of this otherwise append-only table.
- **Cursor pagination precedent**: `app/[league]/fighter/page.tsx` + `app/lib/db/queries/fighters-directory.ts` (`getFighterDirectoryPage`, `PAGE_SIZE = 24`, `gt(fighters.slug, filters.cursor)`, fetch `PAGE_SIZE + 1` to detect `nextCursor`, a `str()` searchParam-flattening helper, `buildNextPageUrl()`). Its cursor is single-column because `fighters.slug` is unique — **`audit_log.timestamp` is not**, so this story's cursor cannot just copy that shape verbatim (AC4).
- **Filter-UI precedent**: `app/components/composite/FilterChips.tsx` — a `"use client"` component reading `useSearchParams()`, writing filter changes via `router.replace()` with `params.delete("cursor")` on every change, wrapped in `<Suspense>` by its parent page.
- **Admin-gate precedent**: `requireAdmin()` (claim-only, `/admin/cache`) vs. `requireAdminStrict()` (claim + current DB role, `/admin/ingest` — used because it exposes operational data). This page is the same category as `/admin/ingest`, so it uses `requireAdminStrict()` (AC2).
- **`forbiddenResponse()`** (`app/lib/auth/admin.ts`) exists and is unit-tested but has never been called from an actual Route Handler before this story — this story's export endpoint is its first real consumer.
- **No CSV helper exists anywhere** in this codebase (confirmed by grep). `app/lib/account/dataExport.ts` (Story 5.8) is JSON-only (`DataExport` interface, `AUDIT_LIMIT = 500`).
- **No existing Route Handler sets `Content-Disposition`** (confirmed by grep) — `app/api/revalidate/route.ts` and `app/api/search/suggestions/route.ts` both return plain JSON. This story's export endpoint is the first file-download-shaped response in the repo.

### The traps

1. **Do not reuse `fighters-directory.ts`'s single-column cursor shape unchanged.** `fighters.slug` is unique; `audit_log.timestamp` is not. Copying `gt(col, cursor)` verbatim here will intermittently skip or duplicate rows whenever two audit rows share a timestamp (plausible: a `tx.insert` alongside another write in the same transaction, or two admin actions seconds apart that `defaultNow()` rounds the same way). Use the composite `(timestamp, id)` row comparison (AC4).
2. **Do not crash or silently drop rows with NULL `actor_id`/`target_id`.** These are not malformed data — they are the deliberate, documented result of `purge_deleted_accounts()`'s anonymization (migration `0013`). A reviewer investigating "what changed" needs to still see the row (action, timestamp, payload), just without a resolvable actor.
3. **Do not hardcode the filter dropdown values.** They will go stale the moment any future story adds a new `action` string — query `DISTINCT` instead (AC3), exactly as `fetchWeightClasses()` already does for an analogous "give me the real values, not a guess" problem.
4. **Do not let the CSV export run unbounded.** A filter that matches the whole table (e.g. no filters at all) must not try to serialize an ever-growing table into one HTTP response. Cap it (Open Question 2) and make the cap visible, not silent.
5. **Do not add `"use cache"` to the query.** This is the same mistake the `/admin/ingest` precedent already warns against in its own query file's comment — admin operational/compliance data must always be live, never cached across requests, since a revoked admin's access and a just-written audit row both need to be current on the next render.
6. **Do not add a new Sentry/Slack-adjacent concern here.** Story 6.4 is operational alerting (an engineer gets paged); this story is the audit **trail** (what happened, for review). They're deliberately separate concerns — don't conflate them by, say, trying to surface audit-log row counts as a Sentry metric.

### Previous story intelligence (6.1–6.4)

- 6.1 established `requireAdmin`/`requireAdminStrict`/`requireAdminAction` and the admin-gating precedent this story reuses outright — no new auth primitive needed.
- 6.2/6.3 established the `page.tsx` + `XxxContent.tsx` split and the "query module lives in `app/lib/db/queries/`, no `"use cache"` for admin operational data" convention.
- 6.4 is unrelated in subject (operational alerting vs. audit trail) but reaffirms the project's "verify every concrete value against real code before writing the AC/tests, never invent" discipline — followed here for the 7 real `action` values and the anonymization-mutation nuance.

### Git intelligence

Branch `dev`. Prior commits: `6b933f1` (6.1–6.3, combined), `922e5fc` (6.4). This story's commit (once requested) should follow the same `feat(6.5): …` convention, colocated tests, prettier, lefthook — no migration needed (no schema change; this story is read-only against `audit_log`).

### Testing standards

Vitest 4 + Testing Library 16 (unchanged). Baseline: **1760/1761 passing, 1 pre-existing unrelated failure** (`trackers.test.tsx`, carried since at least 6.2's review — do not attempt to fix it here). New tests should follow the existing query-module test style (see `app/lib/db/queries/ingestRuns.test.ts`/`fighters-directory` tests, if present, for the DB-mocking convention already in use) rather than inventing a new one.

### Build / environment cautions

- `next build` once, at the end.
- Never read `.env*`. No new env vars.
- This story is pure TypeScript/Next — no Python package is touched, so none of 6.4's `uv`-unavailable caveats apply here.

### Latest tech notes

- Postgres row-wise comparison (`WHERE (a, b) < (x, y)`) is standard SQL and exactly matches lexicographic `(timestamp DESC, id DESC)` ordering — no need for an `OR` expansion (`a < x OR (a = x AND b < y)`), though either is correct; the row-comparison form is shorter and what Drizzle's raw `sql` tag can express directly.
- `next/cache`'s `cacheTag`/`cacheLife`/`"use cache"` are deliberately **not** used here (AC10) — this is the same "operational data must stay live" call already made for `/admin/ingest`.

### Open Questions — need Calvin's call before `dev-story`

1. **Page size.** Recommended: reuse `PAGE_SIZE = 24` (the fighter directory's constant) for consistency, unless an audit reviewer is expected to scan far more rows per page — an audit log is usually denser scrolling than a fighter roster. Alternative: 50, if 24 feels too chatty for a table-shaped view (vs. the fighter directory's card grid).
2. **CSV export row cap.** Recommended: **5,000 rows**, with the response (or an accompanying header/UI note) making clear when the cap was hit, so a reviewer doesn't mistake a truncated export for a complete one. Alternative: a lower cap (e.g. 1,000) if even 5,000 is judged too slow for one request given how this table will grow; or no cap at all plus a background/async export job if truly unbounded exports are needed — explicitly over-engineered for what this story asks for, not recommended now.
3. **Cursor encoding in the URL.** Recommended: two plain query params, `cursorTs` (ISO timestamp string) and `cursorId` (uuid) — human-readable in the URL bar, trivially parsed, no new encoding scheme. Alternative: a single opaque base64 token bundling both, if Calvin prefers not to expose raw timestamp/id values in a shareable URL (low stakes here, since this is an admin-only page already behind `requireAdminStrict`).
4. **Table vs. card layout.** Recommended: a plain HTML `<table>` (dense, scannable, matches what a compliance reviewer expects from a log viewer) rather than the fighter directory's card-grid pattern. Alternative: cards, for visual consistency with the rest of `/admin`, if Calvin prefers that over a denser table.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (`claude-sonnet-5`)

### Debug Log References

None.

### Completion Notes List

- **All 4 Open Questions resolved using the recommended answer**, per Calvin's "use recommended":
  (1) page size = 24 (`PAGE_SIZE`, same as the fighter directory); (2) CSV export row cap = 5,000
  (`AUDIT_EXPORT_ROW_CAP`), made visible via a static caption next to the Export CSV link rather
  than a dynamic truncation check; (3) cursor encoded as two plain query params, `cursorTs`/
  `cursorId`; (4) a plain `<table>`, not a card grid.
- **One deliberate deviation from the original task sketch**: `AuditFilterBar` is a server-rendered
  `<form method="get">`, not a `"use client"` component mirroring `FilterChips.tsx`'s instant-apply
  chip pattern. Reasoning is in Task 3c above — the short version is that this page's filters (a
  free-text UUID, a date range) don't suit click-to-toggle chips, and a plain GET form gets
  "any filter change resets the cursor" for free (a GET form submission always replaces the whole
  query string) without needing `useSearchParams`, `router.replace()`, or a `<Suspense>` boundary
  just for the filter bar.
  - **One deliberate simplification of the original task sketch**: `getAuditLogPage()` gained a
  `pageSize` parameter (not in the original Task 1b text) specifically so the CSV export route
  could call it once with `pageSize = AUDIT_EXPORT_ROW_CAP` instead of looping page-by-page to
  reach the cap — one query instead of ~200, and still "the same filtered query, no divergent code
  path" (AC8), since it's the identical function either way.
- **Ground truth, not invention**: every `action` value, `actorRole` value, and the NULL-after-
  anonymization behavior documented in Dev Notes were confirmed by reading the real write sites
  (`exportRequests.ts`, `deleteAccount.ts`, `adminCache.ts`, `adminIngest.ts`, migrations `0013`/
  `0014`) before writing any code — the filter dropdowns themselves still query `DISTINCT` at
  runtime rather than hardcoding that list, so they stay correct as new actions are added later.
- **The composite `(timestamp, id)` keyset cursor** (AC4) is tested explicitly for the timestamp-tie
  case (`auditLog.test.ts`'s "gives two same-timestamp rows distinct cursors via the id tiebreaker"),
  the one scenario a naive copy of the fighter directory's single-column cursor would get wrong.
- **TS gate**: typecheck/lint/prettier clean. Full suite: 1808/1809 passing (1 pre-existing unrelated
  `trackers.test.tsx` failure, carried since at least Story 6.2's review — untouched). 54 new tests
  across 8 new test files; `AdminHome.test.tsx` had one pre-existing test updated (it asserted 6.5
  was "still a placeholder", which stopped being true) and one new test's ambiguous `getByText` query
  was scoped with `{ selector: "td" }` after a real collision with the filter dropdown's own option
  text for the same action string. `next build` clean, exit 0 — `/admin/audit` renders `◐`
  (Partial Prerender, same tier as `/admin/ingest`/`/admin/cache`), `/api/admin/audit/export`
  renders `ƒ` (Dynamic, same tier as the other `/api/*` routes). This story touches no Python
  package, so none of 6.4's `uv`-unavailable caveats apply here.
- Not done, out of scope for this story: a live/manual browser check of `/admin/audit` against the
  real database (every verification above is `npm test`/`next build`, not a browser session) — no
  story this session has had Calvin do that for a *new* page before code review, consistent with
  6.2/6.3's own "browser check NOT done" notes at this same stage.

### Code Review (medium, post-implementation)

Three nits, all fixed:
1. **CSV formula injection** (`auditCsv.ts`): a cell starting with `=`, `+`, `-`, or `@` was exported
   as-is, which Excel/Sheets reads as a formula when the CSV is opened there. Fixed: such cells get a
   leading apostrophe before RFC 4180 quoting, forcing text interpretation without changing the
   visible value. 4 new tests.
2. **Stale filter dropdown** (`AuditFilterBar.tsx`): the actorRole/action/targetTable `<select>`s
   only rendered options from the live DISTINCT query, so a filter value still in the URL but no
   longer in that list (a renamed/retired action) silently rendered as "Any" even though the query
   layer was still applying it server-side. Fixed with a `withCurrent()` helper that keeps the
   active value in the options list regardless. 2 new tests.
3. **Missing test coverage** (`auditLog.test.ts`): the cursor-validation path had a test for an
   invalid id but none for an unparseable timestamp. The production guard (`Number.isNaN` check)
   already existed and needed no change; added the missing test.

Full gate re-run after fixes: typecheck/lint/prettier clean, 1979/1980 tests passing (same
pre-existing unrelated `trackers.test.tsx` failure).

### File List

**New:**
- `app/lib/db/queries/auditLog.ts`, `app/lib/db/queries/auditLog.test.ts`
- `app/lib/admin/auditCsv.ts`, `app/lib/admin/auditCsv.test.ts`
- `app/lib/admin/auditFilters.ts`, `app/lib/admin/auditFilters.test.ts`
- `app/components/composite/AuditFilterBar.tsx`, `app/components/composite/AuditFilterBar.test.tsx`
- `app/admin/audit/page.tsx`, `app/admin/audit/page.test.tsx`
- `app/admin/audit/AuditLogContent.tsx`, `app/admin/audit/AuditLogContent.test.tsx`
- `app/api/admin/audit/export/route.ts`, `app/api/admin/audit/export/route.test.ts`
- `docs/admin-audit.md`

**Modified:**
- `app/admin/AdminHome.tsx` (real `/admin/audit` link, replacing the Story 6.5 placeholder)
- `app/admin/AdminHome.test.tsx` (updated the now-stale "6.5 is still a placeholder" assertion)
- `docs/runbook/admin-access.md` ("Related" list)
