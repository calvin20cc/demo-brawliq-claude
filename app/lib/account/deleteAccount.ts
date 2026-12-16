import "server-only";

import { eq, sql } from "drizzle-orm";

import { deleteUserExports } from "@/app/lib/account/exportStorage";
import { exportLockKey } from "@/app/lib/account/lockKeys";
import { auditLog, dataExportRequests, follows, users } from "@/app/lib/db/schema";
import { db } from "@/app/lib/db/client";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isUuid } from "@/app/lib/utils/isUuid";

// Account deletion (Story 5.9) — everything that happens on DAY 0. The day-30 purge lives in SQL
// (migration 0013, `purge_deleted_accounts()`, run by pg_cron).
//
// Order matters and every step is safe to repeat, so a retry after a partial failure completes the
// job:
//   1. DATABASE (one transaction, as the server — users cannot write these rows): take the same
//      per-user advisory lock as the data-export claim, then delete the user's follows and export
//      requests, turn the `users` row into a TOMBSTONE (deleted_at set, email anonymized, name
//      cleared) and write the `account.deletion.requested` audit row IN THE SAME TRANSACTION (so it
//      is exactly-once and atomic with the tombstone). Doing this first means nothing new can be
//      written for the account. If there is no `users` row (the trigger once failed and nothing
//      self-healed it) a tombstone is INSERTED, so the day-30 purge still finds the account and
//      hard-deletes the auth user; ensureUserRow is deliberately never used here.
//   2. STORAGE: remove the user's export objects (they hold personal data, so a failure here fails
//      the whole action and the user retries).
//   3. AUTH: scrub the Supabase Auth user's email and metadata (so personal data leaves
//      `auth.users` NOW, whatever soft delete does, and the email is freed for a fresh sign-up),
//      then soft-delete it (row kept so the FK cascade doesn't remove the tombstone; Google identity
//      unlinked; refresh tokens dead). "Already deleted / not found" counts as success.
//
// Failure text never contains ids, emails or URLs — callers log `describeFailure(err)`.

export interface DeleteAccountSteps {
  /** `done` = tombstoned now, `created` = no users row existed, a tombstone was inserted,
   *  `already-done` = it already was tombstoned. */
  database: "done" | "created" | "already-done";
  storage: "done";
  auth: "done" | "already-deleted";
}

export interface DeleteAccountResult {
  steps: DeleteAccountSteps;
}

export const AUDIT_ACTION_DELETION_REQUESTED = "account.deletion.requested";

const anonymizedEmail = (userId: string) => `deleted-${userId}@brawliq.invalid`;

async function tombstoneUser(userId: string): Promise<DeleteAccountSteps["database"]> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${exportLockKey(userId)}, 0))`
    );

    const [row] = await tx
      .select({ id: users.id, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (row?.deletedAt) return "already-done" as const;

    await tx.delete(follows).where(eq(follows.userId, userId));
    await tx.delete(dataExportRequests).where(eq(dataExportRequests.userId, userId));

    let outcome: "done" | "created";
    if (row) {
      await tx
        .update(users)
        .set({
          deletedAt: sql`now()`,
          email: sql`'deleted-' || ${users.id}::text || '@brawliq.invalid'`,
          displayName: null,
        })
        .where(eq(users.id, userId));
      outcome = "done";
    } else {
      // No users row: insert the tombstone from the auth user (nothing is inserted if the auth
      // user is gone too — no FK violation, no throw).
      await tx.execute(sql`
        insert into public.users (id, email, display_name, deleted_at)
        select id, 'deleted-' || id::text || '@brawliq.invalid', null, now()
        from auth.users
        where id = ${userId}::uuid
        on conflict (id) do nothing
      `);
      outcome = "created";
    }

    // Exactly once (only when the tombstone is written now) and atomic with it. `actor_id` /
    // `target_id` are nulled by the day-30 purge, so the row survives without identifying anyone.
    await tx.insert(auditLog).values({
      actorId: userId,
      actorRole: "user",
      action: AUDIT_ACTION_DELETION_REQUESTED,
      targetTable: "users",
      targetId: userId,
      payloadJsonb: { stage: "tombstoned", outcome },
    });
    return outcome;
  });
}

// Only an explicit "this user doesn't exist" counts as already-gone — a free-text match on
// "not found" would also swallow unrelated errors (a bucket, a route) and skip the deletion.
function isAlreadyGone(error: { status?: number; code?: string }): boolean {
  return error.status === 404 || error.code === "user_not_found";
}

async function scrubAndSoftDeleteAuthUser(userId: string): Promise<DeleteAccountSteps["auth"]> {
  const admin = createAdminClient().auth.admin;

  // Scrub first: personal data leaves auth.users now, whatever soft delete does to it.
  const scrub = await admin.updateUserById(userId, {
    email: anonymizedEmail(userId),
    email_confirm: true,
    user_metadata: {},
  });
  if (scrub.error && !isAlreadyGone(scrub.error)) {
    throw new Error("auth scrub failed", { cause: scrub.error });
  }

  const { error } = await admin.deleteUser(userId, true);
  if (!error) return "done";
  if (isAlreadyGone(error)) return "already-deleted";
  throw new Error("auth soft-delete failed", { cause: error });
}

export async function deleteAccount(userId: string): Promise<DeleteAccountResult> {
  if (!isUuid(userId)) throw new Error("deleteAccount: userId must be a UUID");

  const database = await tombstoneUser(userId);
  await deleteUserExports(userId);
  const auth = await scrubAndSoftDeleteAuthUser(userId);

  return { steps: { database, storage: "done", auth } };
}
