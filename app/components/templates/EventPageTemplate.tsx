import { Suspense } from "react";
import Link from "next/link";

import { FollowButtonFallback } from "@/app/components/atomic/FollowButtonFallback";
import { FightCard, FightCardSkeleton } from "@/app/components/composite/FightCard";
import { FollowButtonSlot } from "@/app/components/composite/FollowButtonSlot";
import { cn } from "@/app/lib/utils/cn";
import {
  deriveFavoredFighter,
  deriveFavoredWon,
  isPredictionGraded,
} from "@/app/lib/utils/deriveFavoredFighter";
import type { EventPageData } from "@/app/lib/db/queries/events";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatEventDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

// ── Main template ─────────────────────────────────────────────────────────────

export interface EventPageTemplateProps {
  data: EventPageData;
  className?: string;
}

export function EventPageTemplate({ data, className }: EventPageTemplateProps) {
  const { event, fights, league } = data;

  const kicker = [event.eventDate ? formatEventDate(event.eventDate) : null, event.location]
    .filter(Boolean)
    .join("  ·  ");

  // Roll-up tally: only "graded" fights count (see isPredictionGraded).
  // The status check is defense-in-depth against a stale/premature outcome
  // row on a non-completed fight — the query layer already gates on status,
  // but this keeps the template from trusting that alone.
  const gradedFights = fights.filter(
    (ef) => ef.fight.status === "completed" && isPredictionGraded(ef.prediction, ef.outcome)
  );
  const correctCount = gradedFights.filter((ef) => {
    const won = deriveFavoredWon(
      ef.prediction!.probFighterA,
      ef.fighterA.id,
      ef.fighterB.id,
      ef.outcome!.actualWinnerId
    );
    return won === true;
  }).length;

  return (
    <article className={cn("flex flex-col gap-8", className)}>
      {/* ── Event header ─────────────────────────────────────────────────── */}
      <section aria-label="Event details" className="bg-surface flex flex-col gap-2 rounded p-6">
        {fights.length > 0 && (
          <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase self-end">
            {fights.length}-fight card
          </span>
        )}
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-h1 text-text min-w-0">{event.name}</h1>
          <Suspense fallback={<FollowButtonFallback />}>
            <FollowButtonSlot
              targetType="event"
              targetId={event.id}
              name={event.name}
              nextPath={`/${league.slug}/event/${event.slug}`}
            />
          </Suspense>
        </div>
        {kicker && (
          <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">{kicker}</p>
        )}
        {gradedFights.length > 0 && (
          <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">
            BrawlIQ went {correctCount}/{gradedFights.length} on this card{" "}
            <Link
              href={`/${league.slug}/calibration`}
              className="text-text-muted hover:text-brand-gold transition-colors"
            >
              See full accuracy →
            </Link>
          </p>
        )}
      </section>

      {/* ── Fight list ───────────────────────────────────────────────────── */}
      <section aria-label="Fight card">
        {fights.length === 0 ? (
          <p className="text-text-muted text-body py-8 text-center">
            No fights have been announced yet.
          </p>
        ) : (
          <ul role="list" className="flex flex-col gap-4">
            {fights.map((ef) => {
              const fightHref = `/${league.slug}/fight/${event.slug}/${ef.fighterA.slug}-vs-${ef.fighterB.slug}`;
              const resultProp =
                ef.fight.status === "completed"
                  ? {
                      // winnerId null → Draw; FightCard.buildResultLine handles this
                      winnerName: ef.fight.winnerId
                        ? ef.fight.winnerId === ef.fight.fighterAId
                          ? ef.fighterA.fullName
                          : ef.fighterB.fullName
                        : null,
                      method: ef.fight.method ?? undefined,
                      endRound: ef.fight.endRound ?? undefined,
                    }
                  : undefined;

              const predictionProp = ef.prediction
                ? {
                    ...deriveFavoredFighter(
                      ef.prediction.probFighterA,
                      ef.fighterA.fullName,
                      ef.fighterB.fullName
                    ),
                    confident: ef.prediction.confident,
                    oneLine: ef.prediction.oneLine,
                    favoredWon:
                      ef.fight.status === "completed" &&
                      isPredictionGraded(ef.prediction, ef.outcome)
                        ? (deriveFavoredWon(
                            ef.prediction.probFighterA,
                            ef.fighterA.id,
                            ef.fighterB.id,
                            ef.outcome!.actualWinnerId
                          ) ?? undefined)
                        : undefined,
                  }
                : undefined;

              return (
                <li key={ef.fight.id}>
                  <FightCard
                    fighterA={{ name: ef.fighterA.fullName, slug: ef.fighterA.slug }}
                    fighterB={{ name: ef.fighterB.fullName, slug: ef.fighterB.slug }}
                    league={league.slug}
                    weightClass={ef.fight.weightClass}
                    eventDate={event.eventDate}
                    status={ef.fight.status}
                    result={resultProp}
                    prediction={predictionProp}
                  />
                  <div className="mt-1 flex justify-end">
                    <Link
                      href={fightHref}
                      aria-label={`View fight: ${ef.fighterA.fullName} vs. ${ef.fighterB.fullName}`}
                      className="text-text-muted hover:text-brand-gold text-body-sm transition-colors"
                    >
                      View fight →
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </article>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

export function EventPageTemplateSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-8">
      {/* Header skeleton */}
      <section className="bg-surface flex flex-col gap-2 rounded p-6">
        <span className="bg-surface-2 h-3 w-20 animate-pulse rounded self-end" />
        <span className="bg-surface-2 h-10 w-64 animate-pulse rounded" />
        <span className="bg-surface-2 h-3 w-48 animate-pulse rounded" />
      </section>
      {/* Fight list skeleton */}
      <ul role="list" className="flex flex-col gap-4">
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i}>
            <FightCardSkeleton />
          </li>
        ))}
      </ul>
    </article>
  );
}
