import Image from "next/image";

import { cn } from "@/app/lib/utils/cn";

/**
 * FighterAvatar — circular fighter portrait (Story 1.5, UX-DR16).
 *
 * Renders a circular crop (40–56px) with a brand-gold border on hover. When no
 * `src` is given, falls back to the fighter's initials on an elevated surface.
 * Fixed width/height reserve layout space to protect CLS (NFR-P1).
 *
 * Pure presentational Server Component — no `"use client"`, hover is CSS-only.
 */
export type FighterAvatarSize = 40 | 48 | 56;

export interface FighterAvatarProps {
  /** Portrait URL (Supabase Storage CDN in production). Omit to show initials. */
  src?: string;
  /** Fighter full name — used for the accessible name and initials fallback. */
  name: string;
  size?: FighterAvatarSize;
  className?: string;
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0]!.slice(0, 2) : parts[0]![0]! + parts.at(-1)![0]!;
  return letters.toUpperCase();
}

export function FighterAvatar({ src, name, size = 48, className }: FighterAvatarProps) {
  const shared = cn(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
    "border border-transparent transition-colors hover:border-brand-gold",
    className
  );

  if (!src) {
    return (
      <span
        role="img"
        aria-label={name}
        className={cn(shared, "bg-surface-2 text-text-muted font-display")}
        style={{ width: size, height: size }}
      >
        <span aria-hidden="true" className="text-body-sm leading-none">
          {initialsFrom(name)}
        </span>
      </span>
    );
  }

  return (
    <span className={shared} style={{ width: size, height: size }}>
      <Image
        src={src}
        alt={name}
        width={size}
        height={size}
        className="h-full w-full object-cover"
      />
    </span>
  );
}

/** Loading-skeleton variant (Story 1.5 AC#5). Matches the avatar footprint. */
export function FighterAvatarSkeleton({ size = 48 }: { size?: FighterAvatarSize }) {
  return (
    <span
      aria-hidden="true"
      className="bg-surface-2 inline-block shrink-0 animate-pulse rounded-full"
      style={{ width: size, height: size }}
    />
  );
}
