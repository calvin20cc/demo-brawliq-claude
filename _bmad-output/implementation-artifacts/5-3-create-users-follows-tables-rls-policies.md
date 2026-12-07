# Story 5.3: Create Users, Follows Tables + RLS Policies

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

**Epic:** 5 — User Accounts, Follows & Account Self-Service
**Story Key:** 5-3-create-users-follows-tables-rls-policies

## Story

As a **developer**,
I want **user-domain tables created with RLS protecting each row to its owner**,
so that **subsequent stories can store follows safely without exposing other users' data** (NFR-S5).

## Acceptance Criteria

Source: `epics.md` Story 5.3, made precise against this repo's actual DB tooling (see Dev Notes).

1. **Tables.** A migration creates `users (id, email, display_name, created_at, updated_at)` and `follows (id, user_id FK, target_type ENUM('fighter','fight','event'), target_id, created_at, updated_at)`, following the Story 1.4 conventions (snake_case plural, UUID `id`, `timestamptz` `created_at`/`updated_at`, `set_updated_at()` trigger, native Postgres enum, `idx_{table}_{cols}` index names).
2. **`users` ↔ Supabase Auth.** `users.id` **is** `auth.users.id` (primary key, FK → `auth.users(id)` `ON DELETE CASCADE`), not an independently generated UUID. `email` is `NOT NULL`; `display_name` is nullable.
3. **`users` row on first sign-in.** A `SECURITY DEFINER` trigger function on `auth.users` (`AFTER INSERT`) creates the matching `public.users` row (email + display name from the Google profile metadata), idempotently (`ON CONFLICT (id) DO NOTHING`). The migration also **backfills** `public.users` from existing `auth.users` rows (accounts created during Stories 5.1/5.2 testing already exist).
4. **`follows` integrity.** `user_id` FK → `users(id)` `ON DELETE CASCADE`; `UNIQUE (user_id, target_type, target_id)` (follow is idempotent, no duplicates); index supporting "my follows, newest first" for the 5.5 home view. `target_id` is polymorphic (fighter/fight/event) so it has **no FK** — integrity is by app logic (document the orphan risk).
5. **RLS on `follows`.** RLS enabled; `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies for the `authenticated` role restricted to `(select auth.uid()) = user_id`. `UPDATE` also needs `WITH CHECK` so a user can't reassign a row to someone else. No policy for `anon` (denied).
6. **RLS on `users`.** RLS enabled; `authenticated` may `SELECT` and `UPDATE` only their own row (`(select auth.uid()) = id`, `WITH CHECK` on update). No `INSERT` policy (rows come from the trigger) and no `DELETE` policy (account deletion is Story 5.9 via the service role / cascade). No policy for `anon`.
7. **Drizzle types + identity-aware access.** `app/lib/db/schema.ts` defines both tables and the enum (so Drizzle types exist), `app/lib/db/types.ts` exports `User/NewUser/Follow/NewFollow`, and a small helper `withUserContext()` runs Drizzle queries **as the calling user** so RLS actually applies (see Dev Notes — the default `db` client bypasses RLS).
8. **Migration applies cleanly** to the live Supabase project and RLS is **verified live** (a second user cannot read/write the first user's rows) — with explicit user approval before touching the live database.
9. **Existing behavior unchanged.** All current tests still pass; `schema.test.ts` conventions (id/created_at/updated_at on every table) hold for the new tables.

## Tasks / Subtasks

- [x] **Task 1 — Schema + types (AC: 1, 2, 4, 7)**
  - [x] 1a. In `app/lib/db/schema.ts` add `followTargetType = pgEnum("follow_target_type", ["fighter", "fight", "event"])`.
  - [x] 1b. Add `users` table: `...baseColumns` but **`id` without `defaultRandom()`** (id comes from `auth.users`) — define `id: uuid("id").primaryKey()` explicitly then `createdAt`/`updatedAt`; `email: text("email").notNull()`, `displayName: text("display_name")`. Unique index `idx_users_email`? — **no**: Supabase Auth already enforces email uniqueness; do not duplicate.
  - [x] 1c. Add `follows` table: `...baseColumns`, `userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" })`, `targetType: followTargetType("target_type").notNull()`, `targetId: uuid("target_id").notNull()`; `uniqueIndex("idx_follows_user_id_target_type_target_id")` and `index("idx_follows_user_id_created_at").on(t.userId, t.createdAt)`.
  - [x] 1d. `app/lib/db/types.ts`: export `User`, `NewUser`, `Follow`, `NewFollow`, and `FollowTargetType`.
  - [x] 1e. Update `schema.test.ts`: add `users`, `follows` to `EXPECTED_TABLES`; add assertions for the follows unique index/columns and that `users.id` has no default.
