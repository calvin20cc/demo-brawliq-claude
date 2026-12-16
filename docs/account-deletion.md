# Account deletion (Story 5.9)

`/account/delete` lets a signed-in user delete their account. This page is the contract for the
feature, the 30-day purge job, and how to verify it.

## Lifecycle

| When         | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Day 0**    | Follows and export requests are deleted; export files are removed from Storage; the `users` row becomes a **tombstone** (`deleted_at` set, email → `deleted-<id>@brawliq.invalid`, name cleared); the Supabase Auth user is **scrubbed** (email anonymized, metadata cleared) and then **soft-deleted** (disabled, Google identity unlinked, refresh tokens dead); this browser is signed out and redirected to `/?account_deleted=1` with a toast. |
| **Day 1–29** | The tombstone sits inert (see "Deleted accounts are inert"). Nothing identifying remains in our own tables except the user id on `audit_log` rows and the soft-deleted auth user.                                                                                                                                                                                                                                                                   |
| **Day 30**   | `purge_deleted_accounts()` (pg_cron, daily 03:17 UTC) nulls `actor_id`/`target_id` on the user's `audit_log` rows (the rows are **kept**), **hard-deletes the auth user** (which cascades the tombstone away) and writes a system `account.deletion.purged` audit row with no user id.                                                                                                                                                              |

Why a soft delete at day 0? `users.id` cascades from `auth.users`. Hard-deleting the auth user at
day 0 would delete the `users` row the product wants kept as a `deleted_at` tombstone for the 30-day
window. So day 0 soft-deletes, and the hard delete happens in the purge.

## Day-0 steps (idempotent, in this order)

`app/lib/account/deleteAccount.ts`, invoked by the `deleteMyAccount` Server Action
(`app/actions/deleteAccount.ts`; it takes **no identifier** — the user comes only from the session):

1. **Database** (one server-side transaction): take the `data_export:<userId>` advisory lock (the same
   lock the data-export claim uses, via the shared `exportLockKey` helper), then delete the user's
   `follows` and `data_export_requests`, tombstone the `users` row and write the
   `account.deletion.requested` **audit row in the same transaction** (exactly once, atomic with the
   tombstone — a retry or a double submit writes nothing more). If there is **no** `users` row, a tombstone
   is inserted from the auth user so the day-30 purge can still find and hard-delete it; `ensureUserRow`
   is never used here, and it never heals a soft-deleted auth user.
2. **Storage:** `deleteUserExports(userId)`. A failure fails the whole action (the files hold personal
   data) and the user retries.
3. **Auth:** scrub the Auth user through the admin API (**email → `deleted-<id>@brawliq.invalid`,
   `user_metadata` cleared**) so personal data leaves `auth.users` on day 0 whatever the soft delete does
   and the email is freed for a fresh sign-up, then `auth.admin.deleteUser(id, true)` (soft delete).
   Only a 404 / `user_not_found` counts as "already gone"; any other error (including a failed scrub)
   fails the action so the user retries.
4. **Session:** `auth.signOut({ scope: "local" })` (best-effort) + clear the `sb-*` cookies directly +
   `revalidatePath("/", "layout")` + `redirect("/?account_deleted=1")`.

If any of 1–3 fails the action returns `failed` and does **not** redirect or sign out; pressing the
button again completes whatever is left (the steps detect what is already done).

## Deleted accounts are inert (migration 0013)

`getClaims()` validates only the JWT signature, so an access token issued before deletion keeps
passing for up to ~1h on other devices. Rather than adding a DB read to every request, the RLS
policies make the account read and write nothing:

- `users_select_own` / `users_update_own` require `deleted_at IS NULL` (the update policy's `WITH CHECK`
  also stops a user from setting `deleted_at` themselves).
- `follows_*_own` and `data_export_requests_select_own` require the caller's own `users` row to exist
  and be visible (a tombstone is hidden by the policy above).
- `claimExportRequest` refuses a deleted account, so an in-flight export can't start or finish for a
  deleted user, and the deletion holds the same advisory lock.

Other devices therefore show empty states for at most ~1h; their refresh tokens are dead, so they are
signed out when the access token expires.

## Re-sign-up

Signing in again with the same Google account creates a **fresh** `auth.users` row and, through the
existing `on_auth_user_created` trigger, a fresh `public.users` row — the old identity was unlinked
by the soft delete, and the tombstone is never re-linked.

## The 30-day purge job

`supabase/migrations/0013_account_deletion.sql` defines `public.purge_deleted_accounts(batch int default 100)`:
`SECURITY DEFINER`, `search_path = ''`, **revoked from PUBLIC/anon/authenticated** (otherwise it could
be called over the Data API and delete arbitrary accounts), bounded per run, locks rows with
`FOR UPDATE SKIP LOCKED`, never raises for one bad row (it warns and retries the next day), idempotent.

Scheduling uses **pg_cron**:

1. Enable the extension once in the Supabase dashboard (Database → Extensions → `pg_cron`). The
   migration tries `CREATE EXTENSION IF NOT EXISTS pg_cron` and only **warns** if the migration role
   can't.
2. The migration then schedules `purge-deleted-accounts` (`17 3 * * *`, UTC), replacing any existing job
   of that name. If pg_cron wasn't enabled when the migration ran, enable it and run:

   ```sql
   select cron.schedule('purge-deleted-accounts', '17 3 * * *', 'select public.purge_deleted_accounts()');
   ```

3. Inspect the job and its runs: `select * from cron.job;` and `select * from cron.job_run_details order by start_time desc limit 20;`.
4. Run it by hand: `select public.purge_deleted_accounts();` (returns the number of accounts purged).

## What is kept

`audit_log` rows are **kept but anonymized** at the purge (`actor_id`/`target_id` set to NULL) — the
compliance trail survives without identifying anyone. Third-party processors (Vercel Analytics, Sentry)
are outside this flow.

## Manual / live checklist (needs Calvin's approval; use a disposable test account)

1. Apply migration 0013 and enable pg_cron. Verify `select * from cron.job where jobname = 'purge-deleted-accounts'`.
2. Sign in with a test Google account, follow a few things, request a data export.
3. `/account/delete` → **Delete my account** → the dialog opens with **Cancel** focused; Esc / Cancel keep
   everything; confirm deletes.
4. You land on `/` with the "Your account has been deleted." toast, signed out.
5. In the database: `users.deleted_at` is set, the email is `deleted-<id>@brawliq.invalid`, `follows` and
   `data_export_requests` for that id are gone, the `data-exports/<id>/` folder is empty, and the auth
   user is soft-deleted. **Verify the Auth scrub:** `auth.users.email` is `deleted-<id>@brawliq.invalid`, `raw_user_meta_data` is
   empty, and record what the soft delete did to the Google identity (the docs are thin); whatever survives
   is removed by the day-30 purge.
6. Sign in again with the same Google account → a **new** user row with a new id.
7. Back-date the tombstone (`update public.users set deleted_at = now() - interval '31 days' where id = …`)
   and run `select public.purge_deleted_accounts();` → the auth user and tombstone are gone, the user's
   audit rows have NULL ids, and an `account.deletion.purged` row exists.
8. A request made with the old (still valid) access token sees no data.
