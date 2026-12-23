import { Suspense } from "react";
import Link from "next/link";

import { PredictionViewTracker } from "@/app/components/analytics/PredictionViewTracker";
import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { CalibrationLine } from "@/app/components/atomic/CalibrationLine";
import { FollowButtonFallback } from "@/app/components/atomic/FollowButtonFallback";
import { NoConfidentPick } from "@/app/components/atomic/NoConfidentPick";
import { PredictionBar, PredictionBarSkeleton } from "@/app/components/atomic/PredictionBar";
import { PredictionWhy } from "@/app/components/atomic/PredictionWhy";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
import type { StatGridFavored } from "@/app/components/atomic/StatGrid";
import { FollowButtonSlot } from "@/app/components/composite/FollowButtonSlot";
import { cn } from "@/app/lib/utils/cn";
import {
  deriveFavoredFighter,
  deriveFavoredWon,
  isPredictionGraded,
} from "@/app/lib/utils/deriveFavoredFighter";
import { formatTimeAgo } from "@/app/lib/utils/formatTimeAgo";
import { parseCalibrationBucket } from "@/app/lib/utils/parseCalibrationBucket";
import type { CareerStats, FightPageData, FighterRecord } from "@/app/lib/db/queries/fight";

// ── Helpers ───────────────────────────────────────────────────────────────────

function recordStr(r: FighterRecord): string {
  return `${r.wins}-${r.losses}-${r.draws}`;
}

function favoredSide(left: number, right: number): StatGridFavored {
  if (left > right) return "left";
  if (right > left) return "right";
  return "none";
}

function perFight(stats: CareerStats, count: number, key: keyof CareerStats): number {
  return count > 0 ? (stats[key] as number) / count : 0;
}

function perFightStr(n: number): string {
  return n === 0 ? "—" : n.toFixed(1);
}

// ── FightHero (internal sub-component) ───────────────────────────────────────

