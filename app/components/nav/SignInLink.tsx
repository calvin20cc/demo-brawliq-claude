"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const authControlClass =
  "rounded-md border border-border px-3 py-1.5 text-body-sm text-text transition-colors hover:border-brand-gold hover:text-brand-gold";

// "Sign in" link that returns the visitor to the page they were on (`next` is validated
// server-side by safeNextPath). Query strings are intentionally dropped — pathname only.
export function SignInLink() {
  const pathname = usePathname();
  const href =
    pathname && pathname !== "/" && !pathname.startsWith("/auth/")
      ? `/auth/signin?next=${encodeURIComponent(pathname)}`
      : "/auth/signin";

  return (
    <Link href={href} className={authControlClass}>
      Sign in
    </Link>
  );
}

// Same footprint as the final control so the nav doesn't shift while auth state streams in.
export function AuthControlsFallback() {
  return (
    <span
      aria-hidden="true"
      data-testid="auth-controls-fallback"
      className="inline-block h-[34px] w-[76px] rounded-md border border-border bg-surface-2"
    />
  );
}
