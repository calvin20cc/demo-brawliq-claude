import { cn } from "@/app/lib/utils/cn";
import { deriveFavoredFighter } from "@/app/lib/utils/deriveFavoredFighter";

import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { NoConfidentPick } from "@/app/components/atomic/NoConfidentPick";
import { PredictionBar, PredictionBarSkeleton } from "@/app/components/atomic/PredictionBar";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
import {
  PerRoundTimeline,
  PerRoundTimelineSkeleton,
} from "@/app/components/composite/PerRoundTimeline";
import {
  SituationalSplits,
  SituationalSplitsSkeleton,
} from "@/app/components/composite/SituationalSplits";
import type { RoundStat } from "@/app/components/composite/PerRoundTimeline";
import type {
  OpponentStance,
  SituationalStatsDisplay,
} from "@/app/components/composite/SituationalSplits";

export interface FighterComparisonInfo {
  name: string;
  slug: string;
  avatarSrc?: string;
  /** Display record string e.g. "16-0-0". Passed from parent; not derived here. */
  record?: string;
  rounds: RoundStat[];
  situationalStats: SituationalStatsDisplay;
}

export interface ComparisonViewStatRow {
  label: string;
  leftValue: string | number;
  rightValue: string | number;
  tooltip?: string;
  favored?: "left" | "right" | "none";
}

export interface ComparisonViewPrediction {
  probFighterA: number;
  confidenceLow: number;
  confidenceHigh: number;
  confident: boolean;
}

export interface ComparisonViewProps {
  fighterA: FighterComparisonInfo;
  fighterB: FighterComparisonInfo;
  /** Rows for the paired career-stats StatGrid. */
  comparisonRows: ComparisonViewStatRow[];
  /** null = unavailable (service unreachable, or either fighter has <3 prior
   *  fights) — renders the same "temporarily unavailable" state Story 4.10
   *  uses elsewhere. This is a live call (see app/lib/ml/predictMatchup.ts),
   *  not a cached DB read like every other prediction in this codebase. */
  prediction?: ComparisonViewPrediction | null;
  variant: "shared-link" | "interactive";
  isLoading?: boolean;
  onFilterChange?: (stance: OpponentStance | null, roundNumber: number | null) => void;
  /** Initial active stance chip — read from URL search params by the compare page for link-shareability. */
  defaultStance?: OpponentStance | null;
  /** Initial active round chip — read from URL search params by the compare page for link-shareability. */
  defaultRound?: number | null;
  className?: string;
}

