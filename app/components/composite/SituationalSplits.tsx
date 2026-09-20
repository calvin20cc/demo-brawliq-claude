"use client";

import { useEffect, useState } from "react";

import { cn } from "@/app/lib/utils/cn";

import { Button } from "@/app/components/atomic/Button";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";

// Local type mirrors — DO NOT import from app/lib/db/queries/situational.ts (server-only module).
// See Dev Notes in story 3-2 for the boundary explanation.
export type OpponentStance = "orthodox" | "southpaw" | "switch";

export interface SituationalStatsDisplay {
  sigStrikesLanded: number;
  sigStrikesAttempted: number;
  takedownsLanded: number;
  takedownsAttempted: number;
  controlTimeSeconds: number;
  knockdowns: number;
  sampleSize: number;
}

export interface SituationalSplitsProps {
  /** Stats to display in the result panel — passed from parent, not fetched here. */
  stats: SituationalStatsDisplay;
  /** When provided, renders a second stat panel beside the first (two-fighter comparison layout). */
  statsB?: SituationalStatsDisplay;
  /** Header label above the first (or only) stat panel. */
  labelA?: string;
  /** Header label above the second stat panel. Only relevant when statsB is provided. */
  labelB?: string;
  /** Parent sets this to true while re-fetching after a filter change. */
  isLoading?: boolean;
  /** Called with the new active filters when the user changes a chip selection. */
  onFilterChange?: (stance: OpponentStance | null, roundNumber: number | null) => void;
  /** When true, chips render as read-only (aria-disabled + tabIndex=-1, no click). Used by shared-link variant of ComparisonView. */
  disabled?: boolean;
  /** Initial active stance — read from URL search params by the compare page for link-shareability. */
  defaultStance?: OpponentStance | null;
  /** Initial active round — read from URL search params by the compare page for link-shareability. */
  defaultRound?: number | null;
  className?: string;
}

const CHIP_INACTIVE =
  "bg-surface border border-border text-text-muted rounded-full px-3 py-1 text-body-sm hover:border-brand-gold motion-safe:transition-colors cursor-pointer";
const CHIP_ACTIVE =
  "bg-brand-gold text-bg rounded-full px-3 py-1 text-body-sm font-medium cursor-pointer";

const STANCES: { value: OpponentStance; label: string }[] = [
  { value: "orthodox", label: "Orthodox" },
  { value: "southpaw", label: "Southpaw" },
  { value: "switch", label: "Switch" },
];

const ROUND_NUMBERS = [1, 2, 3, 4, 5];

function StatsPanel({ stats, isLoading }: { stats: SituationalStatsDisplay; isLoading: boolean }) {
  if (isLoading) return <StatGridSkeleton rows={4} />;
  if (stats.sampleSize === 0) {
    return <p className="text-text-muted text-body-sm">No data for this filter.</p>;
  }
  return (
    <>
      {stats.sampleSize < 10 && (
        <p className="text-text-muted text-body-sm mb-3">
          Limited data (n={stats.sampleSize}) — results may not reflect full career patterns.
        </p>
      )}
      <StatGrid
        caption="Situational stats"
        leftLabel="Landed"
        rightLabel="Attempted"
        rows={[
          {
            label: "Sig. Strikes",
            left: stats.sigStrikesLanded,
            right: stats.sigStrikesAttempted,
            favored: "none",
          },
          {
            label: "Takedowns",
            left: stats.takedownsLanded,
            right: stats.takedownsAttempted,
            favored: "none",
          },
          {
            label: "Control (s)",
            left: stats.controlTimeSeconds,
            right: "—",
            favored: "none",
          },
          {
            label: "Knockdowns",
            left: stats.knockdowns,
            right: "—",
            favored: "none",
          },
        ]}
      />
    </>
  );
}

export function SituationalSplits({
  stats,
  statsB,
  labelA,
  labelB,
  isLoading = false,
  onFilterChange,
  disabled = false,
  defaultStance = null,
  defaultRound = null,
  className,
}: SituationalSplitsProps) {
  const [activeStance, setActiveStance] = useState<OpponentStance | null>(defaultStance);
  const [activeRound, setActiveRound] = useState<number | null>(defaultRound);

  // Sync chip state when URL-driven props change (e.g. browser back/forward navigation).
  // setState-in-effect is intentional: "uncontrolled with reset" pattern — local
  // interactive state that resets when the external URL source changes.
  useEffect(() => {
    setActiveStance(defaultStance ?? null); // eslint-disable-line react-hooks/set-state-in-effect
    setActiveRound(defaultRound ?? null);
  }, [defaultStance, defaultRound]);

  function handleStanceClick(stance: OpponentStance) {
    const newStance = activeStance === stance ? null : stance;
    setActiveStance(newStance);
    onFilterChange?.(newStance, activeRound);
  }

  function handleRoundClick(round: number) {
    const newRound = activeRound === round ? null : round;
    setActiveRound(newRound);
    onFilterChange?.(activeStance, newRound);
  }

  function handleReset() {
    setActiveStance(null);
    setActiveRound(null);
    onFilterChange?.(null, null);
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-4">
        <div
          role="group"
          aria-label="Filter by opponent stance"
          className={cn("flex flex-wrap gap-2", disabled && "pointer-events-none opacity-60")}
        >
          {STANCES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={activeStance === value}
              aria-disabled={disabled ? true : undefined}
              tabIndex={disabled ? -1 : 0}
              onClick={disabled ? undefined : () => handleStanceClick(value)}
              className={activeStance === value ? CHIP_ACTIVE : CHIP_INACTIVE}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Filter by round"
          className={cn("flex flex-wrap gap-2", disabled && "pointer-events-none opacity-60")}
        >
          {ROUND_NUMBERS.map((round) => (
            <button
              key={round}
              type="button"
              aria-pressed={activeRound === round}
              aria-disabled={disabled ? true : undefined}
              tabIndex={disabled ? -1 : 0}
              onClick={disabled ? undefined : () => handleRoundClick(round)}
              className={activeRound === round ? CHIP_ACTIVE : CHIP_INACTIVE}
            >
              R{round}
            </button>
          ))}
        </div>

        {!disabled && (activeStance !== null || activeRound !== null) && (
          <Button variant="tertiary" onClick={handleReset} className="text-body-sm">
            Reset filters
          </Button>
        )}
      </div>

      <div className="mt-4">
        {statsB ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              {labelA && (
                <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
                  {labelA}
                </h3>
              )}
              <StatsPanel stats={stats} isLoading={isLoading} />
            </div>
            <div className="flex flex-col gap-2">
              {labelB && (
                <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
                  {labelB}
                </h3>
              )}
              <StatsPanel stats={statsB} isLoading={isLoading} />
            </div>
          </div>
        ) : (
          <StatsPanel stats={stats} isLoading={isLoading} />
        )}
      </div>
    </div>
  );
}

export function SituationalSplitsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {[0, 1].map((row) => (
        <div key={row} className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="bg-surface-2 h-8 w-20 motion-safe:animate-pulse rounded-full"
            />
          ))}
        </div>
      ))}
      <StatGridSkeleton rows={4} />
    </div>
  );
}
