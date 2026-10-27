import "server-only";

import { isUuid } from "@/app/lib/utils/isUuid";

import { createClient } from "./server";

// The signed-in user's id, or null when signed out. Verified: comes from the JWT claims
// (`auth.getClaims()` validates the signature), never from `getSession()`, which trusts the
// cookie. Never throws — an unreadable session is "signed out".
// Pair with withUserContext() (app/lib/db/with-user-context.ts) for RLS-scoped queries.
export async function getCurrentUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    return isUuid(sub) ? sub : null;
  } catch {
    return null;
  }
}
