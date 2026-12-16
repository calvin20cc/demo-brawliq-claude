"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearSupabaseCookies } from "@/app/lib/auth/cookies";
import { createClient } from "@/app/lib/auth/server";

// Signs this browser out (scope "local" — other devices stay signed in) and returns to `/`.
// Fail-safe: if Supabase's signOut errors or throws, the session cookies are cleared directly
// so the user really is signed out here, and the layout is revalidated so the TopNav re-reads
// auth state rather than showing a stale signed-in UI.
export async function signOut(): Promise<void> {
  let failed = false;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      failed = true;
      console.error("[auth] signOut failed:", error.message);
    }
  } catch (err) {
    failed = true;
    console.error("[auth] signOut threw:", err);
  }
  if (failed) await clearSupabaseCookies();
  revalidatePath("/", "layout");
  redirect("/");
}