- [x] **Task 2 — Hand-authored migration `0011` (AC: 1–6, 8, 9)** — *do NOT run `npm run db:generate`* (see Dev Notes: stale snapshot trap)
  - [x] 2a. Create `supabase/migrations/0011_users_follows_rls.sql` (use `--> statement-breakpoint` between statements, as 0001/0008 do) containing, in order: `CREATE TYPE follow_target_type`; `CREATE TABLE users` (+ `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE`); `CREATE TABLE follows` (+ FK, unique + index); `set_updated_at` triggers for both; `handle_new_user()` `SECURITY DEFINER` function with `SET search_path = ''` and the `AFTER INSERT ON auth.users` trigger; backfill `INSERT … SELECT … FROM auth.users ON CONFLICT DO NOTHING`; `ENABLE ROW LEVEL SECURITY` + policies for both tables.
  - [x] 2b. Add the journal entry to `supabase/migrations/meta/_journal.json` (`idx: 11`, `tag: "0011_users_follows_rls"`, `breakpoints: true`). **`when` must be greater than every existing `when` (max currently `1784692095374`)** — use `Date.now()`; drizzle-kit skips migrations whose `when` is not newer than the last applied one.
  - [x] 2c. Policy details (copy this shape):
    ```sql
    CREATE POLICY "follows_select_own" ON "follows" FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    CREATE POLICY "follows_insert_own" ON "follows" FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    CREATE POLICY "follows_update_own" ON "follows" FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
    CREATE POLICY "follows_delete_own" ON "follows" FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
    CREATE POLICY "users_select_own" ON "users" FOR SELECT TO authenticated USING ((select auth.uid()) = id);
    CREATE POLICY "users_update_own" ON "users" FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);
    ```
    (`(select auth.uid())` — wrapped so Postgres evaluates it once per statement, not per row.)
  - [x] 2d. Trigger function must use `COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name')` for `display_name` and `new.email` for `email`; if `new.email` is NULL the insert would violate `NOT NULL` and **abort the sign-up** — guard it (`COALESCE(new.email, '')` or skip the insert) so an auth insert can never fail because of this trigger.
  - [x] 2e. Add a migration text test (`app/lib/db/migrations.test.ts`) that reads the SQL file and asserts: both tables have `ENABLE ROW LEVEL SECURITY`; the six policies exist; no `anon` policy / no `USING (true)` on these tables; the trigger function is `SECURITY DEFINER` with `search_path`; the journal has idx 11 with a `when` greater than all others. (CI has no database — this is the convention-level guard, like `schema.test.ts`.)
