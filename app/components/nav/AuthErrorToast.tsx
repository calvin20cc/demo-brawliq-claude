"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

// Surfaces `?auth_error=1` (set by /auth/signin and /auth/callback on any failure) as a
// non-blocking toast, then strips the param so a refresh doesn't repeat it. Reads the query
// in an effect rather than useSearchParams(), which would bail every prerendered page out to
// client rendering at build time. usePathname() still needs a <Suspense> parent (dynamic routes
// under cacheComponents), so RootLayout wraps this.
export function AuthErrorToast() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth_error") !== "1") return;
    // Stable id: React Strict Mode double-invokes effects in dev; sonner dedupes by id.
    toast.error("We couldn't sign you in. Please try again.", { id: "auth-error" });
    params.delete("auth_error");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }, [pathname, router]);

  return null;
}
