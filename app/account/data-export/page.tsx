import { Suspense } from "react";
import type { Metadata } from "next";

import { DataExportContent } from "./DataExportContent";

// Private, per-user page: never indexed. (The proxy already redirects signed-out visitors to
// /auth/signin?next=/account/data-export — `/account/*` is in PROTECTED_PREFIXES.)
export const metadata: Metadata = {
  title: "Export your data — BrawlIQ",
  robots: { index: false, follow: false },
};

export default function DataExportPage() {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <h1 className="font-display text-h1 text-text">Export your data</h1>

      <section aria-labelledby="export-what" className="flex flex-col gap-3">
        <h2 id="export-what" className="font-display text-h3 text-text">
          What you&apos;ll get
        </h2>
        <p className="text-text-muted text-body">
          A single JSON file with everything BrawlIQ stores about you: your profile, the fighters,
          fights and events you follow, your sign-in details (email and provider — never passwords
          or tokens), and a record of your export requests.
        </p>
        <p className="text-text-muted text-body-sm">
          The file is stored privately and shared only through a download link that expires after 24
          hours. You can request one export every 24 hours.
        </p>
      </section>

      <section aria-labelledby="export-request" className="flex flex-col gap-3">
        <h2 id="export-request" className="font-display text-h3 text-text">
          Request your export
        </h2>
        <Suspense
          fallback={<div aria-hidden="true" className="bg-surface-2 h-12 animate-pulse rounded" />}
        >
          <DataExportContent />
        </Suspense>
      </section>
    </main>
  );
}
