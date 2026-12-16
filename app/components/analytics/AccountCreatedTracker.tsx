"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

import { trackFunnelEvent } from "@/app/lib/analytics/events";
import { ACCOUNT_CREATED_PARAM } from "@/app/lib/analytics/section";

// Funnel step 3 (Story 5.10): `account_created`. The auth callback appends `?account_created=1` to
// the post-sign-in redirect when that sign-in created the account. This reads the flag in an effect
// (not useSearchParams(), which would bail prerendered pages out to client rendering — same pattern
// as AccountDeletedToast), fires the event (a no-op without analytics consent) and strips the flag
// so a refresh or a shared URL can't repeat it. Needs a <Suspense> parent in the layout.
export function AccountCreatedTracker() {
  const pathname = usePathname();
  const router = useRouter();
  const handled = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get(ACCOUNT_CREATED_PARAM) !== "1") return;
    if (!handled.current) {
      handled.current = true; // Strict Mode runs effects twice in dev
      trackFunnelEvent("account_created");
    }
    params.delete(ACCOUNT_CREATED_PARAM);
    const query = params.toString();
    // scroll:false — stripping a flag must not jump the page back to the top.
    router.replace((query ? `${pathname}?${query}` : pathname) + window.location.hash, {
      scroll: false,
    });
  }, [pathname, router]);

  return null;
}
