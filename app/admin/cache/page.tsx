import { Suspense } from "react";
import type { Metadata } from "next";

import { AdminCacheContent } from "./AdminCacheContent";

export const metadata: Metadata = {
  title: "Cache purge — Admin — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function AdminCachePage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Cache purge</h1>
      <Suspense fallback={<CacheSkeleton />}>
        <AdminCacheContent />
      </Suspense>
    </main>
  );
}

function CacheSkeleton() {
  return <div aria-hidden="true" className="bg-surface-2 h-40 animate-pulse rounded" />;
}
