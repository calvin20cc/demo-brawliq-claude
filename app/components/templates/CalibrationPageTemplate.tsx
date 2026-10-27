import { CalibrationLine } from "@/app/components/atomic/CalibrationLine";
import { cn } from "@/app/lib/utils/cn";
import type { CalibrationPageData } from "@/app/lib/db/queries/calibration";

export interface CalibrationPageTemplateProps {
  data: CalibrationPageData;
  league: string;
  className?: string;
}

export function CalibrationPageTemplate({ data, league, className }: CalibrationPageTemplateProps) {
  const { overallCorrect, overallGraded, buckets } = data;

  return (
    <article className={cn("flex flex-col gap-8", className)}>
      <section
        aria-label={`${league.toUpperCase()} prediction accuracy`}
        className="bg-surface flex flex-col gap-2 rounded p-6"
      >
        <h1 className="font-display text-h1 text-text">How BrawlIQ Predictions Have Performed</h1>
        {overallGraded > 0 ? (
          <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">
            BrawlIQ has gone {overallCorrect}/{overallGraded} overall
          </p>
        ) : (
          <p className="text-text-muted text-body">
            BrawlIQ hasn&apos;t graded any predictions yet.
          </p>
        )}
        {overallGraded > 0 && buckets.length === 0 && (
          <p className="text-text-muted text-body">
            No graded predictions have a recorded weight class yet.
          </p>
        )}
      </section>

      {buckets.length > 0 && (
        <ul role="list" className="flex flex-col gap-3">
          {buckets.map((bucket) => (
            <li key={bucket.weightClass}>
              <CalibrationLine
                subset={bucket.weightClass}
                realizedRate={bucket.correct / bucket.graded}
                sampleSize={bucket.graded}
              />
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function CalibrationPageTemplateSkeleton() {
  return (
    <article aria-hidden="true" className="flex flex-col gap-8">
      <section className="bg-surface flex flex-col gap-2 rounded p-6">
        <span className="bg-surface-2 h-10 w-96 animate-pulse rounded" />
        <span className="bg-surface-2 h-3 w-40 animate-pulse rounded" />
      </section>
      <ul role="list" className="flex flex-col gap-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i}>
            <span className="bg-surface-2 block h-3 w-64 animate-pulse rounded" />
          </li>
        ))}
      </ul>
    </article>
  );
}
