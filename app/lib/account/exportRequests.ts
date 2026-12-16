import "server-only";

import { and, desc, eq, gt, or, sql } from "drizzle-orm";

import { exportLockKey } from "@/app/lib/account/lockKeys";
import { describeFailure } from "@/app/lib/account/sanitize";
import { db } from "@/app/lib/db/client";
import { auditLog, dataExportRequests, users } from "@/app/lib/db/schema";
import { ensureUserRow, withUserContext } from "@/app/lib/db/with-user-context";
import { isUuid } from "@/app/lib/utils/isUuid";

// The `data_export_requests` "job" table + the audit entry (Story 5.8). The request row is both the
// record of the job and the source of the 1-per-24h rate limit.
//
// RLS: users get a SELECT policy ONLY on these rows (read via withUserContext). All WRITES (claim,
// mark ready/failed) run as the server through the plain `db`, scoped by the verified user id — a
// user must never be able to edit their own row (e.g. point `storage_path` at someone else's
// export, or stretch `expires_at`), which an owner UPDATE policy would have allowed. The audit_log
// insert also uses the plain `db`.
function assertUserId(userId: string): void {
  if (!isUuid(userId)) throw new Error("data export: userId must be a UUID");
}

export const EXPORT_RATE_LIMIT_HOURS = 24;
const WINDOW_MS = EXPORT_RATE_LIMIT_HOURS * 60 * 60 * 1000;

// A request that dies after the claim (timeout, crash, deploy) is left `pending` forever. Past this
// age a `pending` row is STALE: it no longer counts toward the 24h allowance, so the user isn't
// locked out of an export that never happened.
export const PENDING_STALE_MINUTES = 10;
const PENDING_STALE_MS = PENDING_STALE_MINUTES * 60 * 1000;

export const AUDIT_ACTION_EXPORT_REQUESTED = "account.data_export.requested";

export type ClaimResult =
  | { claimed: true; requestId: string; createdAt: Date }
  | { claimed: false; nextAllowedAt: Date }
  // The account was deleted (Story 5.9): no export may start, and an in-flight deletion wins.
  | { claimed: false; deleted: true };

