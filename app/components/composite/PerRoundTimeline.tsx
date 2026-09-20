export interface RoundStat {
  roundNumber: number;
  sigStrikesLanded: number | null;
  sigStrikesAttempted: number | null;
  takedownsLanded: number | null;
  knockdowns: number | null;
}

export interface PerRoundTimelineProps {
  rounds: RoundStat[];
  fighterName?: string;
  className?: string;
}

export function PerRoundTimeline({ rounds, fighterName, className }: PerRoundTimelineProps) {
  if (rounds.length === 0) {
    return <p className="text-text-muted text-body-sm">No round data available.</p>;
  }

  const maxAttempted = Math.max(1, ...rounds.map((r) => r.sigStrikesAttempted ?? 0));
  const count = rounds.length;
  const ariaLabel = `Per-round breakdown for ${fighterName ?? "fighter"}: ${count} round${count === 1 ? "" : "s"}`;

  return (
    <div role="img" aria-label={ariaLabel} className={className}>
      <div className="flex flex-col gap-2">
        {rounds.map((r) => {
          const landedPct = Math.min(100, ((r.sigStrikesLanded ?? 0) / maxAttempted) * 100);
          const missedPct = Math.min(
            100 - landedPct,
            (Math.max(0, (r.sigStrikesAttempted ?? 0) - (r.sigStrikesLanded ?? 0)) / maxAttempted) *
              100
          );
          return (
            <div key={r.roundNumber} className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-text-muted uppercase w-6 shrink-0">
                R{r.roundNumber}
              </span>
              <div className="flex-1 flex h-3 rounded overflow-hidden bg-surface-2">
                <div
                  className="bg-brand-gold motion-safe:transition-[width]"
                  style={{ width: `${landedPct}%` }}
                />
                <div
                  className="bg-brand-gold-soft motion-safe:transition-[width]"
                  style={{ width: `${missedPct}%` }}
                />
              </div>
              {(r.knockdowns ?? 0) > 0 && (
                <span className="font-mono text-[10px] text-brand-gold shrink-0">
                  ↓{r.knockdowns}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PerRoundTimelineSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="bg-surface-2 h-3 w-5 motion-safe:animate-pulse rounded" />
          <div className="bg-surface-2 h-3 flex-1 motion-safe:animate-pulse rounded" />
        </div>
      ))}
    </div>
  );
}
