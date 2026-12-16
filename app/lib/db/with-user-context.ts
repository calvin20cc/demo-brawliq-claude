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
//
// Inside `fn`, use ONLY the `tx` you are given: the module-level `db` runs as `postgres` and
// bypasses RLS, and `RESET ROLE` / nested withUserContext calls would defeat the role switch.
//
// Before switching roles it self-heals the `public.users` row (as `postgres`, since `authenticated`
// has no INSERT policy on users). The on_auth_user_created trigger deliberately swallows failures
// so it can never block sign-up; without this, one swallowed failure would leave an account whose
// every `follows` insert fails its FK.
//
// `options.ensureUser` (default true) can be set to false by READ-ONLY callers (e.g. rendering a
// follow star on every page view) to skip that upsert write; anything that writes keeps the default.
// Self-heals the `public.users` row (see above). Exported so server-only WRITE paths that run as
// `postgres` (not through RLS) — e.g. the data-export claim — can guarantee the FK target exists.
// A SOFT-DELETED auth user (account deletion, Story 5.9) is never healed: that would resurrect a
// deleted account as a live `users` row that the day-30 purge can't see.
export async function ensureUserRow(tx: UserContextTx, userId: string): Promise<void> {
  await tx.execute(sql`
    insert into public.users (id, email, display_name)
    select id, coalesce(email, ''),
           coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name')
    from auth.users
    where id = ${userId}::uuid
      and deleted_at is null
    on conflict (id) do nothing
  `);
}

export async function withUserContext<T>(
  userId: string,
  fn: (tx: UserContextTx) => Promise<T>,
  options: { ensureUser?: boolean } = {}
): Promise<T> {
  if (!isUuid(userId)) {
    throw new Error("withUserContext: userId must be a UUID");
  }

  const ensureUser = options.ensureUser ?? true;

  return db.transaction(async (tx) => {
    if (ensureUser) {
      await ensureUserRow(tx, userId);
    }
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`
    );
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  });
}
