import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";

import { getRankingsPage } from "@/app/lib/db/queries/rankings";
import { RankingsPageTemplate } from "@/app/components/templates/RankingsPageTemplate";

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
  return `/${league}/rankings?${next.toString()}`;
}

function buildCanonicalWeightClassUrl(
  sp: Record<string, string | string[] | undefined>,
  league: string,
  weightClass: string
): string {
  const canonical = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) canonical.set(key, v);
  }
  canonical.set("weightClass", weightClass);
  return `/${league}/rankings?${canonical.toString()}`;
}

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league } = await params;
  const leagueName = league.toUpperCase();
  const title = `${leagueName} Rankings — BrawlIQ`;
  const description = `BrawlIQ's ${leagueName} fighter rankings, ordered by rating and filterable by weight class.`;
  return {
    title,
    description,
    alternates: { canonical: `/${league}/rankings` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function RankingsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { league } = await params;
  const sp = await searchParams;

  const weightClass = str(sp.weightClass) || undefined;
  const cursor = str(sp.cursor) || undefined;

  const page = await getRankingsPage(league, { weightClass, cursor });

  if (!page) {
    notFound();
  }

  // No ?weightClass= given — getRankingsPage already picked a division to show (Story 7.5:
  // ratings are per-division now, so there's no single global ordering to fall back to).
  // Redirect to that division's canonical URL rather than silently serving it, so the weight-class
  // chip highlights correctly and the page stays a bookmarkable/shareable link for what's shown.
  if (!weightClass && page.selectedWeightClass) {
    redirect(buildCanonicalWeightClassUrl(sp, league, page.selectedWeightClass));
  }

  const { fighters, nextCursor, weightClasses } = page;
  const loadMoreHref = nextCursor ? buildNextPageUrl(sp, league, nextCursor) : null;

  return (
    <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
      <RankingsPageTemplate
        league={league}
        fighters={fighters}
        weightClasses={weightClasses}
        loadMoreHref={loadMoreHref}
      />
    </main>
  );
}
