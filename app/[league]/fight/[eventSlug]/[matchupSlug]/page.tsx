import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getFightPageData } from "@/app/lib/db/queries/fight";
import { FightPageTemplate } from "@/app/components/templates/FightPageTemplate";

type Params = Promise<{ league: string; eventSlug: string; matchupSlug: string }>;

// React cache() deduplicates the DB call within a single request —
// generateMetadata and the page default export both call this without firing a
// second query. ("use cache" inside getFightPageData handles CDN-level caching.)
const getCachedFightPageData = cache(getFightPageData);

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league, eventSlug, matchupSlug } = await params;
  const data = await getCachedFightPageData(league, eventSlug, matchupSlug);

  if (!data) {
    return { title: "Fight Not Found — BrawlIQ" };
  }

  const { fight, event, fighterA, fighterB } = data;
  const matchupLine = `${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`;
  const title = `${matchupLine} — BrawlIQ`;
  const description = `${matchupLine} at ${event.name} — ${fight.weightClass} on BrawlIQ.`;

  return {
    title,
    description,
    alternates: { canonical: `/${league}/fight/${eventSlug}/${matchupSlug}` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FightPage({ params }: { params: Params }) {
  const { league, eventSlug, matchupSlug } = await params;
  const data = await getCachedFightPageData(league, eventSlug, matchupSlug);

  if (!data) {
    notFound();
  }

  const { event, fighterA, fighterB } = data;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: `${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`,
    ...(event.eventDate ? { startDate: event.eventDate.toISOString() } : {}),
    location: {
      "@type": "Place",
      name: event.location ?? "TBD",
    },
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fight/${eventSlug}/${matchupSlug}`,
    sport: "Mixed Martial Arts",
    competitor: [
      {
        "@type": "Person",
        name: fighterA.fighter.fullName,
        url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${fighterA.fighter.slug}`,
      },
      {
        "@type": "Person",
        name: fighterB.fighter.fullName,
        url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${fighterB.fighter.slug}`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // Unicode-escape <, >, & so fighter/event names containing those
          // characters cannot break the <script> tag early. Same pattern as
          // fighter page (Story 1.10) and event page (Story 2.3).
          __html: JSON.stringify(jsonLd)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />
      <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
        <FightPageTemplate data={data} />
      </main>
    </>
  );
}
