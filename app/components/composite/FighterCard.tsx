import Link from "next/link";

import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { cn } from "@/app/lib/utils/cn";

/**
 * FighterCard — compact fighter display for directories, search, follows
 * (Story 1.5, UX-DR20). Composes FighterAvatar + name + record + optional key
 * stat. Two variants: `list-row` (horizontal) and `grid-card` (tile). When
 * `href` is given the whole card is a single ≥44px tap target (NFR-A2) wrapped
 * in `next/link`; the global gold focus ring applies (never stripped).
 *
 * Pure presentational Server Component (hover is CSS-only).
 */
export type FighterCardVariant = "list-row" | "grid-card";

export interface FighterCardProps {
  name: string;
  record?: string;
  keyStat?: { label: string; value: string | number };
  avatarSrc?: string;
  variant: FighterCardVariant;
  href?: string;
  className?: string;
}

const wrapperBase: Record<FighterCardVariant, string> = {
  "list-row":
    "bg-surface hover:bg-surface-2 flex min-h-11 items-center gap-3 rounded px-3 py-2 transition-colors",
  "grid-card":
    "bg-surface border-border hover:border-brand-gold flex flex-col items-center gap-2 rounded border p-4 text-center transition-colors",
};

export function FighterCard({
  name,
  record,
  keyStat,
  avatarSrc,
  variant,
  href,
  className,
}: FighterCardProps) {
  const isList = variant === "list-row";
  const wrapperClass = cn(wrapperBase[variant], className);

  const content = (
    <>
      <FighterAvatar src={avatarSrc} name={name} size={isList ? 40 : 56} />
      <div
        className={cn(
          "flex flex-col",
          isList ? "min-w-0" : "w-full min-w-0 items-center text-center"
        )}
      >
        <span
          className={cn(
            "text-text max-w-full truncate",
            isList ? "text-body font-medium" : "font-display text-h3"
          )}
        >
          {name}
        </span>
        {record && <span className="text-text-muted text-body-sm tabular-nums">{record}</span>}
      </div>
      {keyStat && (
        <div className={cn("flex flex-col", isList ? "ml-auto text-right" : "items-center")}>
          <span className="text-text text-stat tabular-nums">{keyStat.value}</span>
          <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase">
            {keyStat.label}
          </span>
        </div>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={wrapperClass}>
        {content}
      </Link>
    );
  }

  return <div className={wrapperClass}>{content}</div>;
}

/** Loading-skeleton variant (Story 1.5 AC#5) for both layouts. */
export function FighterCardSkeleton({ variant }: { variant: FighterCardVariant }) {
  const isList = variant === "list-row";
  return (
    <div aria-hidden="true" className={wrapperBase[variant]}>
      <FighterAvatarSkeleton size={isList ? 40 : 56} />
      <div className={cn("flex flex-col gap-1", isList ? "" : "items-center")}>
        <span className="bg-surface-2 h-4 w-24 animate-pulse rounded" />
        <span className="bg-surface-2 h-3 w-16 animate-pulse rounded" />
      </div>
    </div>
  );
}
