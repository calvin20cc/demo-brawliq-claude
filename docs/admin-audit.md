# Admin audit log viewer (`/admin/audit`, Story 6.5)

Admin-only (see `docs/runbook/admin-access.md`), gated by `requireAdminStrict()` — the same strict,
database-rechecked gate as `/admin/ingest`, not the weaker `requireAdmin()` used by `/admin/cache` —
because this page shows real operational and compliance data. Read-only: this page never writes to
`audit_log` itself.

## What it shows

Every row in `audit_log`, paginated by `timestamp DESC`, with filters for `actorId` (exact UUID
match), `actorRole`, `action`, `targetTable`, and an inclusive `dateFrom`/`dateTo` range. Each row
expands (native `<details>`) to show the full `payloadJsonb`.

The filter dropdowns (`action`, `actorRole`, `targetTable`) are populated from a live
`SELECT DISTINCT` against the table (`fetchDistinctActions()` etc. in
`app/lib/db/queries/auditLog.ts`), not a hardcoded list — so a new `action` string added by a future
story shows up automatically, with no code change to this page.

As of Story 6.5, the real `action` values in the data are:

| Action                                      | Written by                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| `admin.role.granted` / `admin.role.revoked` | `supabase/migrations/0014_admin_role_audit.sql`'s trigger on `auth.users`    |
| `admin.ingest.rerun`                        | `app/actions/adminIngest.ts`                                                 |
| `admin.cache.purge`                         | `app/actions/adminCache.ts`                                                  |
| `account.data_export.requested`             | `app/lib/account/exportRequests.ts`                                          |
| `account.deletion.requested`                | `app/lib/account/deleteAccount.ts`                                           |
| `account.deletion.purged`                   | `supabase/migrations/0013_account_deletion.sql`'s `purge_deleted_accounts()` |

## NULL `actor_id` / `target_id`

`purge_deleted_accounts()` (migration `0013`) nulls both columns on a deleted user's **existing**
audit rows as part of anonymizing the compliance trail — the one sanctioned mutation against this
otherwise append-only table. A row with a null actor is normal, expected data, not corruption; the
viewer renders it as "—".

## Pagination cursor

`audit_log.timestamp` is **not** unique (unlike, say, `fighters.slug`), so pagination uses a
composite `(timestamp, id)` keyset cursor compared as a Postgres row
(`WHERE (timestamp, id) < (cursorTs, cursorId)`), not a single-column one — a single-column cursor
could silently skip or duplicate rows whenever two entries share a timestamp. The cursor is carried
in the URL as two plain query params, `cursorTs` and `cursorId`.

## CSV export

`GET /api/admin/audit/export` (same query params as the page, minus the cursor) runs the exact same
filtered query (`getAuditLogPage()`) with a **5,000-row cap** (`AUDIT_EXPORT_ROW_CAP` in
`app/lib/admin/auditCsv.ts`) instead of a separate, divergent query path — so the CSV always matches
what the page would show for the same filters, just not paginated. The page's "Export CSV" link
carries a static note that the cap exists, so a truncated export is never a silent surprise. This is
the first response in this repo that sets a download-style `Content-Disposition` header, and the
first real call site for `forbiddenResponse()` (it existed, unit-tested, but nothing had wired it
into an actual route before this story).

There is no CSV library dependency — `toAuditCsv()` is a small, from-scratch, RFC 4180-escaped
builder, since no CSV need existed anywhere else in this codebase (Story 5.8's data export is
JSON-only).

## Related

- `docs/runbook/admin-access.md` — the admin gating model this page reuses.
- `docs/admin-ingest.md`, `docs/admin-cache.md` — the other two `/admin/*` operational pages.
- `app/lib/db/queries/auditLog.ts`, `app/lib/admin/auditCsv.ts`, `app/lib/admin/auditFilters.ts` —
  the query layer, the CSV builder, and the filter-parsing helper shared between the page and the
  export route.
