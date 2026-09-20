import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getEventPageData } from "@/app/lib/db/queries/events";
import { EventPageTemplate } from "@/app/components/templates/EventPageTemplate";

// ── Params type ───────────────────────────────────────────────────────────────

type Params = Promise<{ league: string; slug: string }>;

// ── Memoize across generateMetadata + page render ─────────────────────────────
// React cache() deduplicates the DB call within a single request — generateMetadata
// and the page default export both call this without firing a second query.
// ("use cache" inside getEventPageData handles cross-request CDN caching.)
const getCachedEventPageData = cache(getEventPageData);

// Note: generateStaticParams is intentionally omitted. With cacheComponents: true
// (Next.js 16 Cache Components model), Next.js requires generateStaticParams to
// return ≥1 result for build-time validation — which fails when the DB is not
// available at build time. Since getEventPageData uses "use cache" + cacheTag,
// pages are rendered on first request and served from the CDN cache thereafter.

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league, slug } = await params;
  const data = await getCachedEventPageData(league, slug);

  if (!data) {
    return { title: "Event Not Found — BrawlIQ" };
  }

  const { event, fights } = data;
  const mainFight = fights[0]; // boutOrder DESC — main event is first
  const mainEventLine = mainFight
    ? `${mainFight.fighterA.fullName} vs. ${mainFight.fighterB.fullName}`
    : null;

  const title = `${event.name} — BrawlIQ`;
  const description = `${event.name}${mainEventLine ? ` — ${mainEventLine}` : ""} on BrawlIQ.`;

  return {
    title,
    description,
    alternates: { canonical: `/${league}/event/${slug}` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function EventPage({ params }: { params: Params }) {
  const { league, slug } = await params;
  const data = await getCachedEventPageData(league, slug);

  if (!data) {
    notFound();
  }

  const { event } = data;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: event.name,
    ...(event.eventDate ? { startDate: event.eventDate.toISOString() } : {}),
    location: {
      "@type": "Place",
      name: event.location ?? "TBD",
    },
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/event/${slug}`,
    sport: "Mixed Martial Arts",
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // JSON.stringify alone does not escape <, >, & — event/location names
          // containing those characters would break the embedded JSON. Unicode-escape
          // all three so the script tag is always safe HTML.
          __html: JSON.stringify(jsonLd)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />
      <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
        <EventPageTemplate data={data} />
      </main>
    </>
  );
}
