import "server-only";

import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { loadPredictionsAndOutcomes } from "@/app/lib/db/queries/fight-enrichment";
import type { EventFight } from "@/app/lib/db/queries/events";
import { events, fighters, fights, follows, leagues } from "@/app/lib/db/schema";
import type { Event } from "@/app/lib/db/types";
import { withUserContext } from "@/app/lib/db/with-user-context";

// Queries for the authenticated /home view (Story 5.5).
//
// NOT `"use cache"` and no cacheTag: every result depends on WHO is asking, so it must never enter
// a cached function (it would leak one user's follows to everyone or fragment the cache).
//
// RLS boundary: the follows read goes through withUserContext (read-only → ensureUser:false). The
// fight/fighter/event/prediction reads are public data and use the module `db` AFTER that callback
// has returned — never inside it.

export const UPCOMING_LIMIT = 20;
export const RESULTS_LIMIT = 10;
export const EVENTS_LIMIT = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS; // same window EventCard's "this-week" state uses
export const RECENT_RESULTS_WINDOW_DAYS = 90;

// Events are stored as a single instant (often midnight UTC), so `eventDate >= now` would hide an
// event the moment it starts. "Upcoming" therefore means "on or after the start of today (UTC)".
function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export interface FollowedTargets {
  fighterIds: string[];
  fightIds: string[];
  eventIds: string[];
}

export interface HomeFight extends EventFight {
  event: Event;
  leagueSlug: string;
}

export interface HomeEvent {
  event: Event;
  leagueSlug: string;
}

// One read of the caller's follows, shared by the three sections within a request (React cache()).
export const getFollowedTargets = cache(async (userId: string): Promise<FollowedTargets> => {
  const rows = await withUserContext(
    userId,
    (tx) =>
      tx
        .select({ targetType: follows.targetType, targetId: follows.targetId })
        .from(follows)
        .where(eq(follows.userId, userId))
        .orderBy(desc(follows.createdAt)),
    { ensureUser: false }
  );

  const targets: FollowedTargets = { fighterIds: [], fightIds: [], eventIds: [] };
  for (const row of rows) {
    if (row.targetType === "fighter") targets.fighterIds.push(row.targetId);
    else if (row.targetType === "fight") targets.fightIds.push(row.targetId);
    else if (row.targetType === "event") targets.eventIds.push(row.targetId);
  }
  return targets;
});

export function countFollowedTargets(t: FollowedTargets): number {
  return t.fighterIds.length + t.fightIds.length + t.eventIds.length;
}

// Whether /home has anything to personalise bouts with. Event-only (or orphan-only) followers get
// the warm empty state: followed events alone would render near-empty bout sections.
export function hasFollowedParticipants(t: FollowedTargets): boolean {
  return t.fighterIds.length + t.fightIds.length > 0;
}

// "Involves a followed fighter, or is itself a followed fight". Returns undefined when the user
// follows neither (callers must then skip the query — `inArray(col, [])` is not valid SQL).
function participantCondition(t: FollowedTargets): SQL | undefined {
  const parts: SQL[] = [];
  if (t.fighterIds.length > 0) {
    parts.push(inArray(fights.fighterAId, t.fighterIds), inArray(fights.fighterBId, t.fighterIds));
  }
  if (t.fightIds.length > 0) parts.push(inArray(fights.id, t.fightIds));
  return parts.length > 0 ? or(...parts) : undefined;
}

type FightRow = { fight: typeof fights.$inferSelect; event: Event; leagueSlug: string };

