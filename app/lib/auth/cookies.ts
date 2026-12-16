import "server-only";

import { cookies } from "next/headers";

// Supabase's session cookies are named `sb-<project-ref>-auth-token[.N]` (+ code-verifier).
const SUPABASE_COOKIE_PREFIX = "sb-";

// Clears this browser's Supabase session cookies directly. Shared by the sign-out action (as its
// fail-safe) and the account-deletion action (which must end this session immediately even if
// Supabase's own signOut can't run any more because the auth user was just soft-deleted).
// Never throws: a failure is logged and the caller carries on.
export async function clearSupabaseCookies(): Promise<void> {
  try {
    const cookieStore = await cookies();
    cookieStore.getAll().forEach(({ name }) => {
      if (name.startsWith(SUPABASE_COOKIE_PREFIX)) cookieStore.delete(name);
    });
  } catch (err) {
    console.error("[auth] could not clear session cookies:", err);
  }
}
