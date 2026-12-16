# Story 5.9: Implement /account/delete with 30-Day Anonymization

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an **authenticated user**,
I want **to delete my account and have my data anonymized**,
so that **I can exit BrawlIQ cleanly and compliantly** (NFR-PR1).

## Acceptance Criteria

AC1–AC8 are the epic's. AC9–AC16 are the guardrails this repo needs to make them work end-to-end. **The epic assumes things the schema/infra don't do yet (a `deleted_at` column, a "30-day job", an AlertDialog primitive, session invalidation) — AC3/AC5/AC6/AC9/AC10 encode recommended defaults; see "Open Questions" and were confirmed by Calvin on 2026-12-15.**

1. **Delete page + confirmation (UX-DR44).** `/account/delete` explains exactly what deletion does (follows removed now; account anonymized now; remaining data purged within 30 days; exports removed; cannot be undone) and offers one destructive button, **Delete my account**, that opens an **AlertDialog** (`role="alertdialog"`, modal, focus trapped, initial focus on **Cancel**, Esc = Cancel, **no backdrop dismissal** — destructive confirms require explicit Cancel/Confirm) with **Cancel** and **Delete account** actions. Signed-out visitors are redirected by the proxy (`/account/*` is protected) and the page keeps a safety-net redirect to `/auth/signin?next=%2Faccount%2Fdelete`. `noindex`; `/account` is already disallowed in `robots.ts`.
2. **Server Action does the work.** Confirming calls a Server Action that takes **no user-supplied identifier** (the user comes only from `getCurrentUserId()`), performs the steps in AC3–AC6 **idempotently**, and never throws to the client (discriminated result: `ok` / `unauthenticated` / `failed`).
3. **Immediate effects.** In one server-side DB transaction: the user's **`follows` are deleted**; their **`data_export_requests` rows are deleted**; the `users` row is **marked `deleted_at = now()`**, its **email anonymized to `deleted-<uuid>@brawliq.invalid`** (the uuid is the user's own id) and `display_name` cleared. Their export **objects are deleted from Storage** (`deleteUserExports`). _See Open Question 1._
4. **Session invalidated immediately.** The Supabase Auth user is **soft-deleted** through the admin API (`auth.admin.deleteUser(id, true)`: account disabled, Google identity unlinked, refresh tokens dead) and this browser's `sb-*` session cookies are cleared in the same request. Other devices lose access at most when their current access token expires (≤ ~1h); until then the **RLS guard in AC10** makes the account read/write nothing. _See Open Question 5._
5. **Audit.** One `audit_log` row `account.deletion.requested` (`actor_id` = user, `actor_role = "user"`, `target_table = "users"`, `target_id` = user, payload `{ steps }` — no PII). A failed audit write is logged (sanitised) but never fails the deletion.
6. **30-day anonymization job.** A scheduled job runs **daily** and, for every `users` row with `deleted_at < now() - interval '30 days'`: nulls `actor_id`/`target_id` on that user's `audit_log` rows (the rows are **kept**, anonymized), **hard-deletes the `auth.users` row** (which cascades away the tombstone `public.users` row), and writes a system `audit_log` row `account.deletion.purged` (no user id). It is **idempotent**, bounded per run, and logs a count. Recommended implementation: a SQL function + `pg_cron` (no HTTP route, no secrets). _See Open Question 2._
7. **Signed out + redirect + toast.** On success the user lands on `/?account_deleted=1` with a **Toast** (sonner) "Your account has been deleted." and the param is stripped (same pattern as `AuthErrorToast`). The TopNav shows the signed-out state.
8. **Re-sign-up is clean.** Signing in again with the same Google account creates a **fresh** `auth.users` + `public.users` row (new id; no re-linking to the tombstone) — via the existing `on_auth_user_created` trigger. Document how to verify it (live check, Task 7).
9. **Idempotent + retry-safe.** If any step after the DB transaction fails (Storage cleanup, Auth soft-delete), the user is already flagged deleted; calling the action again completes the remaining steps (it detects `deleted_at` and skips what is done). A failure never leaves the user thinking they are deleted when they are not: the action returns `failed` and the page tells them to retry.
10. **Deleted accounts are inert (migration 0013).** Add `users.deleted_at timestamptz`; amend the RLS policies so a deleted user's own rows are invisible and unwritable: `users` select/update require `deleted_at is null`; `follows` and `data_export_requests` policies require the caller's `users` row to exist and not be deleted. `getCurrentUserId()` stays JWT-only (no extra DB read on every request).
11. **Race-free with data export (Story 5.8 carry-over).** The deletion takes the same per-user advisory lock as the export claim (`pg_advisory_xact_lock(hashtextextended('data_export:' || userId, 0))`) before marking the account deleted, and `claimExportRequest` **refuses** (`unauthenticated`/`failed`) for a user whose `users.deleted_at` is set — so an in-flight export can't upload a new file after deletion without being noticed, and a deleted account can't start one.
12. **Privacy of the tombstone.** After step AC3 the `users` row holds no email, name or follows; `data_export_requests` rows are gone; the only remaining personal identifier in our own tables is the user id on `audit_log` rows until the 30-day purge nulls it. The auth user (still holding provider data) is hard-deleted at day 30 at the latest.
13. **Entry points.** `/account` gets a **Delete account** link (destructive styling, ≥44px) next to the data-export link; the 5.8 test that asserts "links to data export only" is updated on purpose.
14. **Accessibility.** One `<h1>`, `<h2>` sections; the dialog is announced (`aria-labelledby`/`aria-describedby`); all controls ≥44px; error/pending states in a polite live region; axe passes for the page, the open dialog, pending, failed and the toast host.
15. **Dependency.** Adding `@radix-ui/react-alert-dialog` (exact pin, ≥2 weeks old, the 1.15 no-gambling audit run) is **approved only if Open Question 3 is answered "yes"**; otherwise use a native `<dialog>` implementation with the same behaviour.
16. **Tests + gate.** Unit tests for the deletion steps and idempotency, the lock/claim interplay, the purge SQL (text-level) and the migration, the dialog/page/form states, the toast and the `/account` link; typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Migration 0013 — `deleted_at`, RLS guards, purge function + schedule (AC: 3, 6, 10, 12)
  - [x] 1a. Hand-author `supabase/migrations/0013_account_deletion.sql` (**do NOT run `db:generate`** — snapshots exist only through 0007). `ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;` + a partial index `ON users (deleted_at) WHERE deleted_at IS NOT NULL` (the daily purge scan).
  - [x] 1b. Replace the policies so deleted accounts are inert: drop/recreate `users_select_own` and `users_update_own` with `AND deleted_at IS NULL`; recreate `follows_*_own` and `data_export_requests_select_own` so the caller's `users` row must exist and not be deleted (`EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))` — the `users` select policy already hides deleted rows, so the subquery returns nothing for them). Keep `(select auth.uid())` wrapped for the per-statement evaluation; keep `anon` with no policies.
  - [x] 1c. `public.purge_deleted_accounts(batch int default 100) RETURNS int` — `SECURITY DEFINER`, `SET search_path = ''`, fully qualified names, `REVOKE ALL … FROM PUBLIC, anon, authenticated`: for up to `batch` `users` rows with `deleted_at < now() - interval '30 days'` (ordered, `FOR UPDATE SKIP LOCKED`): null `audit_log.actor_id`/`target_id` where they equal the id, `DELETE FROM auth.users WHERE id = …` (cascades the tombstone), insert one `account.deletion.purged` audit row per user with **no user id** in it, return the count. Must **never raise** for one bad row (catch per row, `RAISE WARNING`, continue).
  - [x] 1d. Schedule it: `CREATE EXTENSION IF NOT EXISTS pg_cron` (note: Supabase enables it from the dashboard — if the migration role can't, document the one-time dashboard step) and `SELECT cron.schedule('purge-deleted-accounts', '17 3 * * *', $$select public.purge_deleted_accounts()$$)` guarded so a re-run doesn't create a duplicate job (`cron.unschedule` first / `IF NOT EXISTS`). If Open Question 2 is answered "GitHub Actions + route", replace 1d with the route + workflow instead (see Task 4b alt).
  - [x] 1e. Journal entry idx 13 with `when` > 1793231336359 (0012's); mirror `deletedAt` in `app/lib/db/schema.ts` and `User` types by hand.
  - [x] 1f. Tests: `migration-0013.test.ts` (text-level, like 0011/0012): column + index; every recreated policy has the `deleted_at`/EXISTS guard and none is for `anon`/`public`; the purge function is `SECURITY DEFINER` with `search_path = ''`, locks (`SKIP LOCKED`), nulls audit ids, deletes from `auth.users`, never writes a user id into the purged audit row, and is REVOKEd from PUBLIC/anon/authenticated; the cron schedule is idempotent; journal `when` strictly increasing; schema test for `deleted_at`.
  - [x] 1g. **HALT for Calvin's approval before applying 0013 (and enabling `pg_cron`) on the live project** — shared infrastructure; propose a rolled-back verification (create two users, delete one, confirm RLS hides the tombstone and the purge function's output) like 5.3/5.4. Never read `.env*`.
- [x] Task 2: Deletion service (AC: 2, 3, 4, 5, 9, 11, 12)
  - [x] 2a. `app/lib/account/deleteAccount.ts` (`server-only`): `deleteAccount(userId)` — (1) `db.transaction`: `ensureUserRow` is **not** called (never resurrect), take the `data_export:<userId>` advisory lock, read `users.deleted_at`; if null: delete the user's `follows` and `data_export_requests`, then `UPDATE users SET deleted_at = now(), email = 'deleted-' || id || '@brawliq.invalid', display_name = NULL`; if already set: no-op (idempotent). (2) `deleteUserExports(userId)` (best-effort: log failures, but a failure must make the action return `failed` so the user can retry — Storage objects hold PII). (3) Auth soft-delete via `createAdminClient().auth.admin.deleteUser(userId, true)`; treat "user not found / already deleted" as success; any other error → `failed`. Returns `{ steps: { database, storage, auth } }`. Whitelist everything; never log emails/ids/URLs (`describeFailure`).
  - [x] 2b. Make 5.8's claim refuse deleted users: in `claimExportRequest` read `users.deleted_at` after the lock and return a `deleted` outcome (the action maps it to `unauthenticated`); add the test.
  - [x] 2c. `deleteAccount.test.ts`: transaction contents asserted by rendering SQL (`PgDialect().sqlToQuery`) — scoped to the user, email pattern `deleted-<id>@brawliq.invalid`, `display_name` cleared, follows + export requests deleted, lock taken first, never resurrects a missing row; idempotent second call (already deleted) skips the DB writes but still finishes Storage + Auth; Storage failure → `failed` with DB state kept; Auth "already deleted" → success, other Auth error → `failed`; no PII/URL in logs.
- [x] Task 3: Server Action + sign-out (AC: 2, 4, 5, 7, 9)
  - [x] 3a. Extract the cookie-clearing helper from `app/actions/auth.ts` (`clearSupabaseCookies`) into a shared server-only module (`app/lib/auth/cookies.ts`) so both sign-out and deletion use it; keep `signOut` behaviour and tests unchanged.
  - [x] 3b. `app/actions/deleteAccount.ts` (`"use server"`): `deleteMyAccount(_prev?, _formData?)` → verified user → `deleteAccount` → write the audit row (best-effort) → clear session cookies + `auth.signOut({ scope: "local" })` (best-effort) → `revalidatePath("/", "layout")` → `redirect("/?account_deleted=1")` on success. `unauthenticated` → result; any failure → `{ ok: false, error: "failed" }` (no redirect, the account may be half-deleted — retry is safe). `redirect()` must be called **outside** try/catch.
  - [x] 3c. `deleteMyAccount.test.ts`: every result; redirect target; cookies cleared on success; audit failure doesn't fail; retry after a partial failure completes; never logs ids/emails/URLs; no client-supplied identifier is honoured.
- [x] Task 4: `/account/delete` page + AlertDialog (AC: 1, 7, 13, 14, 15)
  - [x] 4a. **Dependency (needs Calvin's approval per Open Question 3 — HALT):** `@radix-ui/react-alert-dialog` pinned exact; run the 1.15 denylist check; note the result. (If "native `<dialog>`" is chosen: build `ConfirmDialog` on `<dialog>` with `role="alertdialog"` and verify jsdom support or polyfill `showModal` in the test setup.)
  - [x] 4b. `app/components/atomic/AlertDialog.tsx` (wrapper): Cancel focused on open, Esc = Cancel, overlay click does **not** close, destructive action uses the `destructive` button variant, labelled + described. Test it in isolation (open/close, focus, Esc, backdrop, axe).
  - [x] 4c. `app/account/delete/page.tsx` (+ `DeleteAccountContent.tsx`, `DeleteAccountForm.tsx` client, `loading.tsx`): `noindex`; consequences list (`<ul>`); the form uses `useActionState(deleteMyAccount)`; **Delete my account** opens the dialog; confirming submits the form; pending → disabled + `aria-busy`; failure → calm retry copy in a polite live region; signed-out safety-net redirect.
  - [x] 4d. `app/components/nav/AccountDeletedToast.tsx` (client, mirrors `AuthErrorToast`): reads `?account_deleted=1` in an effect, `toast.success("Your account has been deleted.", { id: "account-deleted" })`, strips the param; wire it into `app/layout.tsx` inside `<Suspense fallback={null}>` next to `AuthErrorToast`.
  - [x] 4e. `/account` (`AccountContent.tsx`): add a **Delete account** link (destructive look via `buttonClasses("destructive")`, ≥44px) after the data-export link; update `AccountContent.test.tsx`'s link assertion on purpose.
  - [x] 4f. Tests: page redirect/safety net, consequences copy, dialog flow (cancel keeps everything; confirm calls the action once), pending/failed states, toast (shows once, strips the param, no-op without it), axe on every state including the open dialog.
- [x] Task 5: Docs (AC: all)
  - [x] 5a. `docs/account-deletion.md`: lifecycle (day 0 vs day 30), what is deleted/anonymized and what is retained (audit rows, anonymized), the soft-delete → hard-purge design and why, the RLS guard, the session window, the pg_cron job (how to enable, how to run `select public.purge_deleted_accounts()` manually, where to see runs), re-sign-up behaviour, the interplay with the 5.8 lock/`deleteUserExports`, retry semantics, and a manual checklist (see Task 7). Pointer from `docs/auth.md` and `docs/account-data.md`.
- [x] Task 6: Verification (AC: 16)
  - [x] 6a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. `next build` **once, at the end** (Supabase connection slots — `53300`); `/account/delete` must be `◐`/`ƒ`, never `○`.
- [x] Task 7: Live verification (only with Calvin's approval) (AC: 3, 4, 6, 8)
  - [x] 7a. With a disposable test Google account: delete it → follows gone, tombstone `deleted_at` + anonymized email, Storage empty, Auth user soft-deleted, signed out + toast; sign in again with the same Google account → a **fresh** user row; run `select public.purge_deleted_accounts()` against a back-dated tombstone → auth user + tombstone gone, audit ids nulled. Confirm what Supabase's soft delete actually does to `auth.users.email` and identities (the docs are thin) — record the finding; if the email survives in `auth.users` that is exactly what the day-30 purge removes. Otherwise list under "NOT done" and do **not** claim it.

### Review Findings

- [x] [Review][Patch] Auth-side scrub (resolved: scrub the Auth user via the admin API before the soft delete — email → `deleted-<id>@brawliq.invalid`, `user_metadata` cleared) — soft-deleted auth users may keep their email and Google metadata in `auth.users` until day 30 (Supabase's soft-delete behaviour is unverified), which could also block a same-email re-sign-up. Options: (a) before the soft delete, scrub the Auth user through the admin API — email → `deleted-<id>@brawliq.invalid`, `user_metadata` cleared — so PII leaves `auth.users` at day 0 and the email is freed regardless of what soft delete does; (b) keep as built and verify live first. [app/lib/account/deleteAccount.ts, docs/account-deletion.md] (blind+edge)
- [x] [Review][Patch] The confirm button submits the form through the native `form` attribute from inside the portal, but Radix closes the dialog on click and unmounts the button before the browser's submit default runs, so a real click may close without submitting; every test bypasses it with `requestSubmit()`. Make the confirm click call the form's `requestSubmit()` itself and add a test that clicks the real button [app/components/atomic/AlertDialog.tsx, DeleteAccountForm.test.tsx, AlertDialog.test.tsx] (auditor+edge)
- [x] [Review][Patch] `isAlreadyGone` treats any "…not found" message (a bucket, a route) as "auth user already deleted" and skips the soft delete — match only `status === 404` or `code === "user_not_found"` [app/lib/account/deleteAccount.ts] (blind+auditor+edge)
- [x] [Review][Patch] A deleted account with NO `users` row is resurrected as a live row by `ensureUserRow` (it reads `auth.users` with no `deleted_at` filter) and is never purged — filter `deleted_at IS NULL` in `ensureUserRow`, and in the day-0 "no-row" case INSERT a tombstone row so the day-30 purge still hard-deletes the auth user [app/lib/db/with-user-context.ts, deleteAccount.ts] (edge)
- [x] [Review][Patch] Audit is written after Storage + Auth succeed and the failure is swallowed, so a half-failed deletion has no audit row and a retry/double-submit can write two. Insert the `account.deletion.requested` row INSIDE the tombstone transaction, only when the row is tombstoned now (exactly once, atomic); drop the separate action-level audit call [app/lib/account/deleteAccount.ts, app/actions/deleteAccount.ts + tests] (blind+auditor+edge)
- [x] [Review][Patch] Purge function: if `DELETE FROM auth.users` matches no row (the auth user is already gone) the tombstone is re-selected every day and a "purged" audit row is written each run — delete the orphan tombstone when ROW_COUNT is 0; emit `RAISE LOG` with the purged count (AC6 "logs a count") [supabase/migrations/0013_account_deletion.sql + migration-0013.test.ts] (edge+auditor)
- [x] [Review][Patch] Migration idempotency: `ADD COLUMN IF NOT EXISTS`, `DROP POLICY IF EXISTS`, and wrap the cron schedule block in `EXCEPTION WHEN OTHERS THEN RAISE WARNING` so a permission error on `cron.*` can't fail the whole migration [supabase/migrations/0013_account_deletion.sql + test] (edge+blind)
- [x] [Review][Patch] `AlertDialogProps.disabled` is declared but never applied (dead API) — remove it [app/components/atomic/AlertDialog.tsx] (blind+auditor)
- [x] [Review][Patch] `AccountDeletedToast` drops the URL hash when it strips its param — preserve `window.location.hash` [app/components/nav/AccountDeletedToast.tsx + test] (edge)
- [x] [Review][Patch] The "same lock" invariant rests on two string literals (`data_export:<id>` in the export claim and in `exportLockKey`) — share one helper [app/lib/account/ (new lockKeys), exportRequests.ts, deleteAccount.ts] (blind)
- [x] [Review][Patch] Copy says "purged within 30 days" but the purge only starts after 30 days — say "permanently purged after 30 days" on the page and in the docs [DeleteAccountContent.tsx, docs/account-deletion.md] (blind)
- [x] [Review][Patch] axe coverage gap: the "while pending" form state has no axe assertion [DeleteAccountForm.test.tsx] (auditor)
- [x] [Review][Defer] Poison-pill starvation: a tombstone whose purge fails every run is re-selected first each day and only logs a WARNING; ≥100 such rows would starve healthy ones, and nobody is alerted — deferred, add a failure counter/alert if it ever happens
- [x] [Review][Defer] After a partial failure the user can sign in again as the still-active auth user and sit in a tombstone limbo (empty pages) until the day-30 purge — deferred, add a deleted check at sign-in
- [x] [Review][Defer] The "inert" guarantee is an enumeration (users, follows, data_export_requests); future user-scoped tables must add the same `deleted_at` guard — deferred, note for the next user-data story
- [x] [Review][Defer] Focus lands on `<body>` when the trigger is disabled while the deletion is pending — deferred (minor a11y), keep the trigger focusable via `aria-disabled`
- [x] [Review][Defer] Sentry/Vercel Analytics processors aren't addressed on deletion and the page copy doesn't mention them — deferred to the privacy policy (Story 5.10)

## Dev Notes

### Scope boundaries (do not expand)

- In: `/account/delete` page + AlertDialog, the deletion Server Action + service, migration 0013 (`deleted_at`, RLS guards, purge function, schedule), the 30-day purge job, the 5.8 claim guard, `AccountDeletedToast`, the `/account` link, docs.
- Out: account **recovery**/undelete (soft delete is not reversible by design), admin-initiated deletion (Epic 6), bulk/GDPR requests by email, exporting data automatically before deletion (the user can use `/account/data-export` first — mention it on the page), anonymizing third-party processors (Vercel/Sentry), notification emails (no provider — G6.2), changes to the consent/analytics code (5.7).

### What exists today (read these before editing)

- `public.users` (id = `auth.users.id`, `email NOT NULL`, `display_name`, timestamps) with FK `users_id_auth_users_id_fk … ON DELETE CASCADE`; **no `deleted_at`**. `on_auth_user_created` (SECURITY DEFINER, never raises) creates a `users` row per new auth user. Policies from 0011: `users_select_own`, `users_update_own`; `follows_*_own` (select/insert/update/delete). 0012: `data_export_requests_select_own` only; all writes server-side.
- `follows.user_id → users.id ON DELETE CASCADE`; `data_export_requests.user_id → users.id ON DELETE CASCADE`; `audit_log.actor_id`/`target_id` are plain uuids with **no FK** (append-only by convention).
- `app/lib/db/with-user-context.ts` — `withUserContext(userId, fn, { ensureUser })` and `ensureUserRow(tx, userId)`; **do not call `ensureUserRow` in the deletion path** (it would resurrect a missing tombstone; for an existing row it is a no-op).
- `app/lib/account/exportRequests.ts` / `exportStorage.ts` (5.8): `claimExportRequest` takes `pg_advisory_xact_lock(hashtextextended('data_export:' || userId, 0))`; `deleteUserExports(userId, { keepRequestId })` (paginates, skips placeholders). `docs/account-data.md` already says 5.9 must take that lock and call `deleteUserExports`.
- `app/lib/supabase/admin.ts` — `createAdminClient()` (secret key, `server-only`); `app/lib/account/sanitize.ts` — `describeFailure` (redacts URLs/ids/emails).
- `app/actions/auth.ts` — `signOut` (scope local; falls back to `clearSupabaseCookies()`; `revalidatePath("/", "layout")`; `redirect("/")`). `proxy.ts` refreshes sessions; `/account/*` is protected (`PROTECTED_PREFIXES`).
- `app/account/AccountContent.tsx` — email, **Export your data** link, **Sign out**. `app/components/nav/AuthErrorToast.tsx` — the query-param toast pattern to copy; `Toaster` is mounted in the root layout (offsets for the tab bar/consent sheet already handled).
- `app/components/atomic/Button.tsx` — `Button` (variants incl. `destructive`) and `buttonClasses()`.
- No AlertDialog primitive exists; `@radix-ui/react-dialog` is only a transitive dependency (via `cmdk`), `@radix-ui/react-alert-dialog` is not installed.
- Scheduled jobs today: a GitHub Actions cron for ingest (`.github/workflows/cron-ingest-daily.yml`). No `vercel.json`, no `pg_cron`.
- `app/page.tsx` (`/`) is still the create-next-app template — the post-delete redirect lands there (flagged since 5.5).

### The traps

1. **FK cascade vs the epic's tombstone.** `users.id` cascades from `auth.users`, so *hard-deleting* the auth user at day 0 would delete the `users` row the epic wants to mark `deleted_at`. That's why day 0 is a **soft** delete of the auth user (row retained, identities unlinked) and the **hard** delete happens at day 30 in the purge job (which then cascades the tombstone). Verify Supabase's soft-delete behaviour live (Task 7) — what exactly is nulled/unlinked is thinly documented.
2. **A valid JWT outlives deletion.** `getClaims()` validates the signature only, so an access token issued before deletion keeps passing for up to ~1h on other devices. Don't add a DB read to `getCurrentUserId()` (every request); make the data inert via **RLS** instead (`deleted_at is null` guards) and clear this browser's cookies immediately.
3. **Don't resurrect.** `withUserContext(..., { ensureUser: true })` self-heals a missing `users` row. After the purge the auth user is gone so it can't, but during the 30 days never route deletion through a path that upserts.
4. **Order and retry.** Mark the account deleted in the DB **first** (so nothing new can be written), then Storage, then Auth. Every step must be safe to repeat; a failure returns `failed` (never "deleted") and the retry finishes the job.
5. **`redirect()` throws** — call it outside try/catch (same rule as `HomeContent`).
6. **Purge function hygiene.** `SECURITY DEFINER` + `SET search_path = ''` + fully-qualified names + `REVOKE ALL FROM PUBLIC, anon, authenticated` (as in 0011's trigger function) — otherwise it's callable over the Data API and could delete arbitrary accounts. It must not raise for one bad row and must not write a user id into its own audit row.
7. **Audit log is kept, anonymized.** Nulling `actor_id`/`target_id` on the user's rows keeps the compliance trail without identifying the person; don't delete audit rows.
8. **Don't log PII.** Use `describeFailure`; never log emails, ids or URLs.
9. **Dialog correctness.** Destructive AlertDialog: Cancel is the initial focus, Esc cancels, the backdrop does **not** dismiss, focus returns to the trigger, background is inert. A native `<dialog>` needs `showModal()` and a jsdom polyfill in tests.
10. **Migrations.** Hand-authored; journal `when` strictly increasing (> 1793231336359); live apply (and enabling `pg_cron`) needs Calvin's approval; run `next build` once only.

### Previous story intelligence (5.8, 5.7, 5.6, 5.5, 5.4, 5.3)

- 5.8 (most relevant): the `data_export:<userId>` advisory lock, `deleteUserExports`, `describeFailure`, "writes run as the server through the plain `db`, users get SELECT-only on server-owned tables" (an owner UPDATE policy was an IDOR — don't reintroduce user-writable rows), `ensureUserRow` exported helper, derived storage paths, "deferred to 5.9" notes in `docs/account-data.md` / `deferred-work.md`. Its review also found: crashes leave rows half-done → idempotency + stale handling; best-effort cleanup must not fail the main flow (here Storage cleanup **should** fail it, because it holds PII).
- 5.7: don't claim browser/network checks you didn't run; write files with Write/Edit (apostrophes break bash heredocs on this shell); never read `.env*`.
- 5.6/5.5: per-user pages are dynamic and read inside `<Suspense>`; JSX outside try/catch; axe for **every** state; reuse `buttonClasses`/`Button`; `inArray([])` is invalid SQL (guard it).
- 5.3: hand-authored migrations, RLS verified via a rolled-back two-user script (needs approval), `withUserContext` rules.
- Known, pre-existing: private-page content components log "cookies() rejects during prerendering" at build (swallowed prerender signals) — keep any catch around dynamic APIs narrow.

### Git intelligence

Last commits: `8c1dd05` (5.8), `989ea2c` (5.7), `95755df` (5.6), `133e10c` (5.5). Conventions: `feat(5.x): …` commit per story phase, colocated `*.test.ts(x)`, prettier, lefthook lint+format; one hand-authored migration per DB story, applied live only with approval; new dependencies behind an explicit approval gate and the 1.15 denylist check.

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe` (no `user-event`: use `fireEvent`); service/action tests in `// @vitest-environment node` with a chainable mock `db`/`tx` and `PgDialect` rendering; mock `server-only`, `@/app/lib/auth/user`, `@/app/lib/supabase/admin`, `next/navigation`, `next/cache`. CI has no database/Storage/Auth. Baseline before this story: **1309 tests passing**; none may be modified except to extend (`AccountContent.test.tsx` link assertion; the 0012 journal/policy tests only if the migration list assertions need a new entry).

### Build / environment cautions

- `next build` **once**, at the end (`53300` connection slots).
- Live apply of 0013, enabling `pg_cron`, and any live deletion are shared-infrastructure writes — ask Calvin first (he can run scripts himself or add a permission rule); use a **disposable test account**, never a real user.
- Nothing is committed automatically.

### Latest tech notes

- `supabase.auth.admin.deleteUser(id, shouldSoftDelete?)` — soft delete keeps the `auth.users` row (so the FK cascade doesn't fire) and is "not reversible"; verify against the installed `@supabase/auth-js` types and live behaviour. `auth.admin.signOut(jwt, scope)` needs the user's JWT (we don't hold it server-side reliably) — rely on soft-delete + local cookie clearing instead.
- `pg_cron` on Supabase: enable the extension in the dashboard (Database → Extensions), jobs live in `cron.job`, runs in `cron.job_run_details`; schedule is UTC.
- Radix `AlertDialog` (`@radix-ui/react-alert-dialog`): `Root/Trigger/Portal/Overlay/Content/Title/Description/Cancel/Action`; `Cancel` receives initial focus; `Action`/`Cancel` close the dialog; overlay click does not dismiss. React 19.2 / Next 16 compatible — check the version's peer range before pinning.
- Next 16 Server Actions + `redirect()` after cookie changes; `revalidatePath("/", "layout")` so the TopNav re-reads auth. Read `node_modules/next/dist/docs/` (AGENTS.md) before relying on any Next API.

### Open Questions — RESOLVED 2026-12-15: Calvin chose the recommended default for all six (incl. approval to add `@radix-ui/react-alert-dialog`, exact pin, after the 1.15 audit)

1. **Soft vs hard delete.** The epic wants a `deleted_at` tombstone + anonymized email, but `users` cascades from `auth.users`. Recommended: follow the epic — day 0 = tombstone + **soft-deleted** auth user (identity unlinked so re-sign-up is fresh), day 30 = **hard-delete** of the auth user (cascades the tombstone). Alternative: hard-delete the auth user immediately (simplest, strongest privacy, but no `deleted_at`/30-day window and it deviates from the AC).
2. **The 30-day job.** Recommended: a SQL function + **`pg_cron`** (no secrets, no HTTP route; enable the extension once in the dashboard). Alternative: a protected route handler (`/api/cron/purge-deleted-accounts`, secret header) called by a GitHub Actions cron like the ingest job (needs a repo secret + the deployed site URL; can use the Auth admin API for the hard delete).
3. **AlertDialog primitive.** Recommended: add **`@radix-ui/react-alert-dialog`** (exact pin, 1.15 audit) — accessible by construction and what UX-DR44 describes. Alternative: a native `<dialog>` wrapper (no dependency; needs `showModal()` handling and a jsdom polyfill).
4. **Confirmation strength.** Recommended: exactly what the epic says — AlertDialog **Cancel/Delete** with a clear consequences list (no typed phrase, no re-authentication). Alternative: require typing `DELETE`.
5. **Other devices (≤ ~1h).** Recommended: accept the short window with the RLS `deleted_at` guard (their data access is dead immediately; the shell just shows empty states) plus immediate cookie clearing here. Alternative: a DB `deleted_at` check inside `getCurrentUserId()` (one extra query on every authenticated request).
6. **Audit retention.** Recommended: **keep** audit rows and null `actor_id`/`target_id` at the day-30 purge (compliance trail without identity). Alternative: delete the user's audit rows entirely.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Tests: 1309 → 1387 passing (+78); typecheck / lint / prettier clean; `next build` green once at the end (`/account/delete` is `◐`, not `○`; the "cookies() rejects during prerendering" log lines are the known pre-existing noise from the private pages).
- Dependency: `@radix-ui/react-alert-dialog` pinned **1.2.1** (published 2026-10-12, well over two weeks old). npm `latest` is 1.2.4 (2026-12-07, only 8 days old) so I deliberately pinned the older release to honour the "≥2 weeks old" rule; React 19 is in its peer range. The 1.15 gambling-denylist check (same regex as CI, run locally on package.json) found no violations. `npm install` printed pre-existing `npm audit` notices; none concern this package.
- Two bash heredocs containing apostrophes failed to parse again on this shell; those files were written with the Write/Edit tools. A `.test` regex (`TO (anon|public)`) initially matched `INSERT INTO public.audit_log` — fixed with a word boundary.
- I never read any `.env*` file.

### Completion Notes List

- **Migration 0013** (`supabase/migrations/0013_account_deletion.sql`, journal idx 13, `when` 1793331336359 > 0012's): adds `users.deleted_at` (+ partial index), recreates the `users`/`follows`/`data_export_requests` policies so deleted accounts are inert (users select/update require `deleted_at IS NULL`, with a `WITH CHECK` so users can never set it; follows and export-request policies require the caller's visible `users` row), defines `public.purge_deleted_accounts(batch)` (SECURITY DEFINER, `search_path=''`, **revoked from PUBLIC/anon/authenticated**, `FOR UPDATE SKIP LOCKED`, nulls `audit_log` ids but keeps the rows, hard-deletes the auth user, writes a system audit row with no user id, never raises for one bad row) and schedules it with pg_cron (extension creation and scheduling are guarded: a warning, not a migration failure, if pg_cron isn't enabled; the job is replaced, never duplicated). Text-level tests in `migration-0013.test.ts`; `schema.ts` mirrors `deletedAt`.
- **NOT applied to the live Supabase project**, and pg_cron is not enabled — both are shared-infrastructure writes that need Calvin's approval (Task 1g). Until 0013 is applied `deletedAt` doesn't exist in the database, so `deleteAccount` and the new export-claim check will fail at runtime.
- **Deletion service** (`app/lib/account/deleteAccount.ts`): one server-side transaction takes the SAME `data_export:<userId>` advisory lock as the export claim, then deletes follows + export requests and tombstones the `users` row (`deleted_at = now()`, email `deleted-<id>@brawliq.invalid` built in SQL, name cleared); a missing row is never recreated (`ensureUserRow` is not used); an already-tombstoned row skips the writes. Then `deleteUserExports` (a failure fails the action — the files hold PII), then Auth **soft** delete (`deleteUser(id, true)`; "already gone/not found" = success). `recordDeletionAudit` writes `account.deletion.requested` best-effort (sanitised log).
- **5.8 carry-over:** `claimExportRequest` now returns `{ claimed: false, deleted: true }` for a tombstoned account (after the lock) and `requestDataExport` maps it to `unauthenticated`; existing claim tests were re-queued for the extra select.
- **Server Action** (`app/actions/deleteAccount.ts`): no client-supplied identifier; on success audits, ends THIS session (`signOut` local best-effort + `clearSupabaseCookies` + `revalidatePath("/", "layout")`) and `redirect("/?account_deleted=1")` outside any try/catch; on failure returns `failed` with **no** redirect/sign-out so the user can retry. `clearSupabaseCookies` was extracted from `app/actions/auth.ts` into `app/lib/auth/cookies.ts` (sign-out behaviour and its tests unchanged).
- **UI:** `AlertDialog` wrapper on Radix (Cancel gets initial focus, Esc cancels, backdrop does not dismiss, focus returns to the trigger, z-index above the nav bars and consent sheet); `/account/delete` page (consequences list, "export first" link, `noindex`, safety-net redirect), `DeleteAccountForm` (`useActionState`; the dialog's confirm button submits the form through the native `form` attribute; pending/failed/session-expired states in a polite live region), `AccountDeletedToast` (mirrors `AuthErrorToast`, wired into the layout) and a destructive **Delete account** link on `/account` (its link test was changed on purpose).
- **Docs:** `docs/account-deletion.md` (lifecycle, order, RLS guard, session window, pg_cron setup + manual run, what is kept, live checklist); pointers/updates in `docs/auth.md` and `docs/account-data.md`.
- **Open verification, not done:** (1) applying 0013 live and enabling pg_cron; (2) the live deletion walkthrough with a disposable Google account (Task 7a), including what Supabase's soft delete actually does to `auth.users.email` and the identity (docs are thin — recorded as the first thing to verify; the day-30 hard delete removes it regardless); (3) a browser check of the dialog and toast. All mocked in tests.
- Caveat: other devices keep a valid access token for up to ~1h (accepted by decision); the RLS guards make it read/write nothing, but the TopNav/page shell can still render signed-in empty states until the token expires.

### File List

New:
- supabase/migrations/0013_account_deletion.sql
- app/lib/db/migration-0013.test.ts
- app/lib/account/deleteAccount.ts
- app/lib/account/deleteAccount.test.ts
- app/lib/account/lockKeys.ts
- app/lib/auth/cookies.ts
- app/actions/deleteAccount.ts
- app/actions/deleteAccount.test.ts
- app/components/atomic/AlertDialog.tsx
- app/components/atomic/AlertDialog.test.tsx
- app/components/nav/AccountDeletedToast.tsx
- app/components/nav/AccountDeletedToast.test.tsx
- app/account/delete/page.tsx
- app/account/delete/page.test.tsx
- app/account/delete/loading.tsx
- app/account/delete/DeleteAccountContent.tsx
- app/account/delete/DeleteAccountContent.test.tsx
- app/account/delete/DeleteAccountForm.tsx
- app/account/delete/DeleteAccountForm.test.tsx
- docs/account-deletion.md

Modified:
- supabase/migrations/meta/_journal.json
- app/lib/db/schema.ts
- app/lib/db/schema.test.ts
- app/lib/db/with-user-context.ts
- app/lib/db/with-user-context.test.ts
- app/lib/account/exportRequests.ts
- app/lib/account/exportRequests.test.ts
- app/actions/dataExport.ts
- app/actions/dataExport.test.ts
- app/actions/auth.ts
- app/account/AccountContent.tsx
- app/account/AccountContent.test.tsx
- app/layout.tsx
- package.json
- package-lock.json
- docs/auth.md
- docs/account-data.md
- _bmad-output/implementation-artifacts/5-9-implement-account-delete-with-30-day-anonymization.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-12-15: Story 5.9 implemented — migration 0013 (deleted_at, inert-account RLS, pg_cron purge function; NOT yet applied live), deletion service + `deleteMyAccount` Server Action, `/account/delete` page with a Radix AlertDialog (`@radix-ui/react-alert-dialog` 1.2.1), `AccountDeletedToast`, `/account` delete link, export-claim guard for deleted users, docs. Status → review.
- 2026-12-15: Code review — 1 decision + 11 patches applied (see Review Findings); tests 1387 → 1396; status → done.
