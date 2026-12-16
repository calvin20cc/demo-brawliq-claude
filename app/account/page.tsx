import { Suspense } from "react";
import type { Metadata } from "next";

import { AccountContent } from "./AccountContent";

// Private, per-user page: never indexed. (The proxy already redirects signed-out visitors to
// /auth/signin?next=/account — see PROTECTED_PREFIXES.)
export const metadata: Metadata = {
  title: "Your account — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Your account</h1>
      <Suspense
        fallback={<div aria-hidden="true" className="bg-surface-2 h-32 animate-pulse rounded" />}
      >
        <AccountContent />
      </Suspense>
    </main>
  );
}
