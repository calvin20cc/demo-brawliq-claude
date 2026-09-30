import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import {
  events,
  fighters,
  fights,
  leagues,
  predictionOutcomes,
  predictions,
} from "@/app/lib/db/schema";
import type { Event, Fight, Fighter, League } from "@/app/lib/db/types";
import type { PredictionData, PredictionOutcomeData } from "@/app/lib/db/queries/fight";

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

  // 5. Batch-fetch predictions for all fights (avoids N+1 — one query for the
  //    whole card). A fight can have rows for more than one model_version
  //    (UNIQUE is (fight_id, model_version)), so reduce to the latest per fight.
  //    Ordered by the DB (generatedAt desc, id desc as a deterministic tiebreak
  //    for rows stamped with an identical generatedAt, e.g. a batch backfill) —
  //    taking the first row seen per fightId is then always the correct pick.
  const predictionRows = await db
    .select()
    .from(predictions)
    .where(
      inArray(
        predictions.fightId,
        fightRows.map((f) => f.id)
      )
    )
    .orderBy(desc(predictions.generatedAt), desc(predictions.id));

  const predictionMap = new Map<string, (typeof predictionRows)[number]>();
  for (const row of predictionRows) {
    if (!predictionMap.has(row.fightId)) {
      predictionMap.set(row.fightId, row);
    }
  }

  // 6. Batch-fetch recorded outcomes for completed fights only (one query for
  //    the whole card, mirroring fight.ts's status gate) — a fight can only
  //    have an outcome once its result has actually landed, and gating here
  //    (not just at render time) keeps a stale/premature row from ever
  //    reaching a non-completed fight's card or the roll-up tally.
  //    At most one row per fight (UNIQUE on fight_id) — no reduction needed.
  const completedFightIds = fightRows.filter((f) => f.status === "completed").map((f) => f.id);
  const outcomeRows =
    completedFightIds.length > 0
      ? await db
          .select()
          .from(predictionOutcomes)
          .where(inArray(predictionOutcomes.fightId, completedFightIds))
      : [];
  const outcomeMap = new Map(outcomeRows.map((row) => [row.fightId, row]));

  // Fights with missing fighter rows are silently skipped (data integrity guard)
  const enrichedFights: EventFight[] = fightRows.flatMap((fight) => {
    const fighterA = fighterMap.get(fight.fighterAId);
    const fighterB = fighterMap.get(fight.fighterBId);
    if (!fighterA || !fighterB) return [];
    const predictionRow = predictionMap.get(fight.id);
    const prediction: PredictionData | null = predictionRow
      ? {
          probFighterA: predictionRow.probFighterA,
          confident: predictionRow.confident,
          oneLine: predictionRow.oneLine,
          modelVersion: predictionRow.modelVersion,
          calibrationBucket: predictionRow.calibrationBucket,
          generatedAt: predictionRow.generatedAt,
        }
      : null;
    const outcomeRow = outcomeMap.get(fight.id);
    const outcome: PredictionOutcomeData | null = outcomeRow
      ? { actualWinnerId: outcomeRow.actualWinnerId, completedAt: outcomeRow.completedAt }
      : null;
    return [{ fight, fighterA, fighterB, prediction, outcome }];
  });

  return { event: eventRow, fights: enrichedFights, league: leagueRow };
}
