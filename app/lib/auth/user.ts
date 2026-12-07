import "server-only";

import { isUuid } from "@/app/lib/utils/isUuid";

import { createClient } from "./server";

// The signed-in user's id, or null when signed out. Verified: comes from the JWT claims
// (`auth.getClaims()` validates the signature), never from `getSession()`, which trusts the
// cookie. Never throws — an unreadable session is "signed out" (the failure is logged, like the
// proxy's session refresh, so an outage isn't silently indistinguishable from a signed-out user).
// Pair with withUserContext() (app/lib/db/with-user-context.ts) for RLS-scoped queries.
export async function getCurrentUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      console.error("[auth] getClaims failed in getCurrentUserId:", error);
      return null;
    }
    const sub = data?.claims?.sub;
    return isUuid(sub) ? sub : null;
  } catch (err) {
    console.error("[auth] getCurrentUserId failed:", err);
    return null;
  }
}
