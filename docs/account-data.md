# Account data export (Story 5.8)

`/account/data-export` lets a signed-in user download everything BrawlIQ stores about them
(NFR-PR1). This page is the contract for the feature and the hooks Story 5.9 (account deletion) needs.

## What is exported

One JSON file (`schemaVersion: 1`):

- `user` — the `public.users` row (id, email, display name, timestamps).
- `authIdentity` — a **whitelisted** slice of the Supabase Auth user: email, provider names,
  `created_at`, `last_sign_in_at`. Never tokens, hashes, phone or raw metadata.
- `follows` — every follow (type, target id, when) with the target's name/slug when it still exists;
  follows whose target was deleted are listed with `target: null`.
- `auditLog` — the user's own `audit_log` entries (their export requests).
- `notes` — what is **not** in the file: `saved_views` (a later release), the consent cookie (browser
  only) and third-party processors (Vercel Analytics / Sentry, only with consent).

Every field is whitelisted in `app/lib/account/dataExport.ts`; rows are never spread, so a new column
can't leak by accident.

## How it works

1. The user submits the form → the `requestDataExport` Server Action (`app/actions/dataExport.ts`). It
   takes **no identifier**: the user comes only from the verified session.
2. **Claim** (`app/lib/account/exportRequests.ts`): a server-side `db.transaction` (not under the user's
   role — users can only READ these rows) takes a per-user advisory lock and checks the user's requests
   in the last 24h. **`ready` rows and FRESH `pending` rows count**; `failed` rows and `pending` rows
   older than 10 minutes (a crashed attempt) do **not**, so a failure or crash can't lock the user out.
   If none counts, a `data_export_requests` row (`pending`) is inserted. Two concurrent clicks therefore
   can't both pass.
3. **Generate synchronously** (the data is tiny — a profile, the user's follows and audit entries; no
   queue, worker or Edge Function). The JSON is uploaded to the **private** Storage bucket
   `data-exports` at `<userId>/<requestId>.json`.
4. The request is marked `ready` (`storage_path`, `bytes`, `expires_at` = **claim time + 24h**, so the link
   expires at the same instant the next export is allowed) and a **signed URL** for the remaining
   lifetime is returned to the owner. Only then are the user's **older** exports removed (best-effort: a
   failed cleanup never fails the export). If marking ready or signing fails, the just-uploaded object
   is removed and the request is marked `failed`. The URL is **never stored**: on reload the page
   re-signs the same object for the **remaining** lifetime; the object path is always **derived** from
   the user id + request id (`signExportUrl(userId, requestId, ttl)`).
5. An `audit_log` row is written for every accepted request
   (`account.data_export.requested`, `actor_id` = user, `request_id` = the request row, payload
   `{ status, bytes }` — no PII, no URL). A failed audit write is logged (sanitised) but never fails
   the export. If the audit log has more than 500 entries for the user, the export says so in `notes`.

There is no email: no transactional provider exists yet (Growth story G6.2). The link is shown on the
page; "email the link" is a follow-up once a provider lands.

## Security rules

- The signed URL is a bearer credential: never log it, never store it, never put it in the audit
  payload. Failure logs and the stored failure reason redact URLs, ids and emails (`app/lib/account/sanitize.ts`).
- `SUPABASE_SECRET_KEY` (the new `sb_secret_…` key, **not** the legacy `service_role`) is read only in
  `app/lib/supabase/admin.ts` (`server-only`). It bypasses RLS and Storage policies, so object keys are
  derived from the verified user id (UUID-checked) and never from request input. It must exist locally
  (`.env.local`) and on Vercel.
- The bucket is private with **no** `storage.objects` policies.
- `data_export_requests` has RLS with a single owner **SELECT** policy: no insert/update/delete policy and nothing for `anon`.
  All writes happen in server code through the plain `db`, scoped by the verified user id. A user-writable row
  would let someone edit `storage_path` / `expires_at` and make the server sign a link to **another user's**
  export (IDOR) — so the page also DERIVES the object path (`<userId>/<requestId>.json`) instead of trusting the
  stored `storage_path`.

## Migration 0012

`supabase/migrations/0012_data_export_requests.sql` creates the `data_export_status` enum, the table,
its index, the `set_updated_at` trigger, the owner read-only RLS policy and the private bucket. It is
hand-authored (do **not** run `db:generate` — snapshots only exist through 0007). **Applying it to the
live Supabase project is a write to shared infrastructure and needs the project owner's approval.** If
the bucket insert is rejected for the migration role, create a **private** bucket named
`data-exports` in the Supabase dashboard instead.

## Account deletion (Story 5.9 — done, see `docs/account-deletion.md`)

- Deleting an account removes the user's export requests and calls `deleteUserExports(userId)`
  (`app/lib/account/exportStorage.ts`), because **Storage objects do not cascade** with the `users` row.
- The deletion takes the same `data_export:<userId>` advisory lock as the export claim, and
  `claimExportRequest` refuses a deleted account, so an in-flight export can't outlive a deletion.
- Expired export objects are not swept on a schedule yet (only replaced on the next request) — a
  pg_cron / bucket-lifecycle sweep is a follow-up.

## Manual checklist

1. Signed out, open `/account/data-export` → Google sign-in → you return to the page.
2. **Request my data** → a download link appears with a UTC expiry; the file contains your profile,
   follows (with names), identity slice and audit entry — and nothing about anyone else.
3. Reload → the same link is still there (re-signed) until it expires; no request button.
4. Request again within 24h (second tab) → refused with the next-allowed time; no new object appears
   in the bucket.
5. Force a failure (e.g. unset `SUPABASE_SECRET_KEY` locally) → calm error, and a retry works right
   away once fixed (a failed attempt didn't count).
6. A different user cannot open your file: the bucket is not publicly listable, and the link works only
   for the object it was signed for and only for 24h.
7. `audit_log` has one `account.data_export.requested` row per accepted request.
8. `/account` links to the page; `/account/data-export` is `noindex` and disallowed in `robots.txt`.

## Known limits / follow-ups

- An Auth-admin read failure degrades `authIdentity` to `null` with a note instead of failing the export.
- Failed attempts aren't rate limited (only successful/pending ones hold the 24h window).
- (Done in 5.9) The deletion takes the `data_export:<userId>` advisory lock and calls
  `deleteUserExports(userId)`; a deleted account can't start an export.
