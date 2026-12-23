# Story 6.1: Admin Role Assignment + Middleware Gating

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **developer**,
I want **admin users distinguished from regular users, with the proxy and server-side helpers enforcing access to `/admin/*`**,
so that **only authorized internal users can reach operational surfaces** (NFR-S5, AR20).

## Acceptance Criteria

AC1–AC4 are the epic's. AC5–AC13 are the guardrails this repo needs to make them work end-to-end. **The epic's literal wording ("custom JWT claim `role=admin`", "`middleware.ts`") collides with Supabase and Next 16 — see "The traps" 1–2 and "Open Questions" 1–2 and get Calvin's call before `dev-story`.**

1. **Role claim.** A user is an admin when their **verified** JWT carries the admin marker (recommended: `app_metadata.role === "admin"`; see Open Question 1). The marker can only be set server-side (SQL / Supabase dashboard / a `service_role`-only SQL function) — **never** by the user, never through `user_metadata`, never from a client-supplied value.
2. **Proxy gate.** `proxy.ts` (Next 16's renamed `middleware.ts`) checks the claim on **every** `/admin` and `/admin/*` request (case/percent-encoding/duplicate-slash safe — same normalisation as `isProtectedPath`). Non-admins **and signed-out visitors** are redirected to `/` — never to `/auth/signin`, never with a `next` param, never with a body or header that reveals `/admin` exists. The redirect carries `Cache-Control: private, no-store`.
3. **Server-side helpers.** `requireAdmin()` (pages/layouts) and `requireAdminAction()` (Server Actions + Route Handlers) in `app/lib/auth/admin.ts` re-check admin status **independently of the proxy**, so a proxy bypass (matcher gap, a Route Handler under `/api`, a future non-`/admin` path) is not enough. They fail closed on any error.
4. **Audit.** The `audit_log` table records **every admin role assignment and revocation** — including ones made directly in the Supabase dashboard or SQL editor (a DB trigger, not app code, so no path can skip it). The row records who granted it (when known), the target user, and the new/old role.
5. **Authoritative check for mutations.** A JWT can carry a stale role for up to its lifetime (≤ 1h) after a revocation. The proxy/page gate may rely on the JWT claim, but `requireAdminAction()` (anything that mutates or exposes operational data) **also reads the current role from the database** and denies if it is no longer admin. Revocation therefore takes effect on the next action, not the next token refresh.
6. **`/admin` shell.** A minimal `app/admin/layout.tsx` (calls `requireAdmin()`, `noindex`) + `app/admin/page.tsx` (a plain "Admin" landing with the signed-in admin's email and "ingest dashboard — Story 6.2" placeholder text) so the gate has a real route to protect and test. No nav link to `/admin` anywhere in the public UI (a link would advertise the route).
7. **Not discoverable.** `/admin` is disallowed in `robots.txt`, excluded from the sitemap, `noindex`, and `/admin/*` returns the **same** redirect to non-admins whether or not the sub-path exists (no 404-vs-redirect oracle).
8. **DB defence in depth (AR20).** Migration `0014` (hand-authored): (a) the audit trigger + `grant_admin` / `revoke_admin` convenience functions (AC4); (b) **`ENABLE ROW LEVEL SECURITY` on `audit_log`** with no policies for `anon`/`authenticated` (today it has none — see trap 6); (c) explicit `REVOKE ALL` on the functions from `public, anon, authenticated`. The Drizzle `db` client (role `postgres`) still reads/writes `audit_log` unchanged.
9. **Claim helpers are pure + shared.** `isAdminClaims(claims)` (pure, no I/O) is the single definition of "admin claim", used by the proxy and the helpers; it accepts only the exact string `"admin"` at the exact path, nothing truthy-ish, and never looks at `user_metadata`.
10. **Fail closed.** `getClaims()` throwing / returning no claims / a malformed claims shape / a DB error during the authoritative check ⇒ **not admin**, logged (sanitised, no token/email), never a 500 that distinguishes admin from non-admin.
11. **Bootstrap documented.** `docs/runbook/admin-access.md`: how to make the first admin (SQL editor / dashboard), how to grant/revoke afterwards, how to verify (the JWT after re-login, the `audit_log` row), the ≤1h JWT-staleness note, and "never use `user_metadata`".
12. **No new dependency, no secret exposure.** Only existing packages; nothing about admin logic is shipped to the browser bundle (`server-only` on the helpers); no admin claim is read client-side.
13. **Tests + gate.** Unit tests for `isAdminClaims`, `isAdminPath`, the proxy (matrix below), `requireAdmin` / `requireAdminAction`, the `/admin` layout/page, robots/sitemap, and a **migration test** for 0014 (like `migration-0013.test.ts`); typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Path + claim primitives (AC: 2, 7, 9)
  - [x] 1a. `app/lib/auth/paths.ts`: add `ADMIN_PREFIX = "/admin"` and `isAdminPath(pathname)` using `normalizePathname` (matches `/admin`, `/admin/…`, `/%61dmin`, `//admin`, `/admin/`; **not** `/administrator`, `/adminx`). Update the stale comment ("/admin/* gating is Story 6.1, not here") on `PROTECTED_PREFIXES`. **Do not** add `/admin` to `PROTECTED_PREFIXES` (that list redirects to sign-in, which would leak). Extend `paths.test.ts`.
  - [x] 1b. `app/lib/auth/adminClaims.ts` (pure, no `server-only` so the proxy and tests can import it): `isAdminClaims(claims: unknown): boolean` — true only for `claims.app_metadata.role === "admin"` (exact path/string from Open Question 1). `adminClaims.test.ts`: missing/`null`/non-object claims, `role: "Admin"`, `["admin"]`, `true`, `user_metadata.role = "admin"` (must be **false**), top-level `role: "admin"` (must be **false**), `app_metadata` as a string.
- [x] Task 2: Proxy gate (AC: 2, 10)
  - [x] 2a. `app/lib/auth/proxy.ts`: keep the single `getClaims()` call (nothing may run between `createServerClient` and it); capture `claims` as well as `signedIn`. After the session refresh and **before** the protected-path rule: `if (isAdminPath(pathname) && !isAdminClaims(claims))` → `NextResponse.redirect(new URL("/", request.url))` (307 GET/HEAD, 303 otherwise, like the sign-in redirect), `Cache-Control: private, no-store`, carrying over the refresh cookie/header jars exactly as the existing redirect does. A `getClaims` throw leaves `claims` undefined ⇒ redirect (fail closed). Use `siteOrigin`-style origin handling consistent with the existing redirect.
  - [x] 2b. `proxy.test.ts` — **extend**, don't rewrite. Matrix: signed-out → `/` ; signed-in non-admin → `/` ; admin → `NextResponse.next` ; `getClaims` throws → `/` ; `user_metadata.role = "admin"` → `/` ; `/admin`, `/admin/`, `/admin/anything/deep`, `/ADMIN`?, `/%61dmin`, `//admin` all gated (record what Next actually routes — see trap 4); `/administrator` **not** gated; POST to `/admin/x` → 303; redirect target is exactly `/` with **no** query string; refreshed cookies carried onto the redirect; existing protected-path tests unchanged.
- [x] Task 3: Server-side helpers (AC: 3, 5, 10, 12)
  - [x] 3a. `app/lib/auth/admin.ts` (`import "server-only"`): `getAdminUserId(): Promise<string | null>` — `getClaims()` (verified) → `isAdminClaims` → `isUuid(sub)`; never throws (log sanitised, return null). `requireAdmin(): Promise<{ userId: string }>` — for Server Components/layouts: on non-admin call `redirect("/")` (**outside** any try/catch — `redirect` throws by design; see the 5.6 flag about swallowing Next control-flow signals). `requireAdminAction(): Promise<AdminActionResult>` where `AdminActionResult = { ok: true; userId: string } | { ok: false; error: "forbidden" }` — claims check **plus** the authoritative DB check (3b); for Route Handlers a tiny `forbiddenResponse()` returns an empty-body `404`-shaped or `403` response per Open Question 2 (never a body naming "admin").
  - [x] 3b. `app/lib/db/queries/adminRole.ts`: `isCurrentlyAdmin(userId): Promise<boolean>` — one read of `auth.users.raw_app_meta_data->>'role'` through the plain `db` (`postgres` role, parameterised `sql`, `isUuid` guard, `select … from auth.users where id = $1 and deleted_at is null`). Errors → false (fail closed) + sanitised log. This is read-only and used **only** by `requireAdminAction()`.
  - [x] 3c. Tests: `admin.test.ts` (claims admin + DB admin → ok; claims admin + DB says revoked → forbidden; claims non-admin → forbidden **without** a DB read; DB throws → forbidden; `getClaims` error → null; `requireAdmin` redirects non-admins to `/` and returns the id for admins; not importable from a client bundle — `server-only` present). `adminRole.test.ts` (parameterised, uuid guard, soft-deleted → false).
- [x] Task 4: `/admin` shell + discoverability (AC: 6, 7)
  - [x] 4a. `app/admin/layout.tsx` (server; wraps children in `<Suspense>` + an async inner component that awaits `requireAdmin()` — the cookies read makes it dynamic under `cacheComponents`; follow the `AuthControls` pattern; `export const metadata = { robots: { index: false, follow: false } }`). `app/admin/page.tsx`: heading "Admin", the admin's email (read via the existing server client, not from a prop the client can set), a placeholder list ("Ingest dashboard — Story 6.2"). **Do not** add it to `primaryNav` or `TopNav`.
  - [x] 4b. `app/robots.ts`: add `/admin` to the disallow list (extend the robots test). `app/sitemap.ts`: confirm nothing emits `/admin` (add an assertion). Because a `Disallow: /admin` line itself reveals the path — see Open Question 3 (recommend accepting it: the route is gated, not secret).
  - [x] 4c. Component tests: layout renders children for an admin; for a non-admin `redirect` is called and children are **not** rendered; page axe-clean; `noindex` present.
- [x] Task 5: Migration `0014` (AC: 4, 8) — **hand-authored; do NOT run `db:generate`** (snapshots only exist through 0007, it would re-emit 0008–0013)
  - [x] 5a. `supabase/migrations/0014_admin_role_audit.sql` + a `meta/_journal.json` entry with `when` **> 1793331336359** (the last entry, 0013), `tag: "0014_admin_role_audit"`. Contents, in order, all re-runnable (`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`, `IF NOT EXISTS`):
    1. `ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;` — no policies (default deny for `anon`/`authenticated`; `postgres`/`service_role` bypass). Comment why.
    2. `public.audit_admin_role_change()` — `SECURITY DEFINER`, `SET search_path = ''`, trigger function on `auth.users` `AFTER INSERT OR UPDATE OF raw_app_meta_data`: compute `old_role`/`new_role` from `raw_app_meta_data->>'role'`; when they differ and either is `'admin'`, `INSERT INTO public.audit_log (actor_id, actor_role, action, target_table, target_id, payload_jsonb)` with `action = 'admin.role.granted'` / `'admin.role.revoked'`, `actor_id = auth.uid()` (NULL in the SQL editor / dashboard / service role), `actor_role = coalesce(<jwt role>, 'system')`, `target_table = 'users'`, `target_id = NEW.id`, `payload_jsonb = jsonb_build_object('from', old_role, 'to', new_role)`. **Never raises** (wrap in `EXCEPTION WHEN OTHERS THEN RAISE WARNING`) — an audit hiccup must not block a sign-in/signup (the same lesson as the 5.3 `on_auth_user_created` trigger). Payload carries **no email**.
    3. `DROP TRIGGER IF EXISTS` + `CREATE TRIGGER on_auth_user_admin_role_change` using the function.
    4. `public.grant_admin(target uuid)` / `public.revoke_admin(target uuid)` — `SECURITY DEFINER`, `search_path=''`, set/remove `raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'` (`- 'role'` for revoke) on that one user, raise if the user does not exist; **the trigger writes the audit row**, so there is exactly one audit path. `REVOKE ALL … FROM public, anon, authenticated` (and `GRANT EXECUTE` to `service_role` only).
  - [x] 5b. `app/lib/db/migration-0014.test.ts` — static SQL assertions in the style of `migration-0013.test.ts` / `migration-0012.test.ts`: RLS enabled on `audit_log`, trigger + both functions are `SECURITY DEFINER` with `search_path = ''`, `REVOKE … FROM public, anon, authenticated` present, the trigger fires only when the role actually changes, never-raises exception block present, no email in the payload, journal `when` strictly greater than 0013's, migration re-runnable (no bare `CREATE TRIGGER`/`CREATE FUNCTION`).
  - [x] 5c. **HALT before applying live.** Applying `0014` to the live Supabase (and the bootstrap grant for Calvin's account) needs Calvin's explicit approval — same rule as 5.3/5.8/5.9. Verify live in a **rolled-back** transaction first (grant → audit row written; revoke → row written; `anon`/`authenticated` cannot `SELECT` `audit_log` nor `EXECUTE` `grant_admin`).
- [x] Task 6: Docs (AC: 11)
  - [x] 6a. `docs/runbook/admin-access.md` (new — sits beside `google-oauth-setup.md`): the model (where the claim lives, why not `role`), first-admin bootstrap (SQL: `select public.grant_admin('<uuid>');` run as `postgres` in the SQL editor), grant/revoke, verification (sign out/in, check the `audit_log` row), the ≤1h staleness note and that actions re-check the DB, "never `user_metadata`", and what a non-admin sees. Update `docs/auth.md` (Admin section + "what `/admin` does for non-admins") and the stale comment in `paths.ts`.
- [x] Task 7: Verification (AC: 13)
  - [x] 7a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test` (baseline **1493 passing** after 5.10). `next build` **once, at the end** (Supabase 53300 connection-slot exhaustion from repeated builds is a known issue); `/admin` must appear as dynamic/PPR and every other route is unchanged.
  - [ ] 7b. Manual (needs `0014` applied + a browser; ask Calvin): signed-out → `/admin` lands on `/`; non-admin account → `/`; after `grant_admin` + re-login → `/admin` renders; after `revoke_admin`, a Server Action (6.3+) is denied immediately while the page may still render until the token refreshes; `audit_log` has both rows. If not done, list under "NOT done" and do **not** claim it.

## Dev Notes

### Scope boundaries (do not expand)

- In: the claim definition + pure helpers, the proxy gate, `requireAdmin`/`requireAdminAction` (+ the authoritative DB read), the minimal `/admin` shell, robots/sitemap, migration `0014` (audit trigger, grant/revoke functions, RLS on `audit_log`), docs/runbook.
- Out: the ingest dashboard (6.2), re-run / cache-purge actions (6.3), Slack alerting (6.4), the audit-log **viewer** (6.5 — this story only guarantees rows are written), the remaining runbooks (6.6), an admin UI for granting roles (grants are SQL-only by design), MFA/AAL2 for admins (Open Question 5), RLS policies for future admin tables (each later story adds its own), role types beyond `admin`, any admin nav link, any change to the public RLS policies from 5.3.

### What exists today (read these before editing)

- `proxy.ts` → `app/lib/auth/proxy.ts` (`updateSession`): one `supabase.auth.getClaims()` call (verifies the JWT signature, refreshes an expiring session), `signedIn = Boolean(data?.claims)`, a cookie/header jar that must be carried onto any redirect, a catch that fails closed (treats as signed-out). The matcher excludes `/api/*` and static assets — **so `/admin` pages are covered but any Route Handler is not** (trap 3).
- `app/lib/auth/paths.ts` — `PROTECTED_PREFIXES = ["/home", "/follows", "/account"]` (comment says admin gating is 6.1), `normalizePathname`, `isProtectedPath`, `safeNextPath` (already refuses `/auth/*`), `siteOrigin`.
- `app/lib/auth/user.ts` — `getCurrentUserId()` via `getClaims()` (verified), `isUuid` guard, never throws, logs failures. `app/lib/auth/server.ts` — the Server Component Supabase client; `redirect.ts` — `authRedirect` (`private, no-store`).
- `app/lib/db/schema.ts` — `auditLog` (`actor_id`, `actor_role`, `action`, `target_table`, `target_id`, `payload_jsonb`, `request_id`, `timestamp`). Writers so far: `recordExportAudit` (`actorRole: "user"`, action `account.data_export.requested`), the 5.9 deletion service/`purge_deleted_accounts()` (`actor_role: 'system'`, action `account.deletion.purged`, anonymises `actor_id`/`target_id` at purge). **Action naming convention: dotted lowercase `<domain>.<thing>.<verb>`** — use `admin.role.granted` / `admin.role.revoked`.
- `app/lib/db/with-user-context.ts` — the `authenticated`-role transaction helper; **not** used here (admin reads/writes go through the plain `db`, authorised in code by `requireAdminAction`).
- `supabase/migrations/` — `0000`–`0013`; `meta/_journal.json` last `when` = **1793331336359**. Hand-authored since 0008 (snapshots stop at 0007). `0013` already schedules `purge_deleted_accounts()` — a deleted account's admin audit rows get `actor_id`/`target_id` nulled; that is intended.
- `docs/auth.md`, `docs/runbook/` (`google-oauth-setup.md`, `ml-service-deploy.md`, `model-retraining.md`), `app/robots.ts` (disallows `/api/`, `/auth/`, `/home`, `/follows`, `/account`).
- No `app/admin/`, no admin claim, no `requireAdmin` anywhere yet.

### The traps

1. **`role` is a reserved JWT claim in Supabase.** The top-level `role` claim is the **Postgres role** PostgREST/RLS switch to (`authenticated`/`anon`). Putting `role: "admin"` at the top level (what the epic literally says) would make every request from that user try `SET ROLE admin` and break RLS for them. Use `app_metadata.role` (editable only by service role / dashboard; **not** by the user, unlike `user_metadata`) — or a custom access-token hook claim with a non-reserved name. Recommended and specified here: `app_metadata.role = "admin"`. `app_metadata` appears in the JWT under `claims.app_metadata`. Confirm the exact claim shape from a real decoded token — **do not guess** — and write `isAdminClaims` against it.
2. **Next 16 renamed `middleware.ts` → `proxy.ts`** (5.2 already did this). The epic AC's file name is stale; the gate lives in `proxy.ts`/`updateSession`. Read `node_modules/next/dist/docs/` for proxy semantics before relying on anything (AGENTS.md).
3. **The proxy matcher excludes `/api/*`.** So a future admin Route Handler under `/api/admin/*` would **not** be protected by the proxy. Admin Route Handlers must call `requireAdminAction()` themselves (AC3), and the matcher must not be widened to cover `/api` (ingest/revalidate webhooks must not pay session-refresh latency). Put a comment in `proxy.ts` and the runbook.
4. **Path normalisation.** Next decodes the path when routing, so `/%61dmin` reaches `/admin`; `//admin` and a trailing slash also route there. Always gate on `normalizePathname(pathname)` (already used by `isProtectedPath`) — and **test what Next actually does** with each variant rather than assuming; if a variant can reach the page but not the gate, that's a bypass. `/administrator` must not match (prefix needs `=== "/admin"` or `startsWith("/admin/")`).
5. **No existence oracle.** Redirecting signed-out users to `/auth/signin?next=/admin` (what `isProtectedPath` does) would reveal that `/admin` exists and invite probing. Everyone who isn't an admin — signed-in or not — gets the **same** `/` redirect, same status, same headers, no query. A 404 for non-existent sub-paths vs a redirect for real ones would also be an oracle: the proxy decides **before** routing, so every `/admin/**` request gets the identical response.
6. **`audit_log` has no RLS today.** `public.audit_log` was created in `0000` and never RLS-enabled; Supabase exposes `public` tables to PostgREST with the publishable key, so unless table grants were revoked, an anon client may be able to read (and write!) audit rows. Verify the live grants during Task 5c (rolled-back query against `information_schema.role_table_grants` / try a select as `anon`), enable RLS with **no** policies, and record the finding. The Drizzle `db` connects as `postgres` (bypasses RLS) so no app code changes; `purge_deleted_accounts()` is `SECURITY DEFINER`, unaffected.
7. **Stale JWT ≠ revoked admin.** After `revoke_admin`, the user's existing access token still says `admin` until refresh. Hence AC5: the DB re-check in `requireAdminAction()`. The page gate (`requireAdmin`) may use the claim only — pages render read-only data; mutations are what must be authoritative. Document this; don't try to force-refresh tokens.
8. **Never trust `user_metadata`.** Users can write their own `user_metadata` through the client SDK. A single `claims.user_metadata?.role` read is a privilege-escalation hole; the test matrix must include it.
9. **Audit from the DB, not the app.** Role changes happen in the dashboard/SQL editor, where no app code runs — only a trigger on `auth.users` sees them all. The trigger must never raise (it runs inside signup/sign-in transactions; a raised error would block authentication), must be `SECURITY DEFINER` with `search_path = ''`, and must put no email/PII in `payload_jsonb`. `auth.uid()` is NULL outside an authenticated request — `actor_id` NULL means "done in the SQL editor/dashboard"; that's expected and documented.
10. **`redirect()` throws.** `requireAdmin()` calls `redirect("/")`; never wrap it in a try/catch that would swallow Next's control-flow signal (the pre-existing 5.5/5.6 issue with `catch` blocks around dynamic APIs — don't copy it; use `unstable_rethrow` if a catch is unavoidable).
11. **Server-only.** `admin.ts` and `adminRole.ts` import `server-only`; `adminClaims.ts` is pure (the proxy and tests need it) and must **not** import secrets or `db`. Nothing about role logic goes to the browser; there is no client-side "is admin" hook (it would be advisory UI at best and invite trusting it).
12. **Static rendering.** The root layout must stay static. `/admin` is dynamic by nature (cookies); isolate it in its own layout under `<Suspense>`; don't touch the root layout. Re-check the build route table.
13. **Don't build 6.2+ here.** Resist adding an ingest table, "re-run" buttons or an audit viewer to prove the gate works — the placeholder page and tests are the proof.
14. **Live changes need approval.** Applying `0014`, granting the first admin, and any rolled-back live verification are DB writes against the live Supabase — ask Calvin first; list as "NOT done" otherwise. Never read `.env*`.

### Proxy test matrix (Task 2b — write it first)

| Request | Claims | Expected |
|---|---|---|
| `GET /admin` | none (signed out) | 307 → `/` , `private, no-store`, no query |
| `GET /admin/ingest` | non-admin | 307 → `/` |
| `GET /admin/ingest` | `app_metadata.role="admin"` | passes through |
| `GET /admin` | `user_metadata.role="admin"` only | 307 → `/` |
| `GET /admin` | top-level `role="admin"` only | 307 → `/` |
| `GET /admin` | `getClaims` throws | 307 → `/` |
| `POST /admin/x` | non-admin | **303** → `/` |
| `GET /admin/`, `//admin`, `/%61dmin`, `/admin//x` | non-admin | all redirected |
| `GET /administrator` | non-admin | **not** gated by this rule |
| `GET /home` | signed out | unchanged: `/auth/signin?next=/home` |
| refresh set cookies | any redirect | cookies/headers carried onto the redirect |

### Previous story intelligence (5.2, 5.3, 5.9, 5.10)

- 5.2: the proxy contract (single `getClaims` call, fail-closed catch, cookie/header jars, 303 for non-GET); `safeNextPath` already refuses `/auth/*`. The code-review lesson: matcher/normalisation tests matter — most review findings were gaps there.
- 5.3: hand-authored migrations + manual journal entry (`when` must increase), the `on_auth_user_created` trigger pattern (**never raises**, `SECURITY DEFINER`, `search_path=''`), live apply + RLS verification via a **rolled-back** transaction with Calvin's approval; `withUserContext` is for user-scoped RLS tables, not admin work.
- 5.9: `audit_log` conventions (`actor_role` `'user'`/`'system'`, dotted actions, no PII in payload, anonymised at purge), migration tests as static SQL assertions, re-runnable migrations (`IF [NOT] EXISTS`, guarded blocks).
- 5.10: tests assert behaviour; docs for every feature; "NOT done" must be explicit; `next build` once at the end.

### Git intelligence

Recent: `6d3ce7d`/`9f4cfd6` (ingest fixes), `b0ba704` (CI pinning), `01bb906` (scheduled ML predictions). Branch `dev`, clean. Conventions: `feat(6.1): …` per phase, colocated tests, prettier, lefthook lint+format. **This story has one migration (`0014`).**

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe` (no `user-event`: `fireEvent`); mock `next/navigation` (`redirect` throws a sentinel), `@/app/lib/auth/server`, `@/app/lib/db/client`; proxy tests follow the existing `proxy.test.ts` harness (mock `@supabase/ssr`'s `createServerClient`). Migration tests are static SQL string assertions. Baseline before this story: **1493 tests passing**; extend, don't rewrite.

### Build / environment cautions

- `next build` **once**, at the end (repeated local builds exhaust the Supabase connection slots, 53300).
- The sandbox may have no network egress to the live DB; live verification is a separate, approved step.

### Latest tech notes

- Supabase JWT: reserved claims include `role`, `aal`, `session_id`, `sub`; `app_metadata` (server-writable only) and `user_metadata` (user-writable) are included in the access token. `auth.users.raw_app_meta_data` is the column behind `app_metadata`. Changing it does not alter already-issued tokens.
- `supabase.auth.getClaims()` verifies the JWT signature (asymmetric keys via JWKS, or an Auth-server round-trip for symmetric) and returns `{ data: { claims } }`; `getSession()` does **not** verify and must not gate anything.
- Next 16: `proxy.ts` replaces `middleware.ts`; route groups don't affect URLs; `redirect()` is a thrown control-flow signal; dynamic APIs under `cacheComponents` need `<Suspense>`. Verify against `node_modules/next/dist/docs/` before use.

### Open Questions — need Calvin's call before `dev-story`

1. **Where does the admin marker live?** Recommended: `app_metadata.role = "admin"` (server-writable only, shows up in the JWT, no hook needed). The epic's literal top-level `role=admin` would break Supabase RLS (trap 1) so it's off the table. Alternative: an `admin_users` table + a Supabase **custom access token hook** adding a non-reserved claim (e.g. `user_role`) — more moving parts (hook config in the dashboard), but admins become a queryable table with its own RLS.
2. **What does a non-admin see?** Recommended (epic): redirect to `/` for everyone who isn't an admin, signed-in or not. Alternative: render the app's normal 404 (looks like the route doesn't exist) — arguably a purer "no leak", but the epic says redirect, and a redirect to `/` is the same for all `/admin/**` paths.
3. **robots.txt `Disallow: /admin`?** Recommended: yes — it keeps well-behaved crawlers away; the path is gated, not secret, so naming it is acceptable. Alternative: omit it and rely on `noindex` + the gate only.
4. **Who is the first admin, and when?** Recommended: Calvin's own account, granted via `select public.grant_admin('<uuid>')` in the SQL editor **after** migration `0014` is applied live (needs your explicit approval). Confirm you want me to prepare the SQL and the runbook but run nothing against live without a go-ahead.
5. **Admin MFA?** Recommended: not in this story (single-admin internal tool, Google sign-in); note it as a follow-up for before admin actions can mutate production (6.3). Alternative: require `aal2` in `isAdminClaims` now — needs MFA enrolment UI that doesn't exist.
6. **Enable RLS on `audit_log` now?** Recommended: yes, in `0014` (trap 6) — the table has none today. It is the one change here that touches data outside the admin feature; it cannot affect the app (the Drizzle client is `postgres`) but it will fail closed for anyone using the publishable key directly. Alternative: split it into its own hotfix migration/story.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Trigger `WHEN` clauses cannot reference `TG_OP` (and `OLD` does not exist on INSERT), so migration 0014 uses TWO triggers (insert / update) instead of the single `INSERT OR UPDATE` trigger sketched in the story; a migration test guards against `TG_OP` in a WHEN clause.
- Next redirects `//admin` to `/admin` (308) before the proxy's gate matters; `/admin`, `/admin/ingest`, `/%61dmin` all returned 307 → `/` with `private, no-store` on the dev server.
- `app/components/analytics/trackers.test.tsx > LandingTracker > blocked sessionStorage` FAILS on a clean checkout too (verified with `git stash`) — pre-existing, unrelated to 6.1.

### Completion Notes List

- Implemented with the story's recommended defaults for Open Questions 1–6 (app_metadata.role; redirect to `/`; `Disallow: /admin`; RLS on `audit_log` in 0014; no admin MFA yet).
- Final gate: typecheck, `eslint --max-warnings=0` and `prettier --check app docs` clean; 1587/1588 tests pass (1493 baseline + new) — the single failure is the pre-existing trackers test above; `next build` OK once (`/admin` is `◐`, other routes unchanged).
- **Live DB (applied 2026-12-19 with Calvin's approval):** pre-check confirmed the exposure (trap 6): `audit_log` had RLS off and `anon`/`authenticated` held INSERT/SELECT/UPDATE/DELETE/TRUNCATE. Verified FIRST in a rolled-back transaction (25/25 checks: grant/revoke/raw-edit/insert-as-admin each write the right audit row, unrelated updates write none, a missing user raises, `anon` and `authenticated` cannot execute `grant_admin`/`revoke_admin` and see/insert/update/delete zero `audit_log` rows, `postgres` still can). Then applied with `npm run db:migrate` (the tracking table was current through 0013, so only 0014 ran; now `id 15`). Post-check: RLS on, 3 functions + 2 triggers present, no test users or audit rows left, 0 admins.
- **Code review (2026-12-20, high effort):** 0 bugs, 6 nits, all applied except where noted: (1) `Disallow: /admin` removed from robots.txt (a public file announcing the route) + test inverted; (2) matcher gap documented (paths ending in .json/.txt/.xml/… and /api skip the proxy; such admin handlers must call `requireAdminAction()`); (3) proxy now logs WHY a signed-in user was bounced (no admin claim / getClaims error), never the claims; (4) `isCurrentlyAdmin` also denies `banned_until` in the future (column verified live); (5) audit-trigger swallow-on-failure documented as a known gap in the runbook (migration unchanged — already live); (6) proxy sets `Cache-Control: private, no-store` on all /admin responses, layout comment reworded. 1592/1593 tests (the 1 failure is the pre-existing trackers.test.tsx one), typecheck/lint/prettier clean.
- Note: `0012` and `0013` were already applied live (the 5-8/5-9 notes saying otherwise are stale).
- **NOT done:** the first-admin grant (`select public.grant_admin('<uuid>')` — not requested yet) and the browser walkthrough (Task 7b). Until someone is granted, nobody can open `/admin`.
- Admin Route Handlers, when added (6.3), must call `requireAdminAction()` + `forbiddenResponse()` — the proxy matcher excludes `/api/*`.

### File List

New: `app/lib/auth/adminClaims.ts` (+test), `app/lib/auth/admin.ts` (+test), `app/lib/db/queries/adminRole.ts` (+test), `app/admin/layout.tsx`, `app/admin/page.tsx`, `app/admin/AdminHome.tsx` (+test), `supabase/migrations/0014_admin_role_audit.sql`, `app/lib/db/migration-0014.test.ts`, `docs/runbook/admin-access.md`.
Changed: `app/lib/auth/paths.ts` (+test), `app/lib/auth/proxy.ts` (+test), `app/robots.ts` (+test), `app/sitemap.test.ts`, `supabase/migrations/meta/_journal.json`, `docs/auth.md`.
