import { cn } from "@/app/lib/utils/cn";

import { FavoredMarker } from "./FavoredMarker";

/**
 * StatGrid — dense paired two-column stat comparison (Story 1.5, UX-DR13).
 *
 * Renders a REAL `<table>` with `<th>` headers (NFR-A2/A3): column headers for
 * the two fighters, a `<th scope="row">` metric label per row, and two value
 * cells. The favored side per row is highlighted in brand gold AND carries a
 * visually-hidden "(favored)" marker so the signal is not color-only. Each row
 * decides its own favored side independently.
 *
 * Pure presentational Server Component (hover is CSS-only).
 */
export type StatGridFavored = "left" | "right" | "none";

export interface StatGridRow {
  label: string;
  left: string | number;
  right: string | number;
  favored?: StatGridFavored;
  /** Reveals additional context via native <details>/<summary> on tap/click (no JS). */
  tooltip?: string;
}

export interface StatGridProps {
  /** Accessible description of the table; rendered as an sr-only `<caption>`. */
  caption: string;
  /** Left column header (e.g. fighter A name). */
  leftLabel: string;
  /** Right column header (e.g. fighter B name). */
  rightLabel: string;
  rows: StatGridRow[];
  className?: string;
}

const cellBase = "border-border border px-3 py-2.5";
const valueBase = "text-stat tabular-nums text-right font-semibold";

function ValueCell({ value, isFavored }: { value: string | number; isFavored: boolean }) {
  return (
    <td className={cn(cellBase, valueBase, isFavored && "text-brand-gold")}>
      {value}
      {isFavored && <FavoredMarker />}
    </td>
  );
}

export function StatGrid({ caption, leftLabel, rightLabel, rows, className }: StatGridProps) {
  return (
    <table className={cn("border-border w-full border-collapse border", className)}>
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className={cn(cellBase, "text-text-muted text-left text-body-sm")}>
            Metric
          </th>
          <th scope="col" className={cn(cellBase, "text-text text-right text-body-sm")}>
            {leftLabel}
          </th>
          <th scope="col" className={cn(cellBase, "text-text text-right text-body-sm")}>
            {rightLabel}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <th
              scope="row"
              className={cn(
                cellBase,
                "text-text-muted text-left font-mono text-[9px] tracking-[0.1em] uppercase"
              )}
            >
              {row.tooltip ? (
                <details className="cursor-pointer">
                  <summary className="list-none [&::-webkit-details-marker]:hidden">
                    {row.label}
                    <span aria-hidden="true" className="ml-1 text-text-muted">
                      ⓘ
                    </span>
                  </summary>
                  <p className="mt-1 font-sans normal-case tracking-normal text-body-sm text-text-muted">
                    {row.tooltip}
                  </p>
                </details>
              ) : (
                row.label
              )}
            </th>
            <ValueCell value={row.left} isFavored={row.favored === "left"} />
            <ValueCell value={row.right} isFavored={row.favored === "right"} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Loading-skeleton variant (Story 1.5 AC#5). Keeps table markup for layout parity. */
export function StatGridSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <table aria-hidden="true" className="border-border w-full border-collapse border">
      <tbody>
        {Array.from({ length: rows }).map((_, i) => (
          <tr key={i}>
            {[0, 1, 2].map((c) => (
              <td key={c} className={cellBase}>
                <span className="bg-surface-2 block h-4 w-full animate-pulse rounded" />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
