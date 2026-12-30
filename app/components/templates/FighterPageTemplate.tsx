import { Crown } from "lucide-react";

import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { RatingSparkline, RatingSparklineSkeleton } from "@/app/components/atomic/RatingSparkline";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
import { StatRow, StatRowSkeleton } from "@/app/components/atomic/StatRow";
import { Suspense } from "react";

import { CompareWithPicker } from "@/app/components/atomic/CompareWithPicker";
import { FollowButtonFallback } from "@/app/components/atomic/FollowButtonFallback";
import { FollowButtonSlot } from "@/app/components/composite/FollowButtonSlot";
import { cn } from "@/app/lib/utils/cn";
import type { CareerStats, FighterPageData, RecentFight } from "@/app/lib/db/queries/fighters";
import type { FighterRatingSummary } from "@/app/lib/db/queries/rankings";

// ── Sub-components ────────────────────────────────────────────────────────────

function Hero({
  fighterId,
  fullName,
  nickname,
  wins,
  losses,
  draws,
  league,
  fighterSlug,
  isChampion,
}: {
  fighterId: string;
  fullName: string;
  nickname: string | null | undefined;
  wins: number;
  losses: number;
  draws: number;
  league: string;
  fighterSlug: string;
  isChampion: boolean;
}) {
  return (
    <section
      aria-label="Fighter profile"
      className="bg-surface flex items-center gap-4 rounded p-6"
    >
      {/* Portrait URL not yet available — no portrait_url column in fighters table.
          FighterAvatar renders initials fallback until ingest populates it. */}
      <FighterAvatar name={fullName} size={56} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-h2 text-text truncate">{fullName}</h1>
          {/* Same treatment as the rankings page (Decision 4/Task 9): icon AND word
              together, never color alone. */}
          {isChampion && (
            <span className="border-brand-gold text-brand-gold inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs">
              <Crown aria-hidden="true" className="h-3.5 w-3.5" />
              Champion
            </span>
          )}
        </div>
        {nickname && (
          <p className="text-text-muted text-body-sm italic">&ldquo;{nickname}&rdquo;</p>
        )}
        <p className="text-stat text-text tabular-nums mt-1">
          <span className="text-brand-gold font-semibold">{wins}</span>
          <span className="text-text-muted">-</span>
          <span>{losses}</span>
          <span className="text-text-muted">-</span>
          <span>{draws}</span>
          <span className="text-text-muted text-body-sm ml-2">(W-L-D)</span>
        </p>
      </div>
      <Suspense fallback={<FollowButtonFallback />}>
        <FollowButtonSlot
          targetType="fighter"
          targetId={fighterId}
          name={fullName}
          nextPath={`/${league}/fighter/${fighterSlug}`}
        />
      </Suspense>
      <CompareWithPicker league={league} fighterSlug={fighterSlug} />
    </section>
  );
}

function RatingSection({ rating }: { rating: FighterRatingSummary | null }) {
  if (rating === null) {
    return (
      <section aria-label="Pound-for-pound rating" className="flex flex-col gap-3">
        <h2 className="font-display text-h3 text-text">Rating</h2>
        <p className="text-text-muted text-body-sm">Unrated — not enough rated fights yet.</p>
      </section>
    );
  }

  const rankLabel = (rank: number | null) => (rank === null ? "Not currently ranked" : `#${rank}`);

  return (
    <section aria-label="Pound-for-pound rating" className="flex flex-col gap-3">
      <h2 className="font-display text-h3 text-text">Rating</h2>
      <div className="bg-surface flex flex-wrap items-center gap-6 rounded p-4">
        <div>
          <p className="text-text-muted text-body-sm">Rating</p>
          <p className="text-stat text-text tabular-nums">{Math.round(rating.rating)}</p>
        </div>
        <div>
          <p className="text-text-muted text-body-sm">P4P Rank</p>
          <p className="text-stat text-text tabular-nums">{rankLabel(rating.overallRank)}</p>
        </div>
        {rating.weightClass && (
          <div>
            <p className="text-text-muted text-body-sm">{rating.weightClass} Rank</p>
            <p className="text-stat text-text tabular-nums">{rankLabel(rating.weightClassRank)}</p>
          </div>
        )}
        {rating.history.length >= 2 && <RatingSparkline points={rating.history} />}
      </div>
    </section>
  );
}