export function ComparisonView({
  fighterA,
  fighterB,
  comparisonRows,
  prediction,
  variant,
  isLoading,
  onFilterChange,
  defaultStance,
  defaultRound,
  className,
}: ComparisonViewProps) {
  const favored =
    prediction !== null && prediction !== undefined
      ? deriveFavoredFighter(prediction.probFighterA, fighterA.name, fighterB.name)
      : null;

  return (
    <article className={cn("flex flex-col gap-8", className)}>
      {/* Fighter header — two-column at md: */}
      <section
        aria-label="Fighter comparison header"
        className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4"
      >
        <div className="flex items-center gap-3">
          <FighterAvatar src={fighterA.avatarSrc} name={fighterA.name} size={56} />
          <div>
            <p className="font-display text-h3 text-text">{fighterA.name}</p>
            {fighterA.record && (
              <p className="text-text-muted text-body-sm tabular-nums">{fighterA.record}</p>
            )}
          </div>
        </div>
        <p className="font-display text-h3 text-text-muted text-center">vs</p>
        <div className="flex items-center gap-3 md:flex-row-reverse">
          <FighterAvatar src={fighterB.avatarSrc} name={fighterB.name} size={56} />
          <div className="md:text-right">
            <p className="font-display text-h3 text-text">{fighterB.name}</p>
            {fighterB.record && (
              <p className="text-text-muted text-body-sm tabular-nums">{fighterB.record}</p>
            )}
          </div>
        </div>
      </section>

      {/* Prediction — live call to ml-service (app/lib/ml/predictMatchup.ts), not a
          cached DB read like every other prediction in this codebase, since any two
          fighters can be compared, not just ones with a real fight between them. */}
      <section aria-label="Fight prediction">
        {prediction === null || prediction === undefined || favored === null ? (
          <NoConfidentPick message="Prediction temporarily unavailable." />
        ) : (
          <div className="flex flex-col gap-2">
            {/* PredictionBar's fill always starts at the left regardless of which
                fighter is favored (it has no notion of "left = fighter A") — this
                label is the only sighted-user-visible way to know which name the
                bar's fill actually refers to; the bar's own aria-label duplicates
                it for screen readers. */}
            {prediction.confident && (
              <p className="text-body-sm text-text text-center">
                <span className="font-medium">{favored.favoredFighterName}</span> favored —{" "}
                <span className="tabular-nums">{Math.round(favored.probability * 100)}%</span>
              </p>
            )}
            <PredictionBar
              variant="large"
              {...favored}
              confidenceLow={prediction.confidenceLow}
              confidenceHigh={prediction.confidenceHigh}
              confident={prediction.confident}
            />
          </div>
        )}
      </section>

      {/* Paired career-stats comparison */}
      <section aria-label="Career statistics comparison" className="flex flex-col gap-3">
        <h2 className="font-display text-h3 text-text">Comparison</h2>
        <StatGrid
          caption={`${fighterA.name} vs ${fighterB.name} career statistics`}
          leftLabel={fighterA.name}
          rightLabel={fighterB.name}
          rows={comparisonRows.map((r) => ({
            label: r.label,
            left: r.leftValue,
            right: r.rightValue,
            favored: r.favored,
            tooltip: r.tooltip,
          }))}
        />
      </section>

      {/* Situational splits — two fighters side-by-side */}
      <section aria-label="Situational statistics" className="flex flex-col gap-3">
        <h2 className="font-display text-h3 text-text">Situational Splits</h2>
        <SituationalSplits
          stats={fighterA.situationalStats}
          statsB={fighterB.situationalStats}
          labelA={fighterA.name}
          labelB={fighterB.name}
          disabled={variant === "shared-link"}
          isLoading={isLoading}
          onFilterChange={onFilterChange}
          defaultStance={defaultStance}
          defaultRound={defaultRound}
        />
      </section>

      {/* Doubled PerRoundTimeline — side-by-side at md: */}
      <section aria-label="Per-round breakdown" className="flex flex-col gap-3">
        <h2 className="font-display text-h3 text-text">Per-Round Breakdown</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-2">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
              {fighterA.name}
            </h3>
            <PerRoundTimeline rounds={fighterA.rounds} fighterName={fighterA.name} />
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
              {fighterB.name}
            </h3>
            <PerRoundTimeline rounds={fighterB.rounds} fighterName={fighterB.name} />
          </div>
        </div>
      </section>
    </article>
  );
}

export function ComparisonViewSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-8">
      {/* Header skeleton */}
      <section className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="flex items-center gap-3">
          <FighterAvatarSkeleton size={56} />
          <div className="flex flex-col gap-2">
            <span className="bg-surface-2 h-6 w-36 motion-safe:animate-pulse rounded" />
            <span className="bg-surface-2 h-4 w-16 motion-safe:animate-pulse rounded" />
          </div>
        </div>
        <span className="bg-surface-2 h-6 w-8 motion-safe:animate-pulse rounded mx-auto" />
        <div className="flex items-center gap-3 md:flex-row-reverse">
          <FighterAvatarSkeleton size={56} />
          <div className="flex flex-col gap-2 md:items-end">
            <span className="bg-surface-2 h-6 w-36 motion-safe:animate-pulse rounded" />
            <span className="bg-surface-2 h-4 w-16 motion-safe:animate-pulse rounded" />
          </div>
        </div>
      </section>
      {/* Prediction skeleton */}
      <PredictionBarSkeleton variant="large" />
      {/* Stats skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-32 motion-safe:animate-pulse rounded" />
        <StatGridSkeleton rows={4} />
      </section>
      {/* Situational splits skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-40 motion-safe:animate-pulse rounded" />
        <SituationalSplitsSkeleton />
      </section>
      {/* Per-round timeline skeleton */}
      <section className="flex flex-col gap-3">
        <span className="bg-surface-2 h-6 w-44 motion-safe:animate-pulse rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PerRoundTimelineSkeleton />
          <PerRoundTimelineSkeleton />
        </div>
      </section>
    </article>
  );
}
