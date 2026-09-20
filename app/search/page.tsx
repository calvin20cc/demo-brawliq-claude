import { Suspense } from "react";
import { SearchResultsContent } from "./SearchResultsContent";

type SearchParams = Promise<{ q?: string | string[] }>;

export const metadata = {
  title: "Search — BrawlIQ",
  robots: { index: false },
};

export default function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
      <Suspense fallback={<p className="text-text-muted text-body">Searching…</p>}>
        <SearchResultsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
