import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, gt, gte, isNull, lt, or } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { events, leagues } from "@/app/lib/db/schema";
import type { Event } from "@/app/lib/db/types";

// ── Exported types ────────────────────────────────────────────────────────────

export interface EventDirectoryFilters {
  /** slug of the last event on the previous upcoming page */
  upcomingCursor?: string;
  /** slug of the last event on the previous past page */
  pastCursor?: string;
}

export interface EventDirectoryPage {
  upcomingEvents: Event[];
  pastEvents: Event[];
  nextUpcomingCursor: string | null;
  nextPastCursor: string | null;
}

export const PAGE_SIZE = 24;

// ── Query ─────────────────────────────────────────────────────────────────────

export async function getEventDirectoryPage(
  league: string,
  filters: EventDirectoryFilters
): Promise<EventDirectoryPage | null> {
  "use cache";
  // Invalidated by revalidateTag("events") in the ingest worker (Story 1.9).
  cacheTag("events");
  cacheLife("hours");

  const now = new Date();

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // 2. Upcoming events: eventDate IS NULL (TBD) or eventDate >= now, sort ASC
  const upcomingConditions = [
    eq(events.leagueId, leagueRow.id),
    or(isNull(events.eventDate), gte(events.eventDate, now)),
  ];
  if (filters.upcomingCursor) {
    upcomingConditions.push(gt(events.slug, filters.upcomingCursor));
  }
  const upcomingRows = await db
    .select()
    .from(events)
    .where(and(...upcomingConditions))
    .orderBy(asc(events.eventDate), asc(events.slug))
    .limit(PAGE_SIZE + 1);

  const hasMoreUpcoming = upcomingRows.length > PAGE_SIZE;
  const upcomingPage = hasMoreUpcoming ? upcomingRows.slice(0, PAGE_SIZE) : upcomingRows;
  const nextUpcomingCursor = hasMoreUpcoming ? upcomingPage[upcomingPage.length - 1].slug : null;

  // 3. Past events: eventDate < now, sort DESC
  const pastConditions = [eq(events.leagueId, leagueRow.id), lt(events.eventDate, now)];
  if (filters.pastCursor) {
    pastConditions.push(lt(events.slug, filters.pastCursor));
  }
  const pastRows = await db
    .select()
    .from(events)
    .where(and(...pastConditions))
    .orderBy(desc(events.eventDate), desc(events.slug))
    .limit(PAGE_SIZE + 1);

  const hasMorePast = pastRows.length > PAGE_SIZE;
  const pastPage = hasMorePast ? pastRows.slice(0, PAGE_SIZE) : pastRows;
  const nextPastCursor = hasMorePast ? pastPage[pastPage.length - 1].slug : null;

  return {
    upcomingEvents: upcomingPage,
    pastEvents: pastPage,
    nextUpcomingCursor,
    nextPastCursor,
  };
}
