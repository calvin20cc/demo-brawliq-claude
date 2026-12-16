import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/actions/auth";
import { Button, buttonClasses } from "@/app/components/atomic/Button";
import { createClient } from "@/app/lib/auth/server";

// The per-user part of /account (Story 5.6 — deliberately minimal: who you are, a link to the data
// export (5.8) and sign out; account deletion arrives with 5.9). Reads cookies, so the page renders it in <Suspense>.
// The claims source is the same one AuthControls uses.
export async function AccountContent() {
  // "Signed in" and "has an email to display" are separate: an OAuth session can carry no email
  // (or an empty one) and must not be bounced to sign-in or shown a placeholder as its address.
  let signedIn = false;
  let email: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (claims) {
      signedIn = true;
      if (typeof claims.email === "string" && claims.email.trim() !== "") email = claims.email;
    }
  } catch (err) {
    // An unreadable session is treated as signed out (same as AuthControls), but logged.
    console.error("[account] could not read session:", err);
  }
  if (!signedIn) redirect("/auth/signin?next=%2Faccount");

  return (
    <section
      aria-labelledby="account-signed-in"
      className="bg-surface flex flex-col gap-4 rounded p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="account-signed-in" className="font-display text-h3 text-text">
          Signed in
        </h2>
        {email ? <p className="text-text-muted text-body break-all">{email}</p> : null}
      </div>
      <Link href="/account/data-export" className={`${buttonClasses("secondary")} w-fit`}>
        Export your data
      </Link>
      <Link href="/account/delete" className={`${buttonClasses("destructive")} w-fit`}>
        Delete account
      </Link>
      <form action={signOut}>
        <Button type="submit" variant="secondary">
          Sign out
        </Button>
      </form>
    </section>
  );
}
