import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";

import { getFighterDirectoryPage } from "@/app/lib/db/queries/fighters-directory";
import { FighterCard } from "@/app/components/composite/FighterCard";
import { FilterChips, FilterChipsSkeleton } from "@/app/components/composite/FilterChips";
import { buttonClasses } from "@/app/components/atomic/Button";

// ── Types ─────────────────────────────────────────────────────────────────────

type Params = Promise<{ league: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function str(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] : (v ?? "");
}

function buildNextPageUrl(
  sp: Record<string, string | string[] | undefined>,
  league: string,
  nextCursor: string
): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) next.set(key, v);
  }
  next.set("cursor", nextCursor);
  return `/${league}/fighter?${next.toString()}`;
}

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league } = await params;
  const leagueName = league.toUpperCase();
  const title = `${leagueName} Fighters — BrawlIQ`;
  const description = `Browse ${leagueName} fighters by weight class, gender, and status on BrawlIQ.`;
  return {
    title,
    description,
    alternates: { canonical: `/${league}/fighter` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FighterDirectoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { league } = await params;
  const sp = await searchParams;

  const weightClass = str(sp.weightClass) || undefined;
  const rawGender = str(sp.gender);
  const gender = rawGender === "m" || rawGender === "f" ? rawGender : undefined;
  const rawStatus = str(sp.status);
  const status = rawStatus === "active" || rawStatus === "retired" ? rawStatus : undefined;
  const cursor = str(sp.cursor) || undefined;

  const page = await getFighterDirectoryPage(league, {
    weightClass,
    gender,
    status,
    cursor,
  });

  if (!page) {
    notFound();
  }

  const { fighters, nextCursor, weightClasses } = page;

  const loadMoreHref = nextCursor ? buildNextPageUrl(sp, league, nextCursor) : null;

  return (
    <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-h1 text-text">{league.toUpperCase()} Fighters</h1>
        {/* Only entry point to /[league]/rankings in the UI — the page itself has no
            other nav link (Story 7.2 AC5 only covered Explore-tab active-highlighting,
            not discoverability). */}
        <Link href={`/${league}/rankings`} className={buttonClasses("secondary")}>
          View Rankings
        </Link>
      </div>

      {/* FilterChips needs useSearchParams so must be inside Suspense */}
      <Suspense fallback={<FilterChipsSkeleton />}>
        <div className="mb-6">
          <FilterChips weightClasses={weightClasses} />
        </div>
      </Suspense>

      {fighters.length === 0 ? (
        <p className="text-text-muted text-body py-12 text-center">
          No fighters match the selected filters.
        </p>
      ) : (
        <section aria-label="Fighter list">
          <ul
            role="list"
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
          >
            {fighters.map((fighter) => (
              <li key={fighter.id}>
                <FighterCard
                  name={fighter.fullName}
                  variant="grid-card"
                  href={`/${league}/fighter/${fighter.slug}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {loadMoreHref && (
        <div className="mt-8 flex justify-center">
          <Link
            href={loadMoreHref}
            className="bg-surface border-border text-text hover:border-brand-gold rounded border px-6 py-2 transition-colors"
          >
            Load more
          </Link>
        </div>
      )}
    </main>
  );
}
