import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { events, fighters, fights, leagues } from "@/app/lib/db/schema";
import type { Event, Fight, Fighter, League } from "@/app/lib/db/types";
import type { PredictionData, PredictionOutcomeData } from "@/app/lib/db/queries/fight";
import { loadPredictionsAndOutcomes } from "@/app/lib/db/queries/fight-enrichment";

// ── Exported types ────────────────────────────────────────────────────────────

export interface EventFight {
  fight: Fight;
  fighterA: Fighter;
  fighterB: Fighter;
  prediction: PredictionData | null;
  outcome: PredictionOutcomeData | null;
}

export interface EventPageData {
  event: Event;
  fights: EventFight[];
  league: League;
}

// ── Sitemap query ─────────────────────────────────────────────────────────────

export interface SitemapEventEntry {
  slug: string;
  leagueSlug: string;
  updatedAt: Date;
}

export async function getSitemapEvents(): Promise<SitemapEventEntry[]> {
  "use cache";
  cacheTag("events");
  cacheLife("days");

  return db
    .select({
      slug: events.slug,
      leagueSlug: leagues.slug,
      updatedAt: events.updatedAt,
    })
    .from(events)
    .innerJoin(leagues, eq(events.leagueId, leagues.id))
    .orderBy(asc(events.slug));
}

// ── Query ─────────────────────────────────────────────────────────────────────

export async function getEventPageData(
  league: string,
  slug: string
): Promise<EventPageData | null> {
  "use cache";
  cacheTag("events", "predictions", `event:${slug}`);
  cacheLife("days");

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // 2. Resolve event (league_id + slug — unique index on both)
  const [eventRow] = await db
    .select()
    .from(events)
    .where(and(eq(events.leagueId, leagueRow.id), eq(events.slug, slug)))
    .limit(1);
  if (!eventRow) return null;

  // 3. All fights for this event, main-event first.
  // Postgres default for DESC is NULLS FIRST; explicit NULLS LAST keeps null-boutOrder
  // fights (e.g. unordered prelims) after numbered fights rather than at the top.
  const fightRows = await db
    .select()
    .from(fights)
    .where(eq(fights.eventId, eventRow.id))
    .orderBy(sql`${fights.boutOrder} DESC NULLS LAST`, asc(fights.id));

  if (fightRows.length === 0) {
    return { event: eventRow, fights: [], league: leagueRow };
  }

  // 4. Batch-fetch all fighters referenced (avoids N+1 for 10–15 fights per event)
  const fighterIds = [...new Set(fightRows.flatMap((f) => [f.fighterAId, f.fighterBId]))];
  const fighterRows = await db.select().from(fighters).where(inArray(fighters.id, fighterIds));

  const fighterMap = new Map(fighterRows.map((f) => [f.id, f]));

  // 5–6. Batch-fetch the latest prediction per fight and outcomes for completed fights (shared
  //      with the /home view — see fight-enrichment.ts). Two queries for the whole card.
  const { predictionByFightId, outcomeByFightId } = await loadPredictionsAndOutcomes(fightRows);

  // Fights with missing fighter rows are silently skipped (data integrity guard)
  const enrichedFights: EventFight[] = fightRows.flatMap((fight) => {
    const fighterA = fighterMap.get(fight.fighterAId);
    const fighterB = fighterMap.get(fight.fighterBId);
    if (!fighterA || !fighterB) return [];
    const prediction = predictionByFightId.get(fight.id) ?? null;
    const outcome = outcomeByFightId.get(fight.id) ?? null;
    return [{ fight, fighterA, fighterB, prediction, outcome }];
  });

  return { event: eventRow, fights: enrichedFights, league: leagueRow };
}
