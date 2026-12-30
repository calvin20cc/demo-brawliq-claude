import { Suspense } from "react";
import { Crown } from "lucide-react";
import Link from "next/link";

import { FighterCard } from "@/app/components/composite/FighterCard";
import { FilterChips, FilterChipsSkeleton } from "@/app/components/composite/FilterChips";
import { cn } from "@/app/lib/utils/cn";
import type { RankedFighter } from "@/app/lib/db/queries/rankings";

export interface RankingsPageTemplateProps {
  league: string;
  fighters: RankedFighter[];
  weightClasses: string[];
  loadMoreHref: string | null;
  className?: string;
}

export function RankingsPageTemplate({
  league,
  fighters,
  weightClasses,
  loadMoreHref,
  className,
}: RankingsPageTemplateProps) {
  return (
    <article className={cn("flex flex-col gap-6", className)}>
      <h1 className="font-display text-h1 text-text">{league.toUpperCase()} Rankings</h1>

      {/* FilterChips needs useSearchParams so must be inside Suspense */}
      <Suspense fallback={<FilterChipsSkeleton />}>
        <FilterChips weightClasses={weightClasses} showGender={false} showStatus={false} />
      </Suspense>

      {fighters.length === 0 ? (
        <p className="text-text-muted text-body py-12 text-center">
          No ranked fighters match the selected filters.
        </p>
      ) : (
        <ol role="list" className="flex flex-col gap-2">
          {fighters.map((fighter) => (
            <li key={fighter.fighterId} className="flex items-center gap-3">
              <span className="w-10 shrink-0 text-right font-mono text-body-sm tabular-nums">
                {fighter.isChampion ? (
                  <span className="text-brand-gold font-bold" aria-hidden="true">
                    C
                  </span>
                ) : (
                  <span className="text-text-muted">
                    <span className="sr-only">Rank </span>
                    {fighter.rank}
                  </span>
                )}
              </span>
              <FighterCard
                name={fighter.fullName}
                variant="list-row"
                href={`/${league}/fighter/${fighter.slug}`}
                record={`${fighter.record.wins}-${fighter.record.losses}-${fighter.record.draws}`}
                keyStat={{ label: "Rating", value: Math.round(fighter.rating) }}
                className="flex-1"
              />
              {/* Decision 4/Task 9: never color alone — the "C" above is aria-hidden; this is
                  the one thing a screen reader announces for this row, icon AND word together. */}
              {fighter.isChampion && (
                <span className="border-brand-gold text-brand-gold inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs">
                  <Crown aria-hidden="true" className="h-3.5 w-3.5" />
                  Champion
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {loadMoreHref && (
        <div className="mt-2 flex justify-center">
          <Link
            href={loadMoreHref}
            className="bg-surface border-border text-text hover:border-brand-gold rounded border px-6 py-2 transition-colors"
          >
            Load more
          </Link>
        </div>
      )}
    </article>
  );
}

export function RankingsPageTemplateSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-6">
      <span className="bg-surface-2 h-10 w-64 animate-pulse rounded" />
      <FilterChipsSkeleton />
      <ol role="list" className="flex flex-col gap-2">
        {Array.from({ length: 10 }, (_, i) => (
          <li key={i} className="flex items-center gap-3">
            <span className="bg-surface-2 h-4 w-6 animate-pulse rounded" />
            <span className="bg-surface-2 h-14 flex-1 animate-pulse rounded" />
          </li>
        ))}
      </ol>
    </article>
  );
}