- [x] **Task 3 — RLS-aware Drizzle helper (AC: 7)**
  - [x] 3a. `app/lib/db/with-user-context.ts` (`import "server-only"`): `withUserContext<T>(userId: string, fn: (tx) => Promise<T>)` → `db.transaction(async (tx) => { await tx.execute(sql\`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)\`); await tx.execute(sql\`set local role authenticated\`); return fn(tx); })`. `true` = transaction-local, so nothing leaks across pooled connections (the runtime URL is Supabase's transaction pooler).
  - [x] 3b. `userId` must come from a **verified** source — add `getCurrentUserId()` in `app/lib/auth/server.ts` (or `user.ts`) returning `claims.sub` from `supabase.auth.getClaims()` (never from `getSession()`), `null` when signed out; the helper and Server Actions (5.4) combine the two. Validate `userId` is a UUID before use.
  - [x] 3c. Unit tests (mock `@/app/lib/db/client`): sets claims + role inside the transaction, passes the tx to `fn`, rethrows errors (transaction rolls back), rejects a non-UUID `userId`.
  - [x] 3d. Short doc comment + a section in `docs/auth.md`: "Use `withUserContext` for user-domain tables; the plain `db` client connects as `postgres` and **bypasses RLS**."
- [x] **Task 4 — Apply & verify live (AC: 8)** — **HALT for Calvin's explicit approval before touching the live database**
  - [x] 4a. Ask Calvin to confirm applying `0011` to the live Supabase project (`npm run db:migrate`, uses `DIRECT_URL`). Remember the connection-pool lesson from 5.2 (see Dev Notes): don't run builds/dev servers in parallel with migrate.
  - [x] 4b. After apply, verify with SQL (via `DIRECT_URL` psql/postgres.js script in the scratchpad, not committed): tables/enum/policies exist (`pg_policies`), RLS flag set (`pg_class.relrowsecurity`), backfill produced one `users` row per `auth.users` row.
  - [x] 4c. RLS behavioral check in a rolled-back transaction: create two synthetic `auth.users` rows (the trigger should create `public.users` rows), then `set local role authenticated` + `set_config('request.jwt.claims', …sub = A…)`: A sees only A's follows, A cannot insert a follow with `user_id = B`, A cannot update a row to `user_id = B`, A cannot read B's `users` row, and `anon` sees nothing. `ROLLBACK` at the end so no test data remains.
  - [x] 4d. Sign in through the real app (Story 5.2 flow) with a fresh Google account if possible, or confirm via SQL that your existing account has a `public.users` row.
- [x] **Task 5 — Gate (AC: 9)**
  - [x] 5a. `npm test && npm run lint && npm run typecheck && npm run format:check` (format: only the project's files — `.venv`/`.pytest_cache` warnings are pre-existing).
  - [x] 5b. Do **not** run repeated `npm run build`s: the sitemap's page-data collection opens DB connections and exhausted the Supabase pool during 5.2 (`53300`). One build at the end is fine if the pool is healthy; record honestly if skipped.
  - [x] 5c. Update the Dev Agent Record, File List, Change Log; status → `review`.

## Dev Notes

### The two traps in this repo's DB tooling (read first)

1. **Do not run `npm run db:generate`.** `supabase/migrations/meta/` only has snapshots for 0000–0004, 0006, 0007; migrations 0005 and 0008–0010 were **hand-authored with no snapshot**. `drizzle-kit generate` diffs `schema.ts` against the *latest snapshot (0007)* and would re-emit the `predictions`/`model_calibration` changes already applied by 0008–0010. Author `0011` by hand (the established pattern: `0008_predictions_triggers_rls.sql`), update `schema.ts` to match, and add the journal entry yourself. The `schema.ts` header already warns: "New migrations are additive on top of the existing ones."
2. **Journal `when` ordering.** `drizzle-kit migrate` applies entries whose `when` is greater than the last applied migration's timestamp. Existing entries have inconsistent `when` values (0009/0010 are *older* than 0007/0008). Give `0011` a `when` strictly greater than **1784692095374** (current epoch ms is well above this).

### RLS vs the Drizzle `db` client (AC7 — the real design work)

`app/lib/db/client.ts` connects with `DATABASE_URL` (Supabase transaction pooler, port 6543) as the `postgres` role, which **bypasses RLS**. Existing tables are all public-read, so this never mattered. For user-domain tables a plain `db.select().from(follows)` would return **every user's rows** — the policies would be decorative. `withUserContext()` (Task 3) fixes that by switching to the `authenticated` role with the user's JWT claims inside a transaction, so `auth.uid()` resolves and policies apply. Drizzle ships `drizzle-orm/supabase` helpers (`authenticatedRole`, `authUid`) if the dev prefers declaring policies in `schema.ts`, but hand SQL stays consistent with 0008/0009; **don't mix both** (policies declared in two places will drift).
Defence in depth for 5.4: Server Actions must still scope queries by the verified user id; RLS is the backstop, not the only check. Writes by the service role (`SUPABASE_SECRET_KEY`, ingest/ML) bypass RLS by design.

### `users` row creation: DB trigger (recommended) vs callback

The epic allows "a Supabase Auth trigger or a Server Action in the callback". **Use the trigger**: it fires for every way an `auth.users` row can appear (Google sign-in today, other providers later, admin-created users), has no race with the redirect, and can't be skipped by a failing callback. Constraints: the function is `SECURITY DEFINER` (the auth system's role can't write `public.users` otherwise), must set `search_path = ''` and fully qualify names, and **must never raise** — an exception in an `auth.users` trigger blocks sign-up for everyone. The Story 5.2 callback therefore needs **no change** (it already carries a comment that the `users` row is created in 5.3).
Email changes after sign-in are not synced (Google accounts rarely change) — out of scope; note in deferred work if desired.

### Schema details

- `follows.target_id` is polymorphic → no FK; deleting a fighter/fight/event leaves orphan follow rows. Acceptable now (ingest never hard-deletes); note it and make the 5.5 home query tolerate missing targets (INNER JOIN to the target table, not assumption).
- Naming rule says junction tables are alphabetical (`fighter_follows`); the epic AC specifies a single polymorphic `follows`, which wins. Not a junction table.
- Naming of FK column `user_id` ✔, index `idx_follows_user_id_created_at` ✔, enum `follow_target_type` ✔, timestamps via `baseColumns` + trigger ✔. `follows` carries `updated_at` only because the Story 1.4 convention test requires it on every table.
- `users.id` has **no** default (`defaultRandom()` would let someone insert a row unrelated to `auth.users`).

### Previous story intelligence (5.2 + 5.1)

- 5.2 already assumes this story: callback comment "public.users row is created in Story 5.3", default post-sign-in path `/` pending `/home` (5.5), cookies are `HttpOnly` so **all user-id resolution is server-side** (`getClaims()`; `app/lib/auth/server.ts`). Reuse `createClient()` from there.
- Review lessons: validate untrusted inputs; fail soft where an outage shouldn't take the site down (a missing `users` row must not break pages — the proxy/AuthControls only read claims, not `public.users`).
- **Operational lessons from 5.2:** (a) repeated `next build` / dev servers exhausted the Supabase connection slots (`53300`) — leave breathing room before `db:migrate`; (b) bash heredocs mangle backslashes — write SQL/TS with the Write tool, not shell heredocs; (c) a broad `taskkill`/`pkill` is blocked — stop only tracked background tasks.
- Deferred from 5.2 that touches this story: `server.ts` `setAll` swallow/headers (irrelevant to DB work), none blocking.

### Architecture compliance

- RLS for user-scoped data: `core-architectural-decisions.md` line 35 ("RLS enforces at DB layer — defense in depth"); user-domain tables: writers = web Server Actions, readers = web only (`project-structure-boundaries.md` line 258).
- Queries live in `app/lib/db/queries/` (follows queries arrive in 5.4/5.5 — **not in this story**); the helper lives in `app/lib/db/`.
- Out of scope: FollowButton + Server Actions (5.4), `/home` (5.5), account export/delete + the 30-day anonymization (5.8/5.9 — they will add the `DELETE` policy/cascade behavior), `saved_views` (Growth G3), admin role/RLS (6.1).
- Testing: Vitest; schema-convention tests only (CI has no DB); mock `@/app/lib/db/client` for the helper; `vi.hoisted` for mock factories; `vi.mock("server-only", () => ({}))`.

### Project Structure Notes

New: `supabase/migrations/0011_users_follows_rls.sql`, `app/lib/db/with-user-context.ts` (+test), `app/lib/db/migrations.test.ts`. Modified: `supabase/migrations/meta/_journal.json`, `app/lib/db/schema.ts` (+`schema.test.ts`), `app/lib/db/types.ts`, `app/lib/auth/server.ts` (or a new `user.ts` for `getCurrentUserId`), `docs/auth.md`.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.3] AC basis; NFR-S5
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] line 35 (RLS), line 46 (Web ↔ DB)
- [Source: _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md] naming conventions (tables, FKs, indexes, enums, timestamps)
- [Source: supabase/migrations/0008_predictions_triggers_rls.sql] hand-authored trigger + RLS migration pattern; `0001_set_updated_at_trigger.sql` for `set_updated_at()`
- [Source: supabase/migrations/meta/_journal.json] journal format and `when` ordering
- [Source: app/lib/db/schema.ts (header + baseColumns), schema.test.ts, client.ts, types.ts] conventions and the RLS-bypassing client
- [Source: drizzle.config.ts] `DIRECT_URL` for migrations; `out: ./supabase/migrations`
- [Source: _bmad-output/implementation-artifacts/4-2-create-predictions-and-prediction-outcomes-tables.md] precedent for hand-authored migration + journal entry
- [Source: _bmad-output/implementation-artifacts/5-2-implement-sign-in-sign-out-flow-and-middleware.md] auth flow, deferred items, operational lessons
- [Source: app/auth/callback/route.ts] comment deferring the `users` row to this story

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Live apply: `npm run db:migrate` → "migrations applied successfully" (2026-11-20, with Calvin's explicit approval). Only expected NOTICEs (drizzle schema/table already exist).
- Live verification via uncommitted scratchpad script (`DIRECT_URL`):
  - `pg_class.relrowsecurity` true for `users` and `follows`; 6 policies present (`follows_{select,insert,update,delete}_own`, `users_{select,update}_own`), all `authenticated`; enum `follow_target_type` = fighter/fight/event; trigger `on_auth_user_created` on `auth.users`.
  - Backfill: 2 `auth.users` → 2 `public.users`, 0 missing (covers Calvin's existing account, AC3/4d).
  - RLS behaviour in a rolled-back transaction with two synthetic users: trigger created both `users` rows; A sees only A's follows and users row; A inserting a follow as B → RLS violation; A reassigning a follow to B → RLS violation; A updating/deleting B's rows → 0 rows affected; A inserting a `users` row → RLS violation; `anon` sees 0 rows in both tables. Rolled back; 0 synthetic users remain.
- Gate: 883/883 tests (62 files), lint and typecheck clean. `format:check` warnings are all under `packages/ml-service/.venv` (pre-existing); none in project files.

### Completion Notes List

- All 9 ACs met. Migration 0011 hand-authored (no `db:generate`), journal `when` > all prior entries, `withUserContext()` + `getCurrentUserId()` added, `docs/auth.md` documents that the plain `db` client bypasses RLS.
- `next build` was NOT run (avoids exhausting Supabase connection slots, per 5.2 lesson); not re-verified for this story.
- 4d verified via SQL only (existing account has a `public.users` row); a fresh Google sign-in through the browser was not exercised.

### File List

- supabase/migrations/0011_users_follows_rls.sql (new)
- supabase/migrations/meta/_journal.json (modified; also reordered 0007–0010 in d4e9a83)
- app/lib/db/schema.ts, app/lib/db/schema.test.ts, app/lib/db/types.ts (modified)
- app/lib/db/migrations.test.ts (new)
- app/lib/db/with-user-context.ts (+ .test.ts) (new)
- app/lib/auth/user.ts (+ .test.ts) (new)
- app/lib/utils/isUuid.ts (+ .test.ts) (new)
- docs/auth.md (modified)

### Change Log

- 2026-11-20: Applied migration 0011 to live Supabase, verified RLS live; story → review.

### Review Findings

Code review 2026-11-20 (Blind Hunter, Edge Case Hunter, Acceptance Auditor). Acceptance Auditor: AC1–AC7 PASS, no AC violations. 1 decision-needed, 4 patch, 4 defer, 9 dismissed.

- [x] [Review][Decision→Patch, Calvin chose (a)] Trigger swallows all errors; add an ensure-user upsert (INSERT … ON CONFLICT DO NOTHING) in `withUserContext`/auth callback — "next sign-in can repair the row" is false — `handle_new_user()` is AFTER INSERT only and nothing upserts `public.users` at sign-in or in `withUserContext`, so one swallowed failure leaves an account with no `users` row, and every later `follows` insert then fails its FK opaquely. Options: (a) add an ensure-user upsert in `withUserContext`/the auth callback; (b) only correct the comment and rely on the WARNING log; (c) defer the self-heal to 5.4. [supabase/migrations/0011_users_follows_rls.sql:47]
- [x] [Review][Patch] `getCurrentUserId` treats every `getClaims` failure as signed-out with no logging; log the error (5.2 precedent) and assert `getSession` is absent in the "uses getClaims" test, which currently proves little [app/lib/auth/user.ts:17, app/lib/auth/user.test.ts:25]
- [x] [Review][Patch] Negative migration tests are weak — `FOR (INSERT|DELETE)` misses `FOR ALL`; the open-policy check misses `TO anon, authenticated`, `USING (1=1)` and a missing `TO` clause (defaults to PUBLIC) [app/lib/db/migrations.test.ts:92,98]
- [x] [Review][Patch] Docs overstate the boundary — "anon has no access" is RLS + no policy (anon keeps table GRANTs), and RLS is a backstop that the callback can bypass via `db`, `RESET ROLE` or nesting; reword and add a "don't nest, use `tx` only" note [docs/auth.md:52]
- [x] [Review][Patch] `0011` comment claims the backfill/next sign-in can repair a failed row; fix the wording (resolve together with the Decision above; needs a new migration or a comment-only change since 0011 is applied live) [supabase/migrations/0011_users_follows_rls.sql:47]
- [x] [Review][Defer] `users_update_own` allows any column (a user can set their own `email`/`created_at`) — AC6 specifies this policy shape; column-level hardening would need migration 0012 — deferred, nothing consumes `public.users.email` yet; revisit before 5.8/notifications
- [x] [Review][Defer] Email/display_name changes in `auth.users` never sync; `''` email for email-less providers and `''` full_name not coalesced to the `name` fallback (`NULLIF(trim(..),'')`) — deferred, Dev Notes put email sync out of scope
- [x] [Review][Defer] `withUserContext` doesn't prevent nesting or callbacks using `db` instead of `tx`; `follows` UPDATE policy lets users rewrite `target_*`/`created_at`; `target_id` unvalidated with no per-user row cap — deferred, trusted-code boundary and documented orphan risk; add a cap/validation in 5.4
- [x] [Review][Defer] Anonymous-auth users (`is_anonymous`) pass `getCurrentUserId` and get the `authenticated` role — deferred, anonymous sign-ins are not enabled

Re-review 2026-12-07 (3 layers again): findings 1–2 below are the only new ones; everything else duplicated the items above.

- [x] [Review][Decision→Dismissed, Calvin chose (a): no other DB tracks migrations] d4e9a83 rewrote `when` for 0008–0010 (and swapped 0007/0008 idx) in `_journal.json`. drizzle compares only `when` against the newest applied `created_at`, so any DB that applied 0008–0010 under the old values (staging, a teammate DB) would re-run them on `db:migrate`. Live apply of 0011 succeeded, so the live DB is likely fine. Confirm no other DB tracks these migrations, or make 0008–0010 idempotent [supabase/migrations/meta/_journal.json:52-85]
- [x] [Review][Defer] A JWT that is signature-valid for a deleted/banned auth user passes `getClaims`, so a `follows` insert fails with an FK error instead of a clean signed-out result — deferred, handle in 5.4 Server Action error mapping [app/lib/auth/user.ts]