function FightHero({ data }: { data: FightPageData }) {
  const { fight, event, league, fighterA, fighterB, prediction, calibration, outcome } = data;
  const eventHref = `/${league.slug}/event/${event.slug}`;

  const favoredWon =
    fight.status === "completed" && isPredictionGraded(prediction, outcome)
      ? (deriveFavoredWon(
          prediction!.probFighterA,
          fighterA.fighter.id,
          fighterB.fighter.id,
          outcome!.actualWinnerId
        ) ?? undefined)
      : undefined;

  let resultLine: string | null = null;
  if (fight.status === "completed") {
    if (!fight.winnerId) {
      // Draw = method starts with "Decision - " (the only real shape a draw takes in this data;
      // see queries/rankings.ts's same check); anything else with no winner is a no-contest.
      resultLine = fight.method?.startsWith("Decision - ") ? "Draw" : "No Contest";
    } else {
      const winnerName =
        fight.winnerId === fight.fighterAId ? fighterA.fighter.fullName : fighterB.fighter.fullName;
      const parts = [winnerName];
      if (fight.method) parts.push(fight.method);
      if (fight.endRound) parts.push(`R${fight.endRound}`);
      resultLine = parts.join(" · ");
    }
  }

  return (
    <section aria-label="Fight matchup" className="bg-surface flex flex-col gap-4 rounded p-6">
      {/* Event back-link + follow */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href={eventHref}
          className="text-text-muted hover:text-brand-gold text-body-sm transition-colors"
        >
          ← {event.name}
        </Link>
        <Suspense fallback={<FollowButtonFallback />}>
          <FollowButtonSlot
            targetType="fight"
            targetId={fight.id}
            name={`${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`}
            nextPath={`/${league.slug}/fight/${event.slug}/${fighterA.fighter.slug}-vs-${fighterB.fighter.slug}`}
          />
        </Suspense>
      </div>

      {/* H1 — screen-reader-only; visuals come from the fighter name links below */}
      <h1 className="sr-only">
        {fighterA.fighter.fullName} vs. {fighterB.fighter.fullName}
      </h1>

      {/* Matchup row */}
      <div className="flex items-center gap-4">
        {/* Fighter A */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <FighterAvatar name={fighterA.fighter.fullName} size={56} />
          <Link
            href={`/${league.slug}/fighter/${fighterA.fighter.slug}`}
            className="text-text hover:text-brand-gold font-display text-h3 leading-tight transition-colors"
          >
            {fighterA.fighter.fullName}
          </Link>
          <p className="text-text-muted text-stat tabular-nums">{recordStr(fighterA.record)}</p>
        </div>

        {/* VS separator */}
        <span className="text-text-muted font-mono text-[11px] shrink-0 uppercase tracking-[0.1em]">
          vs
        </span>

        {/* Fighter B */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
          <FighterAvatar name={fighterB.fighter.fullName} size={56} />
          <Link
            href={`/${league.slug}/fighter/${fighterB.fighter.slug}`}
            className="text-text hover:text-brand-gold font-display text-h3 leading-tight transition-colors"
          >
            {fighterB.fighter.fullName}
          </Link>
          <p className="text-text-muted text-stat tabular-nums">{recordStr(fighterB.record)}</p>
        </div>
      </div>

      {/* Weight class + scheduled rounds */}
      <p className="text-text-muted font-mono text-[11px] tracking-[0.1em] text-center uppercase">
        {fight.weightClass} · {fight.scheduledRounds} rounds
      </p>

      {/* Prediction */}
      {fight.status === "scheduled" && prediction === null ? (
        <NoConfidentPick message="Prediction temporarily unavailable." />
      ) : (
        <>
          <PredictionBar
            variant={fight.status === "completed" ? "result" : "large"}
            {...(prediction
              ? deriveFavoredFighter(
                  prediction.probFighterA,
                  fighterA.fighter.fullName,
                  fighterB.fighter.fullName
                )
              : {})}
            confident={prediction?.confident}
            favoredWon={favoredWon}
            {...(prediction ? (parseCalibrationBucket(prediction.calibrationBucket) ?? {}) : {})}
          />
          {prediction !== null && (
            <PredictionViewTracker confident={prediction.confident !== false} />
          )}
          {prediction !== null && prediction.confident !== false && (
            <PredictionWhy text={prediction.oneLine} />
          )}
          {prediction !== null && prediction.confident !== false && (
            <CalibrationLine
              subset={fight.weightClass ?? undefined}
              realizedRate={calibration?.realizedRate}
              sampleSize={calibration?.sampleSize}
            />
          )}
          {fight.status !== "completed" && prediction !== null && (
            <p className="text-text-muted font-mono text-[11px] tracking-[0.1em] text-center uppercase">
              Prediction last updated{" "}
              <time dateTime={prediction.generatedAt.toISOString()}>
                {formatTimeAgo(prediction.generatedAt)}
              </time>
            </p>
          )}
        </>
      )}

      {/* Result (completed fights only) */}
      {resultLine && <p className="text-text-muted text-body-sm text-center">{resultLine}</p>}
    </section>
  );
}

// ── Main template ─────────────────────────────────────────────────────────────

export interface FightPageTemplateProps {
  data: FightPageData;
  className?: string;
}

export function FightPageTemplate({ data, className }: FightPageTemplateProps) {
  const { fighterA, fighterB } = data;

  const countA = fighterA.record.wins + fighterA.record.losses + fighterA.record.draws;
  const countB = fighterB.record.wins + fighterB.record.losses + fighterB.record.draws;

  const sigA = perFight(fighterA.careerStats, countA, "sigStrikesLanded");
  const sigB = perFight(fighterB.careerStats, countB, "sigStrikesLanded");
  const tdA = perFight(fighterA.careerStats, countA, "takedownsLanded");
  const tdB = perFight(fighterB.careerStats, countB, "takedownsLanded");
  const ctrlA = perFight(fighterA.careerStats, countA, "controlTimeSeconds");
  const ctrlB = perFight(fighterB.careerStats, countB, "controlTimeSeconds");
  const kdA = perFight(fighterA.careerStats, countA, "knockdowns");
  const kdB = perFight(fighterB.careerStats, countB, "knockdowns");

  return (
    <article className={cn("flex flex-col gap-8", className)}>
      <FightHero data={data} />

      <section aria-label="Career comparison">
        <h2 className="font-display text-h3 text-text mb-3">Career Comparison</h2>
        <StatGrid
          caption={`Career stat comparison: ${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`}
          leftLabel={fighterA.fighter.fullName}
          rightLabel={fighterB.fighter.fullName}
          rows={[
            {
              label: "Record (W-L-D)",
              left: recordStr(fighterA.record),
              right: recordStr(fighterB.record),
              favored: favoredSide(fighterA.record.wins, fighterB.record.wins),
            },
            {
              label: "Pre-fight Rating",
              left:
                fighterA.preFightRating === null ? "Unrated" : Math.round(fighterA.preFightRating),
              right:
                fighterB.preFightRating === null ? "Unrated" : Math.round(fighterB.preFightRating),
              favored:
                fighterA.preFightRating !== null && fighterB.preFightRating !== null
                  ? favoredSide(fighterA.preFightRating, fighterB.preFightRating)
                  : "none",
            },
            {
              label: "Sig. Strikes/Fight",
              left: perFightStr(sigA),
              right: perFightStr(sigB),
              favored: favoredSide(sigA, sigB),
            },
            {
              label: "Takedowns/Fight",
              left: perFightStr(tdA),
              right: perFightStr(tdB),
              favored: favoredSide(tdA, tdB),
            },
            {
              label: "Control (s)/Fight",
              left: perFightStr(ctrlA),
              right: perFightStr(ctrlB),
              favored: favoredSide(ctrlA, ctrlB),
            },
            {
              label: "Knockdowns/Fight",
              left: perFightStr(kdA),
              right: perFightStr(kdB),
              favored: favoredSide(kdA, kdB),
            },
          ]}
        />
      </section>
    </article>
  );
}

// ── Loading skeleton ──────────────────────────────────────────────────────────

export function FightPageTemplateSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-8">
      {/* Hero skeleton */}
      <section className="bg-surface flex flex-col gap-4 rounded p-6">
        <span className="bg-surface-2 h-3 w-24 animate-pulse rounded self-start" />
        <div className="flex items-center gap-4">
          <div className="flex flex-1 flex-col items-center gap-2">
            <FighterAvatarSkeleton size={56} />
            <span className="bg-surface-2 h-5 w-28 animate-pulse rounded" />
            <span className="bg-surface-2 h-3 w-16 animate-pulse rounded" />
          </div>
          <span className="bg-surface-2 h-3 w-4 animate-pulse rounded" />
          <div className="flex flex-1 flex-col items-center gap-2">
            <FighterAvatarSkeleton size={56} />
            <span className="bg-surface-2 h-5 w-28 animate-pulse rounded" />
            <span className="bg-surface-2 h-3 w-16 animate-pulse rounded" />
          </div>
        </div>
        <span className="bg-surface-2 h-3 w-40 animate-pulse rounded self-center" />
        <PredictionBarSkeleton variant="large" />
      </section>
      {/* Stats skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-44 animate-pulse rounded" />
        <StatGridSkeleton rows={6} />
      </section>
    </article>
  );
}
