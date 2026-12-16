# Story 5.8: Implement /account/data-export

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an **authenticated user**,
I want **to request an export of my personal data**,
so that **I can take my data with me or audit what BrawlIQ stores about me** (NFR-PR1).

## Acceptance Criteria

AC1–AC6 are the epic's. AC7–AC14 are the guardrails this repo needs to make them work end-to-end. **Where the epic's wording can't be met as written (no email provider, no async worker infrastructure), AC3/AC4/AC5 encode a recommended default — see "Open Questions" and were confirmed by Calvin on 2026-12-15.**

1. **Request page.** A signed-in user opens `/account/data-export` and sees what will be exported, plus a **Request my data** button. Signed-out visitors are already redirected by the proxy (`/account` is in `PROTECTED_PREFIXES`; `/account/*` matches) and the page keeps its own safety-net redirect to `/auth/signin?next=%2Faccount%2Fdata-export`. `noindex`, in `robots.ts` (`/account` already disallowed — verify it covers the sub-path), not in the sitemap.
2. **Server Action enqueues the job.** Submitting calls a Server Action that takes **no user-supplied identifier** (the user comes only from `getCurrentUserId()`), records a `data_export_requests` row and produces the export. Never throws to the client: it returns a discriminated result (`ok` / `rate-limited` / `unauthenticated` / `failed`).
3. **Export contents (JSON).** One JSON file, `schemaVersion: 1`, `generatedAt`, containing: (a) the user's `users` row, (b) all their `follows` (type, target id, created_at, plus the target's name/slug when it still exists — orphans listed without a name, never an error), (c) identity data from Supabase Auth (email, linked provider(s), `created_at`, `last_sign_in_at` — **never** tokens, password hashes or raw provider payloads), (d) the user's own `audit_log` entries (their export requests), (e) a `notes` block: `saved_views` arrive with Growth (G-epic), consent choices live only in the browser cookie `brawliq_consent`, and third-party processors (Vercel Analytics, Sentry — only with consent). Nothing about other users, ever.
4. **Delivery — private signed URL, 24h.** The file is written to a **private** Supabase Storage bucket (`data-exports`) at `<userId>/<requestId>.json` and handed back as a **signed URL that expires in 24 hours** (`createSignedUrl(path, 86400, { download: … })`). Recommended default: the link is shown **on the page** (and still works after a reload until it expires, re-signed on render for the remaining time) instead of emailed. _See Open Question 1 — the epic's "I receive an email" has no provider to send it._
5. **Synchronous generation.** The export is small (profile + ≤500 follows), so the Server Action builds and uploads it inside the request; the "job" is the `data_export_requests` row (`pending → ready | failed`). No queue/worker/Edge Function is introduced. _See Open Question 2._
6. **Rate limit: 1 per 24h per user** — enforced atomically in the database (per-user advisory lock + a check of the user's non-failed requests in the last 24h inside one transaction), so two concurrent clicks can't both pass. A **failed** attempt does not consume the allowance. The page shows when the next export is allowed.
7. **Audit log.** Every accepted request writes an `audit_log` row: `action = "account.data_export.requested"`, `actor_id` = user, `actor_role = "user"`, `target_table = "users"`, `target_id` = user, `request_id` = the `data_export_requests.id`, `payload_jsonb` = `{ status, bytes }` (no PII, no URL). Rate-limited attempts are **not** logged as requests. A failure to write the audit row is logged (`console.error`) but never fails or leaks the export.
8. **Security.** The signed URL is a bearer secret: never log it, never put it in an audit payload, never return it to anyone but the authenticated owner; the Storage secret key (`SUPABASE_SECRET_KEY`) stays in `server-only` modules; the bucket is private (no public read, no anon policies); object keys are derived server-side from the verified user id (never from input); a new request deletes that user's previous export object.
9. **Per-user data never enters a cached function.** No `"use cache"`/`cacheTag` anywhere in this feature; the per-user read sits inside `<Suspense>` (cacheComponents).
10. **RLS.** `data_export_requests` has RLS enabled: an owner can `SELECT` their own rows (and `INSERT`/`UPDATE` their own through `withUserContext`); `anon` has nothing. The bucket has no public access. (Migration 0012; live apply needs Calvin's approval — see Task 1.)
11. **UI states.** Idle (never requested), ready (link + expiry + next-allowed time), rate-limited, failed (calm retry copy; failed doesn't consume the allowance), pending (disabled button, `aria-busy`). Real `<form action>` + `useActionState`; one `<h1>`, `<h2>` sections, copy button for the link optional; passes `vitest-axe` in every state; ≥44px targets. `/account` gets a link to this page (5.6 deliberately left it out until now).
12. **No new dependency.** Uses `@supabase/supabase-js` (already installed) with the existing new-style `SUPABASE_SECRET_KEY` (not the legacy `service_role`); no email SDK. `package.json` unchanged.
13. **Story 5.9 hooks.** Deleting an account must also remove the user's export objects: the table cascades with `users` (`ON DELETE CASCADE`); expose a small `deleteUserExports(userId)` helper (used here on replace) that 5.9 can call. Do not build deletion here.
14. **Tests + gate.** Unit tests for the export builder, the rate limit (incl. concurrency/failed-doesn't-count), the Server Action (every result variant, no URL logging), the storage helper, the page and form states; typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Migration 0012 — `data_export_requests` + private bucket (AC: 6, 10, 13)
  - [x] 1a. Hand-author `supabase/migrations/0012_data_export_requests.sql` (**do NOT run `db:generate`** — snapshots exist only through 0007, it would re-emit 0008–0011). `CREATE TABLE "data_export_requests"` (`id uuid pk default gen_random_uuid()`, `created_at`/`updated_at` timestamptz default now(), `user_id uuid not null → users(id) ON DELETE CASCADE`, `status` text/enum `pending|ready|failed` default `pending`, `storage_path text`, `bytes integer`, `expires_at timestamptz`, `error text`), index `(user_id, created_at desc)`, the `set_updated_at` trigger (function exists since 0001 — don't recreate it), RLS **enabled** with owner-only policies (`SELECT/INSERT/UPDATE` where `user_id = auth.uid()`; no `DELETE`, nothing for `anon`), and `INSERT INTO storage.buckets (id, name, public) VALUES ('data-exports','data-exports', false) ON CONFLICT (id) DO NOTHING` (guard with a note: if `storage.buckets` can't be written from the migration role, create the private bucket in the dashboard and document it instead). No storage policies — only the secret key touches the bucket.
  - [x] 1b. Add the journal entry in `supabase/migrations/meta/_journal.json`: `idx 12`, `when` **greater than 1793131336359** (0011's), tag `0012_data_export_requests`. Mirror the table in `app/lib/db/schema.ts` by hand (`dataExportRequests`, `DataExportRequest` types in `types.ts`).
  - [x] 1c. Extend the schema/migration tests the way 0011's were (table exists in the schema, RLS statements present, owner-only policies, no anon policy, journal order/`when` strictly increasing).
  - [x] 1d. **HALT for Calvin's approval before applying 0012 to the live Supabase project** (a write to shared infrastructure) — propose a rolled-back verification of the policies like 5.3/5.4. Never print or read `.env*`.
- [x] Task 2: Export builder (AC: 3, 8)
  - [x] 2a. `app/lib/account/dataExport.ts` (`server-only`): `buildDataExport(userId)` → the JSON object of AC3. Reads `users`/`follows` through `withUserContext(userId, fn, { ensureUser: false })`; resolves follow target names with public `db` reads **after** the callback (batch `inArray`, guard empty arrays — `inArray(col, [])` is invalid SQL; reuse `getFollowsList` from 5.6 if its shape fits, otherwise a thin query), reads the user's `audit_log` rows (`actor_id = userId`) via `db` and identity data via the admin client (Task 3). Whitelist fields explicitly — never spread a row or an auth user object.
  - [x] 2b. `dataExport.test.ts`: shape/`schemaVersion`; follows incl. an orphan; empty account (no follows); never includes another user's rows (assert the rendered where-clauses with `PgDialect().sqlToQuery`); never includes tokens/hashes/raw metadata; whitelist behaviour with extra fields on the mocked rows.
- [x] Task 3: Storage + signed URL (AC: 4, 8, 13)
  - [x] 3a. `app/lib/supabase/admin.ts` (`server-only`): `createAdminClient()` from `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY` (`auth: { persistSession: false, autoRefreshToken: false }`); throw a clear error if either env var is missing (callers map it to `failed`). Never imported by a client component.
  - [x] 3b. `app/lib/account/exportStorage.ts` (`server-only`): `EXPORT_BUCKET = "data-exports"`, `EXPORT_TTL_SECONDS = 86_400`; `exportPath(userId, requestId)`; `uploadExport(userId, requestId, json)` (`application/json`, `upsert: false`); `signExportUrl(path, expiresInSeconds)` (`createSignedUrl(path, n, { download: "brawliq-data-export.json" })`); `deleteUserExports(userId)` (list `<userId>/` and remove; used on replace and by 5.9). Each returns a result object or throws a typed error — callers never see raw Supabase errors in UI copy.
  - [x] 3c. Tests with a mocked supabase client: bucket + path + TTL are exactly as specced; key derivation uses only the verified id; `download` option set; delete lists then removes; missing env → typed error; the URL is never passed to `console.*`.
- [x] Task 4: Server Action + rate limit + audit (AC: 2, 5, 6, 7, 8)
  - [x] 4a. `app/actions/dataExport.ts` (`"use server"`): `requestDataExport(): Promise<DataExportResult>`. Flow: `getCurrentUserId()` → else `unauthenticated`; `withUserContext` transaction: `pg_advisory_xact_lock(hashtextextended('data_export:' || userId, 0))`, count the user's requests with `status <> 'failed'` and `created_at > now() - interval '24 hours'` → if any, return `rate-limited` with the next-allowed time; else insert a `pending` row. Then **outside** the transaction (public/admin work, not RLS): `buildDataExport` → `deleteUserExports` (previous) → `uploadExport` → mark `ready` (`storage_path`, `bytes`, `expires_at = now()+24h`) → `signExportUrl` → write the audit row via `db`. Any throw after the claim marks the row `failed` (with a short non-PII `error`) and returns `failed`. Result carries `{ url, expiresAt }` only for `ok`. Wrap the whole thing so nothing throws to the client; log failures with `console.error` **without** the URL or any PII.
  - [x] 4b. `audit.ts` helper (or inline) that inserts the AC7 row; its failure is swallowed+logged.
  - [x] 4c. `dataExport.test.ts` (action): every result variant; unauthenticated never reaches the db; rate-limited path doesn't build/upload/audit; the advisory lock + 24h window query are rendered and asserted (`PgDialect`); **failed doesn't consume the allowance** (a `failed` row doesn't block a retry); two concurrent calls → exactly one proceeds (simulate with the lock mock); a failure after the claim marks `failed`; the URL never appears in any `console.error/log` argument or the audit payload; an audit-write failure still returns `ok`.
- [x] Task 5: `/account/data-export` page + form (AC: 1, 9, 11)
  - [x] 5a. `app/account/data-export/page.tsx` (+ `DataExportContent.tsx`, `loading.tsx`): `metadata.robots = { index: false, follow: false }`, one `<h1>`; server component reads the latest request via `withUserContext(..., { ensureUser: false })`; if `ready` and not expired → re-sign for the **remaining** lifetime (never longer than the original expiry) and pass `{ url, expiresAt }`; compute `nextAllowedAt`. Guarded read: a failure renders a calm error line (JSX outside try/catch), signed-out → `redirect("/auth/signin?next=%2Faccount%2Fdata-export")` like the other private pages.
  - [x] 5b. `DataExportForm.tsx` (`"use client"`, `useActionState`): idle / pending (`aria-busy`, disabled) / ready (link as a real `<a href download>` + "expires <time>" + optional copy button) / rate-limited ("You can request another export on …") / failed ("Something went wrong — try again; this didn't count"). Result announced in a polite `aria-live` region. Reuse `Button`/`buttonClasses`; no new styling.
  - [x] 5c. `app/account/AccountContent.tsx`: add a **Data export** link to `/account/data-export` (a real `Link`, ≥44px). Do **not** add a delete link (5.9 owns `/account/delete`). Update its test (the "does not link to export/delete routes" assertion becomes "links to data-export only").
  - [x] 5d. Tests: page redirects when signed out; each state renders the right copy/controls; ready state re-signs with the remaining TTL; expired `ready` row → idle-with-rate-limit-aware copy (and a new request is allowed after 24h); failed read renders the error line; form states + `aria-live`; axe on every state.
- [x] Task 6: Docs (AC: all)
  - [x] 6a. `docs/account-data.md` (short, new): what is exported and what isn't, the bucket + signed-URL + 24h contract, the rate limit, the audit entry, the `SUPABASE_SECRET_KEY` requirement (local + Vercel), why generation is synchronous, how 5.9 must clean up (`deleteUserExports`), and the manual checklist (request → link works → expires; second request within 24h is refused; sign-out/in keeps the state; a different user can't fetch another's file; the bucket is not publicly listable; the audit row exists; a failed attempt can be retried immediately).
  - [x] 6b. One-line pointer from `docs/auth.md` if it lists account pages.
- [x] Task 7: Verification (AC: 14)
  - [x] 7a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. `next build` **once, at the end** (Supabase connection slots — `53300`); `/account/data-export` must be `◐`/`ƒ`, never `○` with user data.
  - [x] 7b. If Calvin approves a live check: apply 0012, then request an export end-to-end (rolled-back/cleaned up as agreed). Otherwise list it under "NOT done" and do **not** claim it.

### Review Findings

- [x] [Review][Patch] A request that dies after the claim (timeout/crash) leaves a `pending` row that counts toward the 24h limit forever → lock-out with no file. Treat `pending` older than 10 minutes as stale (not counted by the claim, `nextAllowedAt` or the page); a fresh `pending` shows "An export is already being prepared…" instead of the "next export on …" copy [app/lib/account/exportRequests.ts, DataExportContent.tsx, DataExportForm.tsx] (blind+auditor+edge)
- [x] [Review][Patch] Failure after the upload leaves a PII file in the bucket, and the old export is deleted BEFORE the new one is confirmed. Reorder: upload → mark ready → sign → THEN best-effort delete older exports (a failed cleanup must not fail the export); if mark-ready/sign throws, remove the just-uploaded object before marking failed [app/actions/dataExport.ts, exportStorage.ts] (blind+auditor+edge)
- [x] [Review][Patch] `markExportReady`/`markExportFailed` can't tell a 0-row update (row gone) from success — `returning` the id and throw when nothing matched [app/lib/account/exportRequests.ts] (edge)
- [x] [Review][Patch] If re-signing a still-valid export fails, the page shows "couldn't reopen your link" AND the rate-limited text with no way forward — skip the rate-limit state when the link is merely unavailable and say to reload [app/account/data-export/DataExportContent.tsx] (edge)
- [x] [Review][Patch] `useActionState` ignores a changed `initialState` (back/refresh, expired link, ended rate-limit window) so a stale link or stale rate-limit text can persist — key `DataExportForm` on the initial state [app/account/data-export/DataExportContent.tsx] (edge)
- [x] [Review][Patch] Link expiry and rate-limit window use two clocks and aren't the same instant (copy says "once it has expired"). Have the claim return the DB `created_at`, set `expires_at = created_at + 24h`, sign for the remaining seconds, and say plainly "You can request another export at that time" in the ready state (AC6/AC11 want next-allowed shown there) [exportRequests.ts, app/actions/dataExport.ts, DataExportForm.tsx, DataExportContent.tsx] (blind+auditor+edge)
- [x] [Review][Patch] The export's `auditLog` is silently capped at 500 rows — add a note to the file when it is truncated [app/lib/account/dataExport.ts] (blind+edge)
- [x] [Review][Patch] `resolveTargets` inner-joins `leagues` for events although no league column is used, so an event with a missing league looks like an orphan — drop the join [app/lib/account/dataExport.ts] (blind+edge)
- [x] [Review][Patch] An Auth-admin read failure aborts the whole export (a data-access right blocked by a non-critical sub-read): degrade to `authIdentity: null` plus a note, keep failing on a missing `users` row [app/lib/account/dataExport.ts] (blind+edge)
- [x] [Review][Patch] `signExportUrl(path)` / `deleteUserExports({keep})` accept arbitrary paths: make `signExportUrl(userId, requestId, ttl)` derive the path itself (defence in depth after the IDOR fix), and validate that `keep` belongs to the user [exportStorage.ts, app/actions/dataExport.ts, DataExportContent.tsx + tests] (blind)
- [x] [Review][Patch] `deleteUserExports` lists at most 1000 objects and could return the `.emptyFolderPlaceholder` entry — paginate and skip dotfiles [exportStorage.ts] (edge)
- [x] [Review][Patch] Failure text stored/logged only redacts URLs; redact UUIDs and emails too and log the sanitised message (not the raw error object with its cause chain) in `recordExportAudit` [app/actions/dataExport.ts, exportRequests.ts] (blind+edge+auditor)
- [x] [Review][Patch] Migration 0012: `ON CONFLICT DO NOTHING` would leave a pre-existing PUBLIC `data-exports` bucket public — use `ON CONFLICT (id) DO UPDATE SET public = false`, and set `file_size_limit` + `allowed_mime_types = {application/json}` on the bucket [supabase/migrations/0012_data_export_requests.sql + migration-0012.test.ts] (blind+edge)
- [x] [Review][Patch] Small gaps: drop the stale `latest.storagePath` truthiness gate (path is derived), give the "Sign in again" link a ≥44px target, pin `noindex` with a page test, axe the ready/pending states, and fix `docs/account-data.md` ("claim runs in one `withUserContext` transaction" → server-side `db.transaction`; no "≤500 follows" claim) [DataExportContent.tsx, DataExportForm.tsx, page test, docs/account-data.md] (auditor+blind)
- [x] [Review][Defer] Expired export objects are never swept from Storage (PII at rest after the link expires; only replaced on the next request or by 5.9) — deferred, already decided (Open Question 5); needs pg_cron/bucket lifecycle
- [x] [Review][Defer] Story 5.9 must take the same advisory lock (`data_export:<userId>`) before deleting an account and then call `deleteUserExports`, or an in-flight export can upload an orphan after deletion — deferred to 5.9 (also a deleted-auth-user JWT yields a generic "failed")
- [x] [Review][Defer] Failed attempts aren't rate limited, so a signed-in user could loop forced failures to drive repeated export work — deferred, add a failure throttle if abused
- [x] [Review][Defer] Alternative design: a route handler that authenticates and 302-redirects to a freshly signed URL (keeps the bearer URL out of the RSC payload and page state) — deferred, current on-page link was the agreed design

## Dev Notes

### Scope boundaries (do not expand)

- In: `/account/data-export` page + Server Action, export builder, Storage upload + 24h signed URL, `data_export_requests` table + private bucket (migration 0012), rate limit, `audit_log` entry, a link from `/account`, docs.
- Out: sending email (no transactional provider exists — G6.2; Open Question 1), an async queue/worker/Edge Function, scheduled cleanup of expired export objects (deferred — only delete-on-replace here), account deletion (5.9) and anonymization, `saved_views` (Growth), an export history UI, admin export tooling, `/privacy` links (5.10), any change to consent/analytics (5.7).

### What exists today (read these before editing)

- `app/account/page.tsx` + `AccountContent.tsx` — minimal: email (or none) + **Sign out**; reads `getClaims()`; redirects to `/auth/signin?next=%2Faccount`. 5.6's test asserts it has **no** links yet — update it. `app/account/` has no sub-routes.
- `app/lib/auth/paths.ts` — `PROTECTED_PREFIXES = ["/home","/follows","/account"]`; `isProtectedPath` matches `/account/data-export` already. `normalizePathname` is shared.
- `app/lib/db/with-user-context.ts` — `withUserContext(userId, fn, { ensureUser })`; inside `fn` use **only** `tx`; the module `db` is `postgres` (bypasses RLS) — use it **outside** the callback for public/admin reads and for the `audit_log` insert.
- `app/lib/db/schema.ts` — `users` (id, email, display_name, timestamps), `follows` (user_id cascade, target_type, target_id; no FK on target_id → orphans), `auditLog` (`baseColumns`, `timestamp`, `actor_id`, `actor_role`, `action`, `target_table`, `target_id`, `payload_jsonb`, `request_id`; append-only by convention/trigger — only insert). `baseColumns` = id/created_at/updated_at.
- `app/lib/db/queries/follows-list.ts` (5.6) — `getFollowsList(userId)` resolves follow targets to names/slugs and counts orphans; the export can reuse the lookup logic.
- `app/actions/follows.ts` — the pattern for a Server Action: verified user, `withUserContext`, `pg_advisory_xact_lock(hashtextextended(userId, 0))` for per-user atomicity, discriminated results, never throws, logs failures.
- `supabase/migrations/` — `0000…0011`; `meta/_journal.json` last entry idx 11 `when` 1793131336359. Migrations are **hand-authored** from 0008 on.
- `@supabase/supabase-js` ^2.117 and `@supabase/ssr` are installed; `app/lib/auth/server.ts` builds the cookie-based publishable-key client. **No** admin/secret-key client exists yet. Env names in use: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL`; the new-style `SUPABASE_SECRET_KEY` is the agreed name for the server-only key (Story 1.3 decision) but is **not referenced by code yet** — confirm it exists locally and on Vercel.
- `app/components/atomic/Button.tsx` (`Button`, `buttonClasses`), `HomeViewTemplate`'s `HomeSectionEmpty` for calm one-line states.

### The traps

1. **Email doesn't exist.** The epic assumes a transactional provider; none is installed and the PRD defers it (NFR-I4 / G6.2, "Growth"). Don't add a provider silently — see Open Question 1. On-screen delivery to the authenticated owner is not weaker than emailing a link to their address.
2. **Rate limit must be atomic and fair.** Check-then-insert races let two tabs both export; use the advisory lock + a single transaction. A failed attempt must not burn the 24h allowance (otherwise a transient Storage error locks the user out for a day) — count only non-`failed` rows.
3. **RLS vs the admin client.** The secret key bypasses RLS **and** Storage policies. Only server code may hold it; derive paths from the verified user id; never accept a path or user id from the request. The bucket must stay private and policy-less.
4. **The URL is a credential.** Don't log it, don't store it (store the **path** and `expires_at`; re-sign on render), don't put it in audit/error text, don't cache it (no `"use cache"`).
5. **`auth.users` is not a Drizzle table here.** Identity data comes from the admin API (`auth.admin.getUserById`) — whitelist `email`, identities' `provider`, `created_at`, `last_sign_in_at`; never spread the object (it contains tokens/metadata you must not export or leak).
6. **`inArray([])`** is invalid SQL (bit 5.5/5.6) — guard every batch lookup.
7. **Migrations.** Hand-authored; journal `when` strictly increasing; `storage.buckets` insert may be restricted — fall back to a documented dashboard step rather than failing the migration. Applying to the live project needs Calvin's approval; `next build` once only.
8. **Account deletion (5.9) later needs the objects gone.** The table cascades with `users`, but **Storage objects do not** — hence `deleteUserExports(userId)`.
9. **Dynamic data under `cacheComponents`.** Per-user read inside `<Suspense>`; don't read cookies in the layout.

### Previous story intelligence (5.7, 5.6, 5.5, 5.4, 5.3)

- 5.3: hand-authored migration conventions, RLS verification via a rolled-back two-user script (needs approval), `withUserContext` rules, trigger-created `users` rows.
- 5.4: Server Action shape — verified user, advisory lock, discriminated result, idempotency, never throw, tests assert rendered SQL not just "was called".
- 5.5/5.6 review lessons: guard the per-user read so a DB failure shows a calm line (JSX outside try/catch); axe tests for **every** state incl. the error/empty line; no `inArray([])`; orphans counted not rendered; reuse `buttonClasses`/`Button`; one source of truth for shared constants.
- 5.7: don't claim browser/network checks you didn't run (list as NOT done); write files with Write/Edit (apostrophes break bash heredocs on this shell); never read `.env*` (the classifier blocks it).
- Known, pre-existing: private-page content components log "cookies() rejects during prerendering" at build (swallowed prerender signals via `getCurrentUserId`/`AccountContent` catch blocks) — don't copy blanket `catch` around dynamic APIs into new server code; keep any such catch narrow.

### Git intelligence

Last commits: `989ea2c` (5.7), `95755df` (5.6), `133e10c` (5.5), `9e048a0` (5.4), `1e4e0bd`/`864164e` (5.3 migration + helper). Conventions: `feat(5.x): …` commits, colocated `*.test.ts(x)`, prettier, lefthook lint+format on commit, one migration per DB story applied only with approval.

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe`; query/action tests in `// @vitest-environment node` with a chainable mock `db`/`tx` and `PgDialect` rendering; mock `server-only`, `@/app/lib/auth/user`, `@/app/lib/db/with-user-context`, `@/app/lib/supabase/admin`, `next/navigation`. CI has no database and no Storage — everything mocks. Baseline before this story: **1182 tests passing**; none may be modified except to extend (`AccountContent.test.tsx`'s link assertion changes by design).

### Build / environment cautions

- `next build` **once**, at the end (`53300` connection slots).
- Live apply of 0012 and any live Storage/Auth-admin check are writes to shared infrastructure — ask Calvin first; the sandbox may block reading `.env.local` (never read it; he can add a permission rule or run the script himself).
- Nothing is committed automatically.

### Latest tech notes

- `supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds, { download })` returns `{ data: { signedUrl }, error }`; `upload(path, body, { contentType, upsert })`; `list(prefix)` + `remove(paths)`. Verify against the installed `@supabase/supabase-js` types before relying on option names.
- `supabase.auth.admin.getUserById(id)` needs the secret key; the new `sb_secret_…` keys work with `createClient(url, secretKey)`.
- React 19 `useActionState(action, initialState)` + `<form action={formAction}>`; Next 16 Server Actions via `"use server"`. Read `node_modules/next/dist/docs/` (AGENTS.md) before relying on any Next API.

### Open Questions — RESOLVED 2026-12-15: Calvin chose the recommended default for all six (incl. confirming `SUPABASE_SECRET_KEY` is set locally and on Vercel)

1. **Email delivery.** The epic wants the link emailed via a "transactional provider", but none exists (G6.2 is a Growth story). Recommended: **no email in 5.8** — show the 24h signed link on the page (re-signed on reload until expiry) and list "email the link" as a follow-up when G6.2 lands. Alternative: add Resend/Postmark now (new dependency + API key + verified sender domain — your setup).
2. **Async job vs synchronous.** The epic says "enqueue an export job (Edge Function or async worker)". The data is tiny, so recommended: generate synchronously inside the Server Action with a `data_export_requests` row as the "job". Alternative: a Supabase Edge Function/worker (new infra for a few KB of JSON).
3. **New table + migration.** Rate limiting and status need persistence: recommended a small `data_export_requests` table (+ private bucket) in migration 0012, applied live with your approval. Alternative: derive the limit from `audit_log` only (no table, but no status/failed-doesn't-count and no stored path/expiry).
4. **`SUPABASE_SECRET_KEY`.** Confirm it is set locally and on Vercel (the story only references the name; it never reads `.env*`).
5. **File retention.** Recommended: delete the user's previous export on each new request, and defer a scheduled sweep of expired objects (pg_cron/bucket lifecycle) to a follow-up. Alternative: build the sweep now.
6. **Identity data.** Recommended: include a whitelisted slice of the Supabase Auth identity (email, provider names, `created_at`, `last_sign_in_at`) because it is PII we hold; alternative: only the `public.users` row.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Tests: 1182 → 1284 passing (+102; the security fix added 3); typecheck / lint / prettier clean; `next build` green once at the end (`/account/data-export` is `◐`, not `○`; the "cookies() rejects during prerendering" log lines are the known, pre-existing swallowed-prerender-signal noise from the private pages).
- No new dependency (`package.json` unchanged): `@supabase/supabase-js` was already installed. I never read any `.env*` file.
- Storage API shapes were checked against the installed `@supabase/storage-js` types (`createSignedUrl(path, ttl, { download })`, `list`, `remove(paths)`, `upload`) and `auth.admin.getUserById`.
- Shell notes: multi-line heredocs/`node -e` strings with backslashes mangled a regex once (fixed by editing the file); files were written with Write/Edit.

### Completion Notes List

- **Migration 0012** (`supabase/migrations/0012_data_export_requests.sql`, journal idx 12, `when` 1793231336359 > 0011's): `data_export_status` enum, `data_export_requests` table (user_id cascade), `(user_id, created_at)` index, `set_updated_at` trigger, RLS with a single owner SELECT policy (no insert/update/delete, nothing for `anon` — see the security fix below), and a private `data-exports` bucket with no storage policies. `schema.ts`/`types.ts` mirrored by hand. Text-level tests in `migration-0012.test.ts`; the existing 0011 journal test was relaxed from "newer than every entry" to "newer than every EARLIER entry" (it can't hold once 0012 exists).
- **NOT applied to the live Supabase project** — that is a write to shared infrastructure and needs Calvin's approval (Task 1d). Until it is applied, `/account/data-export` will fail at runtime (no table, no bucket). If the `storage.buckets` insert is rejected for the migration role, create a private bucket named `data-exports` in the dashboard (documented).
- **Export builder** (`app/lib/account/dataExport.ts`): whitelisted `user`, `authIdentity` (email, providers, created/last-sign-in only), `follows` newest-first with resolved names (orphans → `target: null`; `inArray([])` guarded), the user's own `audit_log` rows, and `notes`. users/follows via `withUserContext(..., { ensureUser:false })`; public/admin reads after the callback.
- **Storage** (`exportStorage.ts`, `app/lib/supabase/admin.ts`): secret-key client (`server-only`, clear error if env missing), UUID-checked object keys (`<userId>/<requestId>.json`), upload (no upsert), `signExportUrl` clamped to ≤24h and refusing expired TTLs, `deleteUserExports(userId, { keep })` for replace-on-new-request and Story 5.9.
- **Security fix (automated review, applied before review):** an owner UPDATE policy would have let a user edit their own row's `storage_path`/`expires_at`, making the secret-key client sign a link to ANOTHER user's export (IDOR). Fixed twice over: (1) the page now DERIVES the object path with `exportPath(userId, request.id)` and never signs the stored `storage_path` (test: a tampered row can't reach another user's file); (2) migration 0012 now has ONLY a SELECT policy — the claim and the mark-ready/failed updates run as the server through the plain `db` (new `ensureUserRow` helper exported from `with-user-context.ts`, behaviour unchanged), scoped by the verified user id. AC10 ("owner can SELECT/INSERT/UPDATE") is therefore intentionally tightened to read-only.
- **Rate limit + audit** (`exportRequests.ts`): per-user advisory lock + 24h window over NON-failed requests in one `db` transaction (server-side); `markExportReady/Failed`, `getLatestExportRequest`, `nextAllowedAt`, `recordExportAudit` (swallows+logs its own failure).
- **Server Action** (`app/actions/dataExport.ts`): takes no identifier; claim → build → upload → delete older exports (only after the new file exists) → mark ready → sign 24h → audit; any later failure marks the request failed (doesn't consume the allowance) and returns `failed`; never throws. The signed URL is never logged, stored or audited; `describeFailure` redacts any URL; an audit failure never fails the export (even on the success path).
- **Page** (`/account/data-export`): `noindex`, safety-net redirect, guarded status read, re-signs a still-valid `ready` export for the REMAINING lifetime on render (so reload keeps the link), computes the rate-limit state; `DataExportForm` (`useActionState`) covers idle / pending (`aria-busy`) / ready / rate-limited / failed / signed-out with a polite `aria-live` region and UTC dates (no hydration mismatch). `/account` now links to it (its 5.6 "no links" test was changed on purpose).
- Docs: `docs/account-data.md` (+ pointer in `docs/auth.md`); `robots.ts` already disallowed `/account` (prefix) — a test now pins that.
- **NOT done:** applying 0012 live, and every live check (a real export against Supabase Storage/Auth, RLS verification, the manual checklist in `docs/account-data.md`) — all need Calvin's approval and a configured `SUPABASE_SECRET_KEY`. No browser check. No email (by decision). No scheduled sweep of expired export objects (deferred).

### File List

New:
- supabase/migrations/0012_data_export_requests.sql
- app/lib/db/migration-0012.test.ts
- app/lib/supabase/admin.ts
- app/lib/account/dataExport.ts
- app/lib/account/dataExport.test.ts
- app/lib/account/exportStorage.ts
- app/lib/account/exportStorage.test.ts
- app/lib/account/exportRequests.ts
- app/lib/account/exportRequests.test.ts
- app/lib/account/sanitize.ts
- app/lib/account/sanitize.test.ts
- app/actions/dataExport.ts
- app/actions/dataExport.test.ts
- app/account/data-export/page.tsx
- app/account/data-export/page.test.tsx
- app/account/data-export/loading.tsx
- app/account/data-export/DataExportContent.tsx
- app/account/data-export/DataExportContent.test.tsx
- app/account/data-export/DataExportForm.tsx
- app/account/data-export/DataExportForm.test.tsx
- docs/account-data.md

Modified:
- supabase/migrations/meta/_journal.json
- app/lib/db/schema.ts
- app/lib/db/schema.test.ts
- app/lib/db/types.ts
- app/lib/db/with-user-context.ts
- app/lib/db/migrations.test.ts
- app/account/AccountContent.tsx
- app/account/AccountContent.test.tsx
- app/robots.test.ts
- docs/auth.md
- _bmad-output/implementation-artifacts/5-8-implement-account-data-export.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-12-15: Story 5.8 implemented — migration 0012 (data_export_requests + private bucket, NOT yet applied live), export builder, Storage upload + 24h signed URL, atomic 1-per-24h rate limit with audit entry, `requestDataExport` Server Action, `/account/data-export` page + form, `/account` link, docs. Status → review.
- 2026-12-15: Security fix from the automated review — derive the export path server-side and make data_export_requests read-only for users (migration 0012 updated before any live apply).
- 2026-12-15: Code review — 14 patches applied (see Review Findings); tests 1284 → 1309; status → done.
