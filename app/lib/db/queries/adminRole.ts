import "server-only";

import { sql } from "drizzle-orm";

import { describeFailure } from "@/app/lib/account/sanitize";
import { db } from "@/app/lib/db/client";
import { isUuid } from "@/app/lib/utils/isUuid";

// The AUTHORITATIVE admin check (Story 6.1, AC5). A JWT can still say `admin` for up to its
// lifetime after the role was revoked, so anything that mutates or exposes operational data
// re-reads the current role from auth.users. Read-only, parameterised, plain `db` (role postgres).
// Fails closed: any error, a missing/soft-deleted/BANNED user, or a non-admin role => false (a ban
// stops token refresh but an already-issued access token still verifies for up to ~1h).
export async function isCurrentlyAdmin(userId: string): Promise<boolean> {
  if (!isUuid(userId)) return false;
  try {
    const rows = await db.execute<{ is_admin: boolean }>(sql`
      select (raw_app_meta_data ->> 'role') = 'admin' as is_admin
      from auth.users
      where id = ${userId}::uuid
        and deleted_at is null
        and (banned_until is null or banned_until < now())
    `);
    // drizzle's postgres-js driver returns the rows as an array-like.
    const first = (rows as unknown as Array<{ is_admin: boolean | null }>)[0];
    return first?.is_admin === true;
  } catch (err) {
    console.error("[auth] admin role check failed:", describeFailure(err));
    return false;
  }
}
