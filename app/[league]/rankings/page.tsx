import { notFound } from "next/navigation";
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
