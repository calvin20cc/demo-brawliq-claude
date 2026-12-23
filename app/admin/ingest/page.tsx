import { Suspense } from "react";
import type { Metadata } from "next";

import { IngestDashboardContent } from "./IngestDashboardContent";

// Inherits `noindex` from app/admin/layout.tsx; the proxy sets `private, no-store` on /admin.
export const metadata: Metadata = {
  title: "Ingest status — Admin — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function AdminIngestPage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Ingest status</h1>
      <Suspense fallback={<IngestSkeleton />}>
        <IngestDashboardContent />
      </Suspense>
    </main>
  );
}

function IngestSkeleton() {
  return <div aria-hidden="true" className="bg-surface-2 h-40 animate-pulse rounded" />;
}
