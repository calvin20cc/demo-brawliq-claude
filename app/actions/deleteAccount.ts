"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { deleteAccount } from "@/app/lib/account/deleteAccount";
import { describeFailure } from "@/app/lib/account/sanitize";
import { clearSupabaseCookies } from "@/app/lib/auth/cookies";
import { createClient } from "@/app/lib/auth/server";
import { getCurrentUserId } from "@/app/lib/auth/user";

// Delete the signed-in user's account (Story 5.9). Server Actions are public POST endpoints: the
// user comes ONLY from the verified session (the action takes no identifier), and nothing throws to
// the client — a failure returns a discriminated result. On success it never returns: it ends this
// browser's session and redirects to `/?account_deleted=1` (the toast host strips the param).
//
// Day-0 steps (see app/lib/account/deleteAccount.ts, which also writes the audit row) are idempotent, so after a partial failure the
// user can simply press the button again. A failure NEVER looks like success: the user stays on the
// page with a retry message.

export type DeleteAccountActionResult = { ok: false; error: "unauthenticated" | "failed" };
export type DeleteAccountActionState = DeleteAccountActionResult | null;

// `useActionState` passes (previousState, formData); both are deliberately ignored.
export async function deleteMyAccount(
  _previousState?: DeleteAccountActionState,
  _formData?: FormData
): Promise<DeleteAccountActionResult> {
  void _previousState;
  void _formData;

  const userId = await getCurrentUserId();
  if (!userId) return { ok: false, error: "unauthenticated" };

  let deleted = false;
  try {
    // The audit row is written INSIDE the deletion's DB transaction (exactly once, atomic with the
    // tombstone) — nothing to record here.
    await deleteAccount(userId);
    deleted = true;
  } catch (err) {
    console.error("[account-deletion] failed:", describeFailure(err));
  }
  if (!deleted) return { ok: false, error: "failed" };

  // End THIS browser's session now. Supabase's own signOut may already be refused (the auth user
  // was just soft-deleted), so the cookies are also cleared directly.
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // expected when the auth user is already gone — the cookies are cleared below regardless
  }
  await clearSupabaseCookies();
  revalidatePath("/", "layout");

  // redirect() throws to abort rendering — it must stay outside any try/catch.
  redirect("/?account_deleted=1");
}
