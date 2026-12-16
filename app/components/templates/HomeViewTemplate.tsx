import { Suspense, type ReactNode } from "react";
import Link from "next/link";

import { buttonClasses } from "@/app/components/atomic/Button";
import { EventCard, EventCardSkeleton } from "@/app/components/composite/EventCard";
import { FightCard, FightCardSkeleton } from "@/app/components/composite/FightCard";
import type { HomeEvent, HomeFight } from "@/app/lib/db/queries/home";
import { DEFAULT_LEAGUE_SLUG } from "@/app/lib/follows/constants";
import { cn } from "@/app/lib/utils/cn";
import { buildFightCardProps } from "@/app/lib/utils/fightCardProps";

// HomeViewTemplate (Story 5.5, UX-DR35) — the authenticated home view. Three sections in a fixed
// order (the retention contract from user-journey-flows.md): your fighters' upcoming bouts, their
// recent results, then this week's events. Each section is its own <Suspense> so they stream
// independently. Presentational: data comes in as slot nodes from app/home/sections.tsx.

export interface HomeViewTemplateProps {
  upcoming: ReactNode;
  results: ReactNode;
  thisWeek: ReactNode;
  className?: string;
}

function HomeSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="font-display text-h3 text-text">
        {title}
      </h2>
      <Suspense fallback={<HomeSectionSkeleton />}>{children}</Suspense>
    </section>
  );
}

export function HomeViewTemplate({
  upcoming,
  results,
  thisWeek,
  className,
}: HomeViewTemplateProps) {
  return (
    <div className={cn("flex flex-col gap-10", className)}>
      <HomeSection id="home-upcoming" title="Upcoming for your fighters">
        {upcoming}
      </HomeSection>
      <HomeSection id="home-results" title="Recent results">
        {results}
      </HomeSection>
      <HomeSection id="home-this-week" title="This week">
        {thisWeek}
      </HomeSection>
    </div>
  );
}

// ── Lists ─────────────────────────────────────────────────────────────────────

export function HomeSectionEmpty({ children }: { children: ReactNode }) {
  return <p className="text-text-muted text-body py-4">{children}</p>;
}

export function HomeBoutList({ bouts }: { bouts: HomeFight[] }) {
  return (
    <ul role="list" className="flex flex-col gap-4">
      {bouts.map((hf) => {
        const { result, prediction } = buildFightCardProps(hf);
        const fightHref = `/${hf.leagueSlug}/fight/${hf.event.slug}/${hf.fighterA.slug}-vs-${hf.fighterB.slug}`;
        return (
          <li key={hf.fight.id}>
            <FightCard
              fighterA={{ name: hf.fighterA.fullName, slug: hf.fighterA.slug }}
              fighterB={{ name: hf.fighterB.fullName, slug: hf.fighterB.slug }}
              league={hf.leagueSlug}
              weightClass={hf.fight.weightClass}
              eventDate={hf.event.eventDate}
              status={hf.fight.status}
              result={result}
              prediction={prediction}
            />
            <div className="mt-1 flex justify-end">
              <Link
                href={fightHref}
                aria-label={`View fight: ${hf.fighterA.fullName} vs. ${hf.fighterB.fullName}`}
                className="text-text-muted hover:text-brand-gold text-body-sm transition-colors"
              >
                View fight →
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function HomeEventList({ events }: { events: HomeEvent[] }) {
  return (
    <ul role="list" className="grid gap-4 sm:grid-cols-2">
      {events.map(({ event, leagueSlug }) => (
        <li key={event.id}>
          <EventCard
            name={event.name}
            slug={event.slug}
            league={leagueSlug}
            eventDate={event.eventDate}
            location={event.location}
          />
        </li>
      ))}
    </ul>
  );
}

// ── Empty state (zero follows) ────────────────────────────────────────────────

export function HomeEmptyState() {
  return (
    <section
      aria-label="Get started"
      className="bg-surface flex flex-col items-start gap-4 rounded p-6"
    >
      <p className="text-text text-body">
        You&apos;re not following anyone yet. Tap the star on any fighter to start.
      </p>
      <Link href={`/${DEFAULT_LEAGUE_SLUG}/fighter`} className={buttonClasses("primary")}>
        Browse fighters
      </Link>
    </section>
  );
}

// ── Skeletons ─────────────────────────────────────────────────────────────────

export function HomeSectionSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <FightCardSkeleton />
      <FightCardSkeleton />
    </div>
  );
}

export function HomeViewTemplateSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-10">
      {["Upcoming for your fighters", "Recent results"].map((label) => (
        <div key={label} className="flex flex-col gap-4">
          <div className="bg-surface-2 h-7 w-56 animate-pulse rounded" />
          <FightCardSkeleton />
          <FightCardSkeleton />
        </div>
      ))}
      <div className="flex flex-col gap-4">
        <div className="bg-surface-2 h-7 w-32 animate-pulse rounded" />
        <div className="grid gap-4 sm:grid-cols-2">
          <EventCardSkeleton />
          <EventCardSkeleton />
        </div>
      </div>
    </div>
  );
}