function CareerStatsSection({ stats, fightCount }: { stats: CareerStats; fightCount: number }) {
  const perFight = (total: number) => (fightCount > 0 ? (total / fightCount).toFixed(1) : "—");

  return (
    <section aria-label="Career statistics" className="flex flex-col gap-3">
      <h2 className="font-display text-h3 text-text">Career Statistics</h2>
      <StatGrid
        caption={`Career striking and grappling totals vs per-fight averages`}
        leftLabel="Total"
        rightLabel="Per fight"
        rows={[
          {
            label: "Sig. Strikes",
            left: stats.sigStrikesLanded,
            right: perFight(stats.sigStrikesLanded),
            favored: "none",
          },
          {
            label: "Takedowns",
            left: stats.takedownsLanded,
            right: perFight(stats.takedownsLanded),
            favored: "none",
          },
          {
            label: "Control (s)",
            left: stats.controlTimeSeconds,
            right: perFight(stats.controlTimeSeconds),
            favored: "none",
          },
          {
            label: "Knockdowns",
            left: stats.knockdowns,
            right: perFight(stats.knockdowns),
            favored: "none",
          },
        ]}
      />
    </section>
  );
}

function RecentFightsSection({
  recentFights,
  fighterName,
}: {
  recentFights: RecentFight[];
  fighterName: string;
}) {
  if (recentFights.length === 0) {
    return (
      <section aria-label="Recent fights breakdown" className="flex flex-col gap-3">
        <h2 className="font-display text-h3 text-text">Recent Fights</h2>
        <p className="text-text-muted text-body-sm">No completed fights available.</p>
      </section>
    );
  }

  return (
    <section aria-label="Recent fights breakdown" className="flex flex-col gap-6">
      <h2 className="font-display text-h3 text-text">Recent Fights</h2>
      {recentFights.map(({ fight, opponent, rounds }) => {
        const result =
          fight.winnerId === null
            ? "Draw"
            : fight.winnerId === fight.fighterAId || fight.winnerId === fight.fighterBId
              ? `${fight.method ?? "Decision"}${fight.endRound ? ` R${fight.endRound}` : ""}`
              : (fight.method ?? "Decision");

        return (
          <div key={fight.id} className="flex flex-col gap-2">
            <h3 className="text-body text-text font-medium">
              {fighterName} <span className="text-text-muted font-normal">vs</span>{" "}
              {opponent.fullName}
              {result && (
                <span className="text-text-muted text-body-sm ml-2 font-normal">— {result}</span>
              )}
            </h3>
            <div className="bg-surface rounded px-3">
              {rounds.length === 0 ? (
                <p className="text-text-muted text-body-sm py-2">No round data.</p>
              ) : (
                rounds.map((round) => (
                  <StatRow
                    key={round.id}
                    label={`Round ${round.roundNumber}`}
                    left={round.sigStrikesLanded ?? 0}
                    right={round.takedownsLanded ?? 0}
                    favored="none"
                    variant="compact"
                  />
                ))
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

// ── Main template ─────────────────────────────────────────────────────────────

export interface FighterPageTemplateProps {
  data: FighterPageData;
  league: string;
  className?: string;
}

export function FighterPageTemplate({ data, league, className }: FighterPageTemplateProps) {
  const { fighter, record, careerStats, recentFights } = data;
  const completedFightCount = record.wins + record.losses + record.draws;

  return (
    <article className={cn("flex flex-col gap-8", className)}>
      <Hero
        fighterId={fighter.id}
        fullName={fighter.fullName}
        nickname={fighter.nickname}
        wins={record.wins}
        losses={record.losses}
        draws={record.draws}
        league={league}
        fighterSlug={fighter.slug}
        isChampion={data.rating?.isChampion ?? false}
      />
      <RatingSection rating={data.rating} />
      <CareerStatsSection stats={careerStats} fightCount={completedFightCount} />
      <RecentFightsSection recentFights={recentFights} fighterName={fighter.fullName} />
    </article>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

export function FighterPageTemplateSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-8">
      {/* Hero skeleton */}
      <section className="bg-surface flex items-center gap-4 rounded p-6">
        <FighterAvatarSkeleton size={56} />
        <div className="flex flex-col gap-2">
          <span className="bg-surface-2 h-7 w-48 animate-pulse rounded" />
          <span className="bg-surface-2 h-4 w-24 animate-pulse rounded" />
          <span className="bg-surface-2 h-4 w-20 animate-pulse rounded" />
        </div>
      </section>
      {/* Rating skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-24 animate-pulse rounded" />
        <div className="bg-surface flex items-center gap-6 rounded p-4">
          <span className="bg-surface-2 h-9 w-16 animate-pulse rounded" />
          <span className="bg-surface-2 h-9 w-16 animate-pulse rounded" />
          <RatingSparklineSkeleton />
        </div>
      </section>
      {/* Stats skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-40 animate-pulse rounded" />
        <StatGridSkeleton rows={4} />
      </section>
      {/* Recent fights skeleton */}
      <section className="flex flex-col gap-4">
        <span className="bg-surface-2 h-6 w-36 animate-pulse rounded" />
        <div className="bg-surface rounded px-3">
          <StatRowSkeleton />
          <StatRowSkeleton />
          <StatRowSkeleton />
        </div>
      </section>
    </article>
  );
}
