import Link from "next/link";

import { cn } from "@/app/lib/utils/cn";

export type EventCardState = "upcoming" | "this-week" | "past";

export interface EventCardProps {
  name: string;
  slug: string;
  league: string;
  eventDate?: Date | null;
  location?: string | null;
  fightCount?: number;
  mainEventLine?: string;
  className?: string;
}

function deriveEventState(eventDate: Date | null | undefined): EventCardState {
  if (!eventDate) return "upcoming";
  const now = new Date();
  if (eventDate < now) return "past";
  const sevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (eventDate <= sevenDays) return "this-week";
  return "upcoming";
}

function formatEventDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

const stateStyles: Record<EventCardState, string> = {
  upcoming: "border-border",
  "this-week": "border-brand-gold",
  past: "border-border opacity-75",
};

export function EventCard({
  name,
  slug,
  league,
  eventDate,
  location,
  fightCount,
  mainEventLine,
  className,
}: EventCardProps) {
  const state = deriveEventState(eventDate);
  const href = `/${league}/event/${slug}`;

  const kicker = [eventDate ? formatEventDate(eventDate) : null, location]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className={cn(
        "bg-surface border rounded flex flex-col gap-1.5 p-4 transition-colors",
        stateStyles[state],
        className
      )}
    >
      {fightCount != null && (
        <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase self-end">
          {fightCount}-fight card
        </span>
      )}

      <h3 className="font-display text-h3 leading-tight">
        <Link href={href} className="text-text hover:text-brand-gold transition-colors">
          {name}
        </Link>
      </h3>

      {kicker && <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">{kicker}</p>}

      {mainEventLine && <p className="text-text text-body-sm">{mainEventLine}</p>}
    </article>
  );
}

export function EventCardSkeleton() {
  return (
    <article
      aria-hidden="true"
      className="bg-surface border-border border rounded flex flex-col gap-1.5 p-4"
    >
      <span className="bg-surface-2 h-3 w-20 animate-pulse rounded self-end" />
      <span className="bg-surface-2 h-6 w-48 animate-pulse rounded" />
      <span className="bg-surface-2 h-3 w-36 animate-pulse rounded" />
      <span className="bg-surface-2 h-4 w-40 animate-pulse rounded" />
    </article>
  );
}
