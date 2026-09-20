import Link from "next/link";

import { searchEvents, searchFighters, searchFights } from "@/app/lib/search";

type SearchParams = Promise<{ q?: string | string[] }>;

export async function SearchResultsContent({ searchParams }: { searchParams: SearchParams }) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : (q ?? "")).trim().slice(0, 100);

  if (query.length < 2) {
    return <p className="text-text-muted text-body">Enter at least 2 characters to search.</p>;
  }

  const [fighterHits, fightHits, eventHits] = await Promise.all([
    searchFighters(query, undefined, 20),
    searchFights(query, undefined, 20),
    searchEvents(query, undefined, 20),
  ]);

  const hasResults = fighterHits.length + fightHits.length + eventHits.length > 0;

  return (
    <>
      <p className="font-display text-h2 text-text mb-6">
        Search results for &ldquo;{query}&rdquo;
      </p>

      {!hasResults && <p className="text-text-muted text-body">No results found.</p>}

      {fighterHits.length > 0 && (
        <section aria-label="Fighters" className="mb-8">
          <h2 className="font-display text-h3 text-text mb-3">Fighters</h2>
          <ul className="flex flex-col gap-2">
            {fighterHits.map((f) => (
              <li key={`${f.league}/${f.slug}`}>
                <Link
                  href={`/${f.league}/fighter/${f.slug}`}
                  className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                >
                  <span className="text-body text-text">{f.fullName}</span>
                  <span className="text-body-sm text-text-muted">
                    {f.league.toUpperCase()} · {f.isActive ? "Active" : "Retired"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {fightHits.length > 0 && (
        <section aria-label="Fights" className="mb-8">
          <h2 className="font-display text-h3 text-text mb-3">Fights</h2>
          <ul className="flex flex-col gap-2">
            {fightHits.map((f) => (
              <li key={`${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`}>
                <Link
                  href={`/${f.league}/fight/${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`}
                  className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                >
                  <span className="text-body text-text">
                    {f.fighterAName} vs. {f.fighterBName}
                  </span>
                  <span className="text-body-sm text-text-muted">{f.eventName}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {eventHits.length > 0 && (
        <section aria-label="Events" className="mb-8">
          <h2 className="font-display text-h3 text-text mb-3">Events</h2>
          <ul className="flex flex-col gap-2">
            {eventHits.map((e) => (
              <li key={`${e.league}/${e.slug}`}>
                <Link
                  href={`/${e.league}/event/${e.slug}`}
                  className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                >
                  <span className="text-body text-text">{e.name}</span>
                  {e.eventDate && (
                    <span className="text-body-sm text-text-muted">
                      {new Intl.DateTimeFormat("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        timeZone: "UTC",
                      }).format(e.eventDate)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