// Batch-fetch fighters + predictions + outcomes for a page of fights (no N+1). A fight whose
// fighter rows are missing is skipped (same integrity guard as events.ts).
async function enrichFights(rows: FightRow[]): Promise<HomeFight[]> {
  if (rows.length === 0) return [];

  const fighterIds = [...new Set(rows.flatMap((r) => [r.fight.fighterAId, r.fight.fighterBId]))];
  const fighterRows = await db.select().from(fighters).where(inArray(fighters.id, fighterIds));
  const fighterMap = new Map(fighterRows.map((f) => [f.id, f]));

  const { predictionByFightId, outcomeByFightId } = await loadPredictionsAndOutcomes(
    rows.map((r) => r.fight)
  );

  return rows.flatMap(({ fight, event, leagueSlug }) => {
    const fighterA = fighterMap.get(fight.fighterAId);
    const fighterB = fighterMap.get(fight.fighterBId);
    if (!fighterA || !fighterB) return [];
    return [
      {
        fight,
        fighterA,
        fighterB,
        prediction: predictionByFightId.get(fight.id) ?? null,
        outcome: outcomeByFightId.get(fight.id) ?? null,
        event,
        leagueSlug,
      },
    ];
  });
}

// (1) Scheduled bouts involving a followed fighter (or a followed fight), soonest first.
export async function getUpcomingBouts(targets: FollowedTargets): Promise<HomeFight[]> {
  const participant = participantCondition(targets);
  if (!participant) return [];

  const today = startOfUtcDay(new Date());
  const rows = await db
    .select({ fight: fights, event: events, leagueSlug: leagues.slug })
    .from(fights)
    .innerJoin(events, eq(fights.eventId, events.id))
    .innerJoin(leagues, eq(events.leagueId, leagues.id))
    .where(
      and(
        eq(fights.status, "scheduled"),
        // TBD date, or today (UTC) onward — so a bout stays visible on event day.
        or(isNull(events.eventDate), gte(events.eventDate, today)),
        participant
      )
    )
    .orderBy(
      sql`${events.eventDate} ASC NULLS LAST`,
      sql`${fights.boutOrder} DESC NULLS LAST`,
      asc(fights.id)
    )
    .limit(UPCOMING_LIMIT);

  return enrichFights(rows);
}

// (2) Completed bouts involving a followed fighter (or a followed fight), most recent first.
export async function getRecentResults(targets: FollowedTargets): Promise<HomeFight[]> {
  const participant = participantCondition(targets);
  if (!participant) return [];

  const rows = await db
    .select({ fight: fights, event: events, leagueSlug: leagues.slug })
    .from(fights)
    .innerJoin(events, eq(fights.eventId, events.id))
    .innerJoin(leagues, eq(events.leagueId, leagues.id))
    .where(
      and(
        eq(fights.status, "completed"),
        gte(events.eventDate, new Date(Date.now() - RECENT_RESULTS_WINDOW_DAYS * DAY_MS)),
        participant
      )
    )
    .orderBy(
      sql`${events.eventDate} DESC NULLS LAST`,
      sql`${fights.boutOrder} DESC NULLS LAST`,
      desc(fights.id)
    )
    .limit(RESULTS_LIMIT);

  return enrichFights(rows);
}

// (3) Events in the next 7 days, plus any followed event that hasn't happened yet.
export async function getThisWeekEvents(targets: FollowedTargets): Promise<HomeEvent[]> {
  const today = startOfUtcDay(new Date());
  const weekEnd = new Date(today.getTime() + WEEK_MS);

  const thisWeek = and(gte(events.eventDate, today), lte(events.eventDate, weekEnd));
  const followedUpcoming =
    targets.eventIds.length > 0
      ? and(
          inArray(events.id, targets.eventIds),
          or(isNull(events.eventDate), gte(events.eventDate, today))
        )
      : undefined;
  // Followed events sort first so the limit can never push them out behind generic events.
  const followedFirst =
    targets.eventIds.length > 0
      ? sql`CASE WHEN ${inArray(events.id, targets.eventIds)} THEN 0 ELSE 1 END`
      : sql`0`;

  return db
    .select({ event: events, leagueSlug: leagues.slug })
    .from(events)
    .innerJoin(leagues, eq(events.leagueId, leagues.id))
    .where(followedUpcoming ? or(thisWeek, followedUpcoming) : thisWeek)
    .orderBy(followedFirst, sql`${events.eventDate} ASC NULLS LAST`, asc(events.slug))
    .limit(EVENTS_LIMIT);
}
