"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/app/lib/auth/server";

// Signs the user out (clears the session cookies via the server client) and returns to `/`.
// Fail-safe: even if Supabase's signOut errors, the user is sent home and the layout is
// revalidated so the TopNav re-reads auth state rather than showing a stale signed-in UI.
export async function signOut(): Promise<void> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) console.error("[auth] signOut failed:", error.message);
  } catch (err) {
    console.error("[auth] signOut threw:", err);
  }
  revalidatePath("/", "layout");
  redirect("/");
}
