import { cn } from "@/app/lib/utils/cn";
import type { RatingHistoryPoint } from "@/app/lib/db/queries/rankings";

/**
 * RatingSparkline — Story 7.3. A compact, non-interactive trend glyph (the classic
 * "sparkline": no axes, no legend, no tooltip — a single plotted number's story is
 * already in the text beside it). Line in the de-emphasis (muted) hue; only the
 * current/final point carries the accent, per the dataviz skill's stat-tile trend spec.
 *
 * Pure presentational Server Component — plain inline SVG, no chart library (there is
 * none anywhere in this codebase; every other visual, e.g. PredictionBar, is hand-built).
 */
export interface RatingSparklineProps {
  points: RatingHistoryPoint[];
  className?: string;
}

const WIDTH = 160;
const HEIGHT = 40;
// Keeps the 2px stroke and the end-dot's own radius + ring from clipping at the viewBox edge.
const PADDING = 4;

export function RatingSparkline({ points, className }: RatingSparklineProps) {
  // A single point has no trend to draw; this never happens for a ranked fighter in
  // practice (MIN_RATED_FIGHTS >= 2 rows), but the guard costs nothing.
  if (points.length < 2) return null;

  const ratings = points.map((p) => p.rating);
  const min = ratings.reduce((a, b) => Math.min(a, b));
  const max = ratings.reduce((a, b) => Math.max(a, b));
  const range = max - min || 1; // a perfectly flat history (min === max) still plots a flat line

  const plotWidth = WIDTH - PADDING * 2;
  const plotHeight = HEIGHT - PADDING * 2;

  const coords = points.map((p, i) => {
    const x = PADDING + (i / (points.length - 1)) * plotWidth;
    const y = PADDING + (1 - (p.rating - min) / range) * plotHeight;
    return { x, y };
  });

  const last = coords[coords.length - 1]!;
  const firstRating = Math.round(points[0]!.rating);
  const lastRating = Math.round(points[points.length - 1]!.rating);
  const trendWord = lastRating > firstRating ? "up" : lastRating < firstRating ? "down" : "flat";
  const label = `Rating history over ${points.length} rated fights, trending ${trendWord}: from ${firstRating} to ${lastRating}`;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={label}
      className={cn("shrink-0", className)}
    >
      <polyline
        points={coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ")}
        fill="none"
        stroke="var(--color-text-muted)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* End-dot: current rating, the one point that carries the accent. A 2px surface
          ring keeps it legible where it crosses the line itself. */}
      <circle
        cx={last.x}
        cy={last.y}
        r={4}
        fill="var(--color-brand-gold)"
        stroke="var(--color-surface)"
        strokeWidth={2}
      />
    </svg>
  );
}

export function RatingSparklineSkeleton() {
  return (
    <span
      aria-hidden="true"
      className="bg-surface-2 block h-10 w-40 animate-pulse rounded"
      style={{ width: WIDTH, height: HEIGHT }}
    />
  );
}
