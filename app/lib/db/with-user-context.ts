import "server-only";

import { sql } from "drizzle-orm";

import { isUuid } from "@/app/lib/utils/isUuid";

import { db } from "./client";

export type UserContextTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Runs `fn` as the given user so Postgres row-level security applies (NFR-S5).
//
// The plain `db` client connects as the `postgres` role, which BYPASSES RLS — a bare
// `db.select().from(follows)` returns every user's rows. This helper opens a transaction,
// switches to the `authenticated` role and sets the JWT claims that `auth.uid()` reads, so the
// policies on `users` / `follows` scope every statement to `userId`.
//
// Both settings are transaction-local (`set_config(..., true)` / `set local role`), so nothing
// leaks to the next request that reuses the pooled connection (the runtime DATABASE_URL is
// Supabase's transaction pooler).
//
// `userId` must come from a VERIFIED session — use getCurrentUserId() (claims.sub via
// auth.getClaims()), never a request parameter. RLS is the backstop; callers should still
// scope their queries by the same id.
export async function withUserContext<T>(
  userId: string,
  fn: (tx: UserContextTx) => Promise<T>
): Promise<T> {
  if (!isUuid(userId)) {
    throw new Error("withUserContext: userId must be a UUID");
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`
    );
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  });
}
