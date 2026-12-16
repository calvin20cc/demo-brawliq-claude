"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

// Surfaces `?account_deleted=1` (set by the delete-account action's redirect, Story 5.9) as a
// confirmation toast, then strips the param so a refresh doesn't repeat it. Same pattern as
// AuthErrorToast: reads the query in an effect rather than useSearchParams() (which would bail
// every prerendered page out to client rendering), and needs a <Suspense> parent in the layout.
export function AccountDeletedToast() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("account_deleted") !== "1") return;
    // Stable id: React Strict Mode double-invokes effects in dev; sonner dedupes by id.
    toast.success("Your account has been deleted.", { id: "account-deleted" });
    params.delete("account_deleted");
    const query = params.toString();
    // Keep any #fragment (it isn't part of the query string).
    router.replace((query ? `${pathname}?${query}` : pathname) + window.location.hash);
  }, [pathname, router]);

  return null;
}
