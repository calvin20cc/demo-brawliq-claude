import { cn } from "@/app/lib/utils/cn";

import { FavoredMarker } from "./FavoredMarker";

/**
 * StatRow — single-stat side-by-side row (Story 1.5, UX-DR14).
 *
 * Three columns: left value · centered label · right value. The favored side
 * renders in brand gold at weight-600 AND carries a visually-hidden "(favored)"
 * marker so the signal is not color-only (NFR-A3 / color independence).
 *
 * Pure presentational Server Component (hover is CSS-only).
 */
export type StatRowFavored = "left" | "right" | "none";
export type StatRowVariant = "compact" | "comfortable";

export interface StatRowProps {
  label: string;
  left: string | number;
  right: string | number;
  favored?: StatRowFavored;
  variant?: StatRowVariant;
  className?: string;
}

function Value({ value, isFavored }: { value: string | number; isFavored: boolean }) {
  return (
    <span className={cn("text-stat tabular-nums", isFavored && "text-brand-gold font-semibold")}>
      {value}
      {isFavored && <FavoredMarker />}
    </span>
  );
}

export function StatRow({
  label,
  left,
  right,
  favored = "none",
  variant = "comfortable",
  className,
}: StatRowProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3",
        variant === "compact" ? "py-1.5" : "py-2.5",
        className
      )}
    >
      <Value value={left} isFavored={favored === "left"} />
      <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase">
        {label}
      </span>
      <Value value={right} isFavored={favored === "right"} />
    </div>
  );
}

/** Loading-skeleton variant (Story 1.5 AC#5). Mirrors the three-column layout. */
export function StatRowSkeleton({ variant = "comfortable" }: { variant?: StatRowVariant }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex items-center justify-between gap-3",
        variant === "compact" ? "py-1.5" : "py-2.5"
      )}
    >
      <span className="bg-surface-2 h-4 w-10 animate-pulse rounded" />
      <span className="bg-surface-2 h-3 w-20 animate-pulse rounded" />
      <span className="bg-surface-2 h-4 w-10 animate-pulse rounded" />
    </div>
  );
}
