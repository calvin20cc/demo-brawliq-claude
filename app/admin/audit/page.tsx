import { Suspense } from "react";
import type { Metadata } from "next";

import { AuditLogContent } from "./AuditLogContent";

// Inherits `noindex` from app/admin/layout.tsx; the proxy sets `private, no-store` on /admin.
export const metadata: Metadata = {
  title: "Audit log — Admin — BrawlIQ",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function AdminAuditPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Audit log</h1>
      <Suspense fallback={<AuditLogSkeleton />}>
        <AuditLogContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function AuditLogSkeleton() {
  return <div aria-hidden="true" className="bg-surface-2 h-40 animate-pulse rounded" />;
}
