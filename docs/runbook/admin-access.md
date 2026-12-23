# Admin Access Runbook (Story 6.1)

How admin users are defined, granted, revoked and verified. `/admin/*` is for internal operators
only (NFR-S5); everyone else is redirected to `/`.

## The model

- A user is an admin when their **verified JWT** has `app_metadata.role === "admin"`.
  The column behind it is `auth.users.raw_app_meta_data ->> 'role'`.
- **Never** use `user_metadata` (users can edit their own) and **never** the top-level `role`
  claim (that is the Postgres role Supabase switches to for RLS; setting it to `admin` would break
  that user's own requests).
- Three layers, all independent:
  1. `proxy.ts` (`app/lib/auth/proxy.ts`) checks the claim on every `/admin` and `/admin/**` page
     request. Signed-out visitors and non-admins get the **same** redirect to `/` — no sign-in
     redirect, no query string, nothing that reveals the route exists.
  2. `requireAdmin()` (pages/layouts) and `requireAdminAction()` (Server Actions + Route Handlers)
     in `app/lib/auth/admin.ts` re-check on the server.
  3. Postgres: `audit_log` has RLS enabled with no policies (the publishable key cannot read or
     write it); `grant_admin` / `revoke_admin` are executable by `service_role` only.
- **The proxy matcher excludes `/api/*` and any path ending in a static-looking extension** (`.json`,
  `.txt`, `.xml`, `.pdf`, `.css`, `.js`, …). An admin Route Handler — including a file-style route such
  as `/admin/export.json` — is therefore _not_ covered by the proxy and must call
  `requireAdminAction()` itself and return `forbiddenResponse()` on failure.
- `robots.txt` deliberately does **not** list `/admin` (it is public and would announce the route);
  the pages are `noindex` and the proxy redirects everyone who is not an admin.
- Admin responses carry `Cache-Control: private, no-store`.

## Make the first admin (bootstrap)

Requires migration `0014_admin_role_audit.sql` to be applied to the target Supabase project, and the
person to have signed in once (so an `auth.users` row exists).

1. Supabase Dashboard → SQL Editor (runs as `postgres`).
2. Find the user id: `select id, email from auth.users where email = 'you@example.com';`
3. `select public.grant_admin('<user-uuid>');`
4. The person signs out and back in (the claim is baked into the token at issue/refresh).

## Revoke

`select public.revoke_admin('<user-uuid>');`

- **Staleness:** an already-issued access token keeps saying `admin` until it refreshes (≤ ~1h).
  Pages (read-only) may still render for that long. **Actions are authoritative:**
  `requireAdminAction()` re-reads the role from the database, so a revoked admin is denied on the
  very next action.

- **Bans:** the action check also denies a user whose `banned_until` is in the future, so banning a
  compromised admin in the dashboard takes effect on their next action (revoke the role too).
- **Signed in but redirected from `/admin`?** The usual cause is a token issued before the grant:
  sign out and back in. The server logs `[auth] /admin denied: …` with the reason (no claims logged).

## Verify

```sql
-- the role is set
select id, raw_app_meta_data ->> 'role' as role from auth.users where id = '<user-uuid>';
-- the change was audited (actor_id is NULL when done in the SQL editor / dashboard)
select timestamp, action, actor_id, actor_role, target_id, payload_jsonb
from public.audit_log
where action like 'admin.role.%'
order by timestamp desc limit 10;
```

**Known gap:** the audit trigger never blocks a grant (a failed audit insert only raises a Postgres
WARNING, so an audit problem can never break sign-in/sign-up). If `audit_log` ever changes shape and
the insert starts failing, grants would commit **without** an audit row — after any `audit_log`
schema change, re-run the grant/revoke check in a rolled-back transaction and look for
`audit_admin_role_change: audit row skipped` in the Postgres logs.

Editing `raw_app_meta_data` by hand in the dashboard is audited too: the trigger sits on
`auth.users`, not in app code. Only changes to/from `admin` are recorded; the payload holds
`{from, to}` and no email.

## What a non-admin sees

A redirect to `/` for any `/admin/**` URL, existing or not (same status, same headers). Do not add
a link to `/admin` anywhere in the public UI.

## Related

- `docs/auth.md` — overall auth flow.
- `docs/admin-ingest.md` — the `/admin/ingest` dashboard and re-run (Stories 6.2, 6.3).
- `docs/admin-cache.md` — the `/admin/cache` purge page (Story 6.3).
- `docs/alerting.md` — Sentry → Slack alerting configuration (Story 6.4).
- `docs/admin-audit.md` — the `/admin/audit` log viewer and CSV export (Story 6.5).
- `docs/runbook/ingest-failure.md`, `ml-outage.md`, `cache-stampede.md`, `auth-incident.md` —
  operational incident runbooks (Story 6.6).
- Migration: `supabase/migrations/0014_admin_role_audit.sql` (hand-authored; do **not** run `db:generate`).
