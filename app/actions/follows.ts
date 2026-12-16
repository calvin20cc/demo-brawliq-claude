"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { getCurrentUserId } from "@/app/lib/auth/user";
import { follows } from "@/app/lib/db/schema";
import { countFollows, hasFollow, targetExists } from "@/app/lib/db/queries/follows";
import { withUserContext } from "@/app/lib/db/with-user-context";
import {
  FOLLOWS_USER_FK,
  FOLLOW_TARGET_TYPES,
  MAX_FOLLOWS_PER_USER,
} from "@/app/lib/follows/constants";

// Follow / unfollow Server Actions (Story 5.4). Server Actions are public POST endpoints: every
// argument is hostile, the user comes ONLY from the verified session, and nothing throws to the
// client — callers get a discriminated result. A successful write revalidates `/home` (it lists
// your follows; without this the client Router Cache would show a stale home after a toggle).
// Fighter/fight/event pages are not revalidated: follow state is never in cached data.
// `/follows` is deliberately NOT revalidated either (5.6 review): it is dynamic and next.config sets
// no `staleTimes`, so it is fetched fresh on every visit — and revalidating it from a toggle made
// the unfollowed row (and FollowButton's inline Undo) vanish immediately.

export type FollowActionResult =
  | { ok: true; firstFollow?: true }
  | { ok: false; error: "unauthenticated" | "invalid" | "not-found" | "limit" | "failed" };

const inputSchema = z.object({
  targetType: z.enum(FOLLOW_TARGET_TYPES),
  targetId: z.uuid(),
});

// The follows → users foreign key was violated (account row gone: deleted/banned user with a
// still-valid JWT). Matches on the constraint name so an unrelated FK failure is not reported as
// "session expired". The runtime driver may wrap the Postgres error (DrizzleQueryError.cause).
function isUserForeignKeyViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 3 && current; depth++) {
    const e = current as { code?: string; constraint_name?: string; constraint?: string };
    if (e.code === "23503" && (e.constraint_name ?? e.constraint) === FOLLOWS_USER_FK) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

// The write has already committed: a failing cache bust must not turn a success into an error.
function revalidateHome() {
  try {
    revalidatePath("/home");
  } catch (err) {
    console.error("[follows] revalidatePath('/home') failed:", err);
  }
}

async function run(input: unknown, action: "follow" | "unfollow"): Promise<FollowActionResult> {
  try {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "invalid" };
    const { targetType, targetId } = parsed.data;

    const userId = await getCurrentUserId();
    if (!userId) return { ok: false, error: "unauthenticated" };

    const result = await withUserContext(userId, async (tx): Promise<FollowActionResult> => {
      if (action === "unfollow") {
        await tx
          .delete(follows)
          .where(
            and(
              eq(follows.userId, userId),
              eq(follows.targetType, targetType),
              eq(follows.targetId, targetId)
            )
          );
        return { ok: true };
      }

      // Serialize this user's follow writes so concurrent requests can't both pass the cap check.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);

      // Idempotent: an existing follow is a success even at the cap, or if the target has since
      // been deleted — checked before the existence/cap guards, which only apply to a NEW follow.
      if (await hasFollow(tx, userId, targetType, targetId)) return { ok: true };

      if (!(await targetExists(tx, targetType, targetId))) {
        return { ok: false, error: "not-found" };
      }
      const existing = await countFollows(tx, userId);
      if (existing >= MAX_FOLLOWS_PER_USER) {
        return { ok: false, error: "limit" };
      }
      // The unique (user_id, target_type, target_id) index still backstops a duplicate.
      const inserted = await tx
        .insert(follows)
        .values({ userId, targetType, targetId })
        .onConflictDoNothing()
        .returning({ id: follows.id });
      // `firstFollow` feeds the funnel's `first_follow` event (Story 5.10): only a REAL insert by a
      // user who currently has NO follows — never a repeat or a no-op. Known, accepted overcount: a
      // user who unfollows everything and follows again has zero follows once more, so it can fire
      // again (an "ever followed" history would need a stored column; see the 5.10 review).
      return inserted.length === 1 && existing === 0
        ? { ok: true, firstFollow: true }
        : { ok: true };
    });
    if (result.ok) revalidateHome();
    return result;
  } catch (err) {
    if (isUserForeignKeyViolation(err)) return { ok: false, error: "unauthenticated" };
    console.error(`[follows] ${action} failed:`, err);
    return { ok: false, error: "failed" };
  }
}

export async function followTarget(input: {
  targetType: string;
  targetId: string;
}): Promise<FollowActionResult> {
  return run(input, "follow");
}

export async function unfollowTarget(input: {
  targetType: string;
  targetId: string;
}): Promise<FollowActionResult> {
  return run(input, "unfollow");
}
