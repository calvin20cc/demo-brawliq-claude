import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";

import { requireAdmin } from "@/app/lib/auth/admin";

// Operational surfaces (Story 6.1): never indexed; the proxy sets `Cache-Control: private, no-store`
// on every /admin response. The proxy is the first gate;
// this is the second — a defence in depth, not the primary check: a redirect issued after streaming
// has started falls back to a client-side redirect. A layout does NOT re-run on client-side
// navigation, so every admin page also calls requireAdmin() itself.
export const metadata: Metadata = {
  title: "Admin — BrawlIQ",
  robots: { index: false, follow: false },
};

async function AdminGate({ children }: { children: ReactNode }) {
  await requireAdmin();
  return <>{children}</>;
}

// The gate reads cookies (dynamic), so under cacheComponents it renders inside <Suspense>; the
// fallback is empty so nothing about the page is shown before the check completes.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}
