import "server-only";

import { eq, inArray } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { getFollowedTargets } from "@/app/lib/db/queries/home";
import { events, fighters, fights, leagues } from "@/app/lib/db/schema";

// Display data for the /follows page (Story 5.6).
//
// NOT `"use cache"` and no cacheTag: the result depends on WHO is asking. The follows read reuses
// getFollowedTargets (withUserContext, ensureUser:false, shared per request via React cache());
// every lookup below is PUBLIC data and uses the module `db` after that callback has returned.
//
// Orphan follows (`follows.target_id` has no FK, so the target row may be gone) are not rendered —
// they are only counted so the page can say so. A fight whose fighter rows are missing is an
// orphan too.

export interface FollowedFighter {
  id: string;
  slug: string;
  fullName: string;
  leagueSlug: string;
}

export interface FollowedEvent {
  id: string;
  slug: string;
  name: string;
  eventDate: Date | null;
  leagueSlug: string;
}

export interface FollowedFight {
  id: string;
  leagueSlug: string;
  eventSlug: string;
  eventName: string;
  fighterA: { name: string; slug: string };
  fighterB: { name: string; slug: string };
}

export interface FollowsList {
  fighters: FollowedFighter[];
  fights: FollowedFight[];
  events: FollowedEvent[];
  /** Follows whose target no longer exists (they still count toward the per-user cap). */
  orphanCount: number;
}

// Keep the user's own ordering (most recently followed first) regardless of DB return order.
function inOrder<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}

export async function getFollowsList(userId: string): Promise<FollowsList> {
  const { fighterIds, fightIds, eventIds } = await getFollowedTargets(userId);

  // inArray(col, []) is not valid SQL — skip the query for an empty id list.
  const fighterRows =
    fighterIds.length > 0
      ? await db
          .select({
            id: fighters.id,
            slug: fighters.slug,
            fullName: fighters.fullName,
            leagueSlug: leagues.slug,
          })
          .from(fighters)
          .innerJoin(leagues, eq(fighters.leagueId, leagues.id))
          .where(inArray(fighters.id, fighterIds))
      : [];

  const eventRows =
    eventIds.length > 0
      ? await db
          .select({
            id: events.id,
            slug: events.slug,
            name: events.name,
            eventDate: events.eventDate,
            leagueSlug: leagues.slug,
          })
          .from(events)
          .innerJoin(leagues, eq(events.leagueId, leagues.id))
          .where(inArray(events.id, eventIds))
      : [];

  const fightRows =
    fightIds.length > 0
      ? await db
          .select({
            id: fights.id,
            fighterAId: fights.fighterAId,
            fighterBId: fights.fighterBId,
            eventSlug: events.slug,
            eventName: events.name,
            leagueSlug: leagues.slug,
          })
          .from(fights)
          .innerJoin(events, eq(fights.eventId, events.id))
          .innerJoin(leagues, eq(events.leagueId, leagues.id))
          .where(inArray(fights.id, fightIds))
      : [];

  // Fighter names for the followed fights (one batch, no N+1).
  const fightFighterIds = [...new Set(fightRows.flatMap((f) => [f.fighterAId, f.fighterBId]))];
  const fightFighterRows =
    fightFighterIds.length > 0
      ? await db
          .select({ id: fighters.id, slug: fighters.slug, fullName: fighters.fullName })
          .from(fighters)
          .where(inArray(fighters.id, fightFighterIds))
      : [];
  const fighterById = new Map(fightFighterRows.map((f) => [f.id, f]));

  const resolvedFights: FollowedFight[] = inOrder(fightIds, fightRows).flatMap((row) => {
    const a = fighterById.get(row.fighterAId);
    const b = fighterById.get(row.fighterBId);
    if (!a || !b) return [];
    return [
      {
        id: row.id,
        leagueSlug: row.leagueSlug,
        eventSlug: row.eventSlug,
        eventName: row.eventName,
        fighterA: { name: a.fullName, slug: a.slug },
        fighterB: { name: b.fullName, slug: b.slug },
      },
    ];
  });

  const resolvedFighters = inOrder(fighterIds, fighterRows);
  const resolvedEvents = inOrder(eventIds, eventRows);

  const total = fighterIds.length + fightIds.length + eventIds.length;
  const resolved = resolvedFighters.length + resolvedFights.length + resolvedEvents.length;

  return {
    fighters: resolvedFighters,
    fights: resolvedFights,
    events: resolvedEvents,
    orphanCount: total - resolved,
  };
}
