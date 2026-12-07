import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { MAX_FOLLOWS_PER_USER } from "@/app/lib/follows/constants";

import { events, fighters, fights, follows } from "../schema";
import type { FollowTargetType } from "../types";
import { withUserContext, type UserContextTx } from "../with-user-context";

// Per-user follow reads/writes. NOT `"use cache"`: the result is specific to the caller, so it must
// never enter a cached function (it would leak one user's state to everyone or fragment the cache).
// Every helper runs inside withUserContext, so RLS applies; callers still scope by userId.

export { MAX_FOLLOWS_PER_USER };

const targetTables = { fighter: fighters, fight: fights, event: events } as const;

export async function hasFollow(
  tx: UserContextTx,
  userId: string,
  targetType: FollowTargetType,
  targetId: string
): Promise<boolean> {
  const rows = await tx
    .select({ id: follows.id })
    .from(follows)
    .where(
      and(
        eq(follows.userId, userId),
        eq(follows.targetType, targetType),
        eq(follows.targetId, targetId)
      )
    )
    .limit(1);
  return rows.length > 0;
}

// Read-only: skips withUserContext's users-row upsert so rendering a star never writes.
export async function getFollowState(
  userId: string,
  targetType: FollowTargetType,
  targetId: string
): Promise<boolean> {
  return withUserContext(userId, (tx) => hasFollow(tx, userId, targetType, targetId), {
    ensureUser: false,
  });
}

// `follows.target_id` has no FK (polymorphic), so this is the only integrity guard on writes.
export async function targetExists(
  tx: UserContextTx,
  targetType: FollowTargetType,
  targetId: string
): Promise<boolean> {
  const table = targetTables[targetType];
  const rows = await tx.select({ id: table.id }).from(table).where(eq(table.id, targetId)).limit(1);
  return rows.length > 0;
}

export async function countFollows(tx: UserContextTx, userId: string): Promise<number> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(follows)
    .where(eq(follows.userId, userId));
  return rows[0]?.count ?? 0;
}
