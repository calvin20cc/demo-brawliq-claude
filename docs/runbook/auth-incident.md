# Auth Incident Runbook (Story 6.6)

Scope: a suspected **compromised or incorrectly-granted admin account** — the one auth-adjacent
incident this codebase already has real, complete tooling for (`docs/runbook/admin-access.md`,
Story 6.1). This is **not** a runbook for a broader Supabase Auth service outage affecting
sign-ins generally — nothing in this codebase observes or alerts on that today (no status-page
integration, no sign-in-failure-rate alert), so writing a procedure for it here would be pure
invention rather than something grounded in what exists. If that kind of incident ever needs a
runbook, it needs new monitoring first.

This file restructures `admin-access.md`'s existing grant/revoke/ban model into a
detection → immediate-action → hygiene shape rather than re-explaining it from scratch — read
`admin-access.md` itself for the full model.

## Detection

- An unexpected `admin.role.granted` entry on `/admin/audit` (filter `action = admin.role.granted`)
  — scan `actorId`/`timestamp` for anything unrecognized. Remember `actorId` is `auth.uid()`, which
  is **NULL** when the grant happened via the Supabase SQL editor, dashboard, or service role
  (Story 6.1) — a NULL actor here isn't itself suspicious, it's simply how a dashboard-issued grant
  always looks.
- A suspicious sign-in flagged directly in Supabase's own Auth dashboard (new device, unusual
  location, etc.) for an account that already holds the admin role.

## Immediate actions

1. Revoke the role: `select public.revoke_admin('<user-uuid>');` (Supabase SQL editor — see
   `admin-access.md`'s "Revoke" section for the exact procedure).
2. **If compromise is suspected** (not just an incorrect grant), also **ban the account** in the
   Supabase Auth dashboard. A revoke alone stops _admin_ access; a ban stops the _account_ itself
   from being used while the incident is investigated.
3. Know the staleness window: an already-issued access token keeps claiming `admin` until it
   refreshes (up to ~1 hour), so a **read-only page** may still render for that long. This does
   **not** mean the account can still cause damage — `requireAdminAction()` re-reads the role (and
   the ban) from the database on every mutating action, so a revoked/banned admin is denied on
   their very next **action**, immediately, regardless of what their stale token still claims.

## Post-incident hygiene

1. **The revoke itself is already audited automatically** — `audit_admin_role_change()`'s trigger
   sits on `auth.users` directly, not in application code, so it cannot be skipped, forgotten, or
   bypassed by going through the Supabase dashboard instead of the app.
2. **Assess impact**: filter `/admin/audit` by the compromised account's `actorId` to see exactly
   what admin actions it performed while it had access (an ingest re-run? a cache purge? another
   role grant?). This is the same audit log, the same filters, Story 6.5 already built — nothing
   special is needed here beyond knowing to look.
3. Rotate or replace the account's credentials.
4. **No code regression test applies here.** Unlike a parser break (`ingest-failure.md`), this is a
   human-process control, not a bug in the codebase — if the incident revealed a process gap (e.g.
   `grant_admin` run without a second person's sign-off), the fix is a process change, not a test.

## Related

- `docs/runbook/admin-access.md` — the full grant/revoke/ban/verify model this runbook draws on.
- `docs/admin-audit.md` — the audit log viewer referenced above.
