import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getFighterPageData } from "@/app/lib/db/queries/fighters";
import { FighterPageTemplate } from "@/app/components/templates/FighterPageTemplate";

// ── Params type ───────────────────────────────────────────────────────────────

type Params = Promise<{ league: string; slug: string }>;

// ── Memoize across generateMetadata + page render ─────────────────────────────
// React cache() deduplicates the DB call within a single request — generateMetadata
// and the page default export both call this without firing a second query.
// ("use cache" inside getFighterPageData handles cross-request CDN caching.)
const getCachedFighterPageData = cache(getFighterPageData);

// Note: generateStaticParams is intentionally omitted. With cacheComponents: true
// (Next.js 16 Cache Components model), Next.js requires generateStaticParams to
// return ≥1 result for build-time validation — which fails when the DB is not
// available at build time (CI, cold deploys). Since getFighterPageData uses
// "use cache" + cacheTag("fighters"), pages are rendered on first request and
// then served from the CDN cache, giving equivalent performance to pre-generation.
// Re-evaluate for Story 1.14 (sitemap) once build-time DB access is established.

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league, slug } = await params;
  const data = await getCachedFighterPageData(league, slug);

  if (!data) {
    return { title: "Fighter Not Found — BrawlIQ" };
  }

  const { fighter, record } = data;
  const recordStr = `${record.wins}-${record.losses}-${record.draws}`;
  const title = `${fighter.fullName} (${recordStr}) — BrawlIQ`;
  const description = `${fighter.fullName} UFC fighter profile — record, career statistics, and per-round breakdown on BrawlIQ.`;

  return {
    title,
    description,
    alternates: {
      canonical: `/${league}/fighter/${slug}`,
    },
    openGraph: {
      title,
      description,
      type: "profile",
      // Portrait URL not yet available (no portrait_url column on fighters table).
      // Add images here in the story that introduces portrait scraping.
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FighterPage({ params }: { params: Params }) {
  const { league, slug } = await params;
  const data = await getCachedFighterPageData(league, slug);

  if (!data) {
    notFound();
  }

  const { fighter, record } = data;
  const recordStr = `${record.wins}-${record.losses}-${record.draws}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: fighter.fullName,
    description: `UFC fighter — ${recordStr} (W-L-D)`,
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${slug}`,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // JSON.stringify alone does not escape <, >, & — a name containing
          // "</script>" would terminate the tag early. Unicode-escape those
          // three characters so the embedded JSON is always safe HTML.
          __html: JSON.stringify(jsonLd)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />
      <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
        <FighterPageTemplate data={data} league={league} />
      </main>
    </>
  );
}
