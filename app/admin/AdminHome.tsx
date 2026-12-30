import Link from "next/link";

import { requireAdmin } from "@/app/lib/auth/admin";
import { createClient } from "@/app/lib/auth/server";

// The admin landing (Story 6.1). Deliberately a placeholder: the ingest dashboard is Story 6.2.
// Re-checks admin status itself — layouts don't re-run on client navigation.
export async function AdminHome() {
  await requireAdmin();

  let email: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const claim = data?.claims?.email;
    if (typeof claim === "string" && claim.trim() !== "") email = claim;
  } catch {
    // The email is cosmetic; the admin check above already passed.
  }

  return (
    <section aria-labelledby="admin-heading" className="bg-surface flex flex-col gap-4 rounded p-6">
      <div className="flex flex-col gap-1">
        <h1 id="admin-heading" className="font-display text-h1 text-text">
          Admin
        </h1>
        {email ? <p className="text-text-muted text-body break-all">Signed in as {email}</p> : null}
      </div>
      <ul className="text-text-muted text-body list-disc pl-5">
        <li>
          <Link href="/admin/ingest" className="text-brand-gold underline underline-offset-2">
            Ingest status
          </Link>{" "}
          (a failing/stale source shows a Re-run button there)
        </li>
        <li>
          <Link href="/admin/cache" className="text-brand-gold underline underline-offset-2">
            Cache purge
          </Link>
        </li>
        <li>
          <Link href="/admin/audit" className="text-brand-gold underline underline-offset-2">
            Audit log
          </Link>
        </li>
        <li>
          <Link href="/admin/champions" className="text-brand-gold underline underline-offset-2">
            Champions
          </Link>{" "}
          (set or clear a division&apos;s champion)
        </li>
      </ul>
    </section>
  );
}
