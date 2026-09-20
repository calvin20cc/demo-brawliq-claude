import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";

import { getEventDirectoryPage } from "@/app/lib/db/queries/events-directory";
import { EventCard } from "@/app/components/composite/EventCard";

// ── Types ─────────────────────────────────────────────────────────────────────

type Params = Promise<{ league: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// ── Helpers ───────────────────────────────────────────────────────────────────

function str(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] : (v ?? "");
}

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league } = await params;
  const leagueName = league.toUpperCase();
  const title = `${leagueName} Events — BrawlIQ`;
  const description = `Browse upcoming and past ${leagueName} events on BrawlIQ.`;
  return {
    title,
    description,
    alternates: { canonical: `/${league}/event` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function EventDirectoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { league } = await params;
  const sp = await searchParams;

  const upcomingCursor = str(sp.upcomingCursor) || undefined;
  const pastCursor = str(sp.pastCursor) || undefined;

  const page = await getEventDirectoryPage(league, { upcomingCursor, pastCursor });

  if (!page) {
    notFound();
  }

  const { upcomingEvents, pastEvents, nextUpcomingCursor, nextPastCursor } = page;

  return (
    <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
      <h1 className="font-display text-h1 text-text mb-8">{league.toUpperCase()} Events</h1>

      <section aria-label="Upcoming events" className="mb-12">
        <h2 className="font-display text-h2 text-text mb-6">Upcoming</h2>
        {upcomingEvents.length === 0 ? (
          <p className="text-text-muted text-body">No upcoming events scheduled.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingEvents.map((event) => (
              <EventCard
                key={event.id}
                name={event.name}
                slug={event.slug}
                league={league}
                eventDate={event.eventDate}
                location={event.location}
              />
            ))}
          </div>
        )}
        {nextUpcomingCursor && (
          <div className="mt-6 flex justify-center">
            <Link
              href={`/${league}/event?upcomingCursor=${encodeURIComponent(nextUpcomingCursor)}${pastCursor ? `&pastCursor=${encodeURIComponent(pastCursor)}` : ""}`}
              className="bg-surface border-border text-text hover:border-brand-gold rounded border px-6 py-2 transition-colors"
            >
              Load more upcoming
            </Link>
          </div>
        )}
      </section>

      <section aria-label="Past events" className="mb-12">
        <h2 className="font-display text-h2 text-text mb-6">Past</h2>
        {pastEvents.length === 0 ? (
          <p className="text-text-muted text-body">No past events recorded.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pastEvents.map((event) => (
              <EventCard
                key={event.id}
                name={event.name}
                slug={event.slug}
                league={league}
                eventDate={event.eventDate}
                location={event.location}
              />
            ))}
          </div>
        )}
        {nextPastCursor && (
          <div className="mt-6 flex justify-center">
            <Link
              href={`/${league}/event?pastCursor=${encodeURIComponent(nextPastCursor)}${upcomingCursor ? `&upcomingCursor=${encodeURIComponent(upcomingCursor)}` : ""}`}
              className="bg-surface border-border text-text hover:border-brand-gold rounded border px-6 py-2 transition-colors"
            >
              Load more past
            </Link>
          </div>
        )}
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // Replace </ to prevent </script> injection (JSON.stringify does not escape < or >)
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `${league.toUpperCase()} Events`,
            itemListElement: [...upcomingEvents, ...pastEvents].map((event, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              name: event.name,
              url: `https://brawliq.com/${league}/event/${event.slug}`,
              ...(event.location ? { description: event.location } : {}),
            })),
          })
            .replace(/<\//g, "<\\/")
            .replace(/<!--/g, "<\\!--")
            .replace(/-->/g, "-\\->"),
        }}
      />
    </main>
  );
}