// Atomically claim the user's export allowance. A per-user advisory lock serialises concurrent
// requests, so two clicks (or two tabs) can't both pass the check. Counted toward the 24h limit:
// `ready` rows and FRESH `pending` rows. Failed rows and stale `pending` rows don't count — a
// transient failure or a crashed request must not lock the user out for a day.
export async function claimExportRequest(userId: string): Promise<ClaimResult> {
  assertUserId(userId);
  return db.transaction(async (tx) => {
    // The request row has an FK to public.users; self-heal it like withUserContext does.
    await ensureUserRow(tx, userId);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${exportLockKey(userId)}, 0))`
    );

    // A deleted account (tombstone) must never start an export.
    const [account] = await tx
      .select({ deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (account?.deletedAt) return { claimed: false as const, deleted: true as const };

    const [recent] = await tx
      .select({ createdAt: dataExportRequests.createdAt })
      .from(dataExportRequests)
      .where(
        and(
          eq(dataExportRequests.userId, userId),
          gt(
            dataExportRequests.createdAt,
            sql`now() - make_interval(hours => ${EXPORT_RATE_LIMIT_HOURS})`
          ),
          or(
            eq(dataExportRequests.status, "ready"),
            and(
              eq(dataExportRequests.status, "pending"),
              gt(
                dataExportRequests.createdAt,
                sql`now() - make_interval(mins => ${PENDING_STALE_MINUTES})`
              )
            )
          )
        )
      )
      .orderBy(desc(dataExportRequests.createdAt))
      .limit(1);

    if (recent) {
      return {
        claimed: false as const,
        nextAllowedAt: new Date(new Date(recent.createdAt).getTime() + WINDOW_MS),
      };
    }

    const [row] = await tx
      .insert(dataExportRequests)
      .values({ userId, status: "pending" })
      .returning({ id: dataExportRequests.id, createdAt: dataExportRequests.createdAt });
    return { claimed: true as const, requestId: row.id, createdAt: new Date(row.createdAt) };
  });
}

// A write that matches no row (the request vanished, e.g. via the users cascade) must not look like
// success.
export async function markExportReady(
  userId: string,
  requestId: string,
  result: { storagePath: string; bytes: number; expiresAt: Date }
): Promise<void> {
  assertUserId(userId);
  const rows = await db
    .update(dataExportRequests)
    .set({
      status: "ready",
      storagePath: result.storagePath,
      bytes: result.bytes,
      expiresAt: result.expiresAt,
      error: null,
    })
    .where(and(eq(dataExportRequests.id, requestId), eq(dataExportRequests.userId, userId)))
    .returning({ id: dataExportRequests.id });
  if (rows.length === 0) throw new Error("export request not found when marking it ready");
}

// `reason` is a short, sanitised operator note (see sanitize.ts) — never a URL, id or email.
export async function markExportFailed(
  userId: string,
  requestId: string,
  reason: string
): Promise<void> {
  assertUserId(userId);
  const rows = await db
    .update(dataExportRequests)
    .set({ status: "failed", error: reason.slice(0, 200) })
    .where(and(eq(dataExportRequests.id, requestId), eq(dataExportRequests.userId, userId)))
    .returning({ id: dataExportRequests.id });
  if (rows.length === 0) throw new Error("export request not found when marking it failed");
}

export interface LatestExportRequest {
  id: string;
  status: "pending" | "ready" | "failed";
  storagePath: string | null;
  expiresAt: Date | null;
  createdAt: Date;
}

// The user's most recent request (any status), for the page.
export async function getLatestExportRequest(userId: string): Promise<LatestExportRequest | null> {
  const rows = await withUserContext(
    userId,
    (tx) =>
      tx
        .select({
          id: dataExportRequests.id,
          status: dataExportRequests.status,
          storagePath: dataExportRequests.storagePath,
          expiresAt: dataExportRequests.expiresAt,
          createdAt: dataExportRequests.createdAt,
        })
        .from(dataExportRequests)
        .where(eq(dataExportRequests.userId, userId))
        .orderBy(desc(dataExportRequests.createdAt))
        .limit(1),
    { ensureUser: false }
  );
  return rows[0] ?? null;
}

// An export is being prepared right now (a `pending` row young enough not to be stale).
export function isPreparing(latest: LatestExportRequest | null, now: Date = new Date()): boolean {
  if (!latest || latest.status !== "pending") return false;
  return now.getTime() - new Date(latest.createdAt).getTime() < PENDING_STALE_MS;
}

// When the user may request again, from their last request (null = allowed now). Mirrors the claim:
// failed and stale-pending rows don't count; `ready` and fresh-`pending` rows hold the window.
export function nextAllowedAt(
  latest: LatestExportRequest | null,
  now: Date = new Date()
): Date | null {
  if (!latest || latest.status === "failed") return null;
  if (latest.status === "pending" && !isPreparing(latest, now)) return null;
  const next = new Date(new Date(latest.createdAt).getTime() + WINDOW_MS);
  return next.getTime() > now.getTime() ? next : null;
}

// One audit row per ACCEPTED request. A failure here is logged (sanitised) and swallowed — the
// request row already records the export, and an audit hiccup must never fail or leak the export.
export async function recordExportAudit(
  userId: string,
  requestId: string,
  payload: { status: "ready" | "failed"; bytes?: number }
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorId: userId,
      actorRole: "user",
      action: AUDIT_ACTION_EXPORT_REQUESTED,
      targetTable: "users",
      targetId: userId,
      requestId,
      payloadJsonb: payload,
    });
  } catch (err) {
    console.error("[data-export] could not write the audit_log entry:", describeFailure(err));
  }
}
