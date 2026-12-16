import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUserId } from "@/app/lib/auth/user";

import { DeleteAccountForm } from "./DeleteAccountForm";

// The per-user part of /account/delete. Reads cookies, so the page renders it inside <Suspense>
// (cacheComponents). The proxy normally redirects signed-out visitors first; the redirect below is
// the safety net. Nothing here reads the database: the page only explains and offers the form.
export async function DeleteAccountContent() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/auth/signin?next=%2Faccount%2Fdelete");

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="delete-what" className="flex flex-col gap-3">
        <h2 id="delete-what" className="font-display text-h3 text-text">
          What happens when you delete your account
        </h2>
        <ul role="list" className="text-text-muted text-body flex list-disc flex-col gap-2 pl-5">
          <li>Everything you follow is removed immediately.</li>
          <li>
            Your profile is anonymized and your sign-in is disconnected right away — you&apos;ll be
            signed out.
          </li>
          <li>Any data exports you requested are deleted.</li>
          <li>
            The rest of your data is permanently purged 30 days after you delete. A minimal,
            anonymous record that an account was deleted is kept for audit purposes.
          </li>
          <li>
            This can&apos;t be undone. If you sign in again with the same Google account, you start
            with a brand-new, empty account.
          </li>
        </ul>
        <p className="text-text-muted text-body-sm">
          See our{" "}
          <Link
            href="/privacy#retention"
            className="text-brand-gold underline-offset-2 hover:underline"
          >
            Privacy Policy
          </Link>{" "}
          for how long data is kept. Want a copy of your data first?{" "}
          <Link
            href="/account/data-export"
            className="text-brand-gold underline-offset-2 hover:underline"
          >
            Export your data
          </Link>{" "}
          before deleting.
        </p>
      </section>

      <section aria-labelledby="delete-confirm" className="flex flex-col gap-3">
        <h2 id="delete-confirm" className="font-display text-h3 text-text">
          Delete your account
        </h2>
        <DeleteAccountForm />
      </section>
    </div>
  );
}
