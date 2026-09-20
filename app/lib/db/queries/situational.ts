import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/app/lib/db/client";
import { events, fighters, fights, rounds } from "@/app/lib/db/schema";

// ── Exported types ────────────────────────────────────────────────────────────

export type OpponentStance = "orthodox" | "southpaw" | "switch";

export interface SituationalFilters {
  /** Filter rounds where the *opponent* fighter has this stance */
  opponentStance?: OpponentStance;
  /** Filter rounds from fights in this weight class (e.g. "Lightweight") */
  weightClass?: string;
  /** Filter rounds from fights in events on or after this date */
  eraFrom?: Date;
  /** Filter rounds from fights in events on or before this date */
  eraTo?: Date;
  /** Filter to a specific round number (1-based) */
  roundNumber?: number;
}

export interface SituationalStats {
  sigStrikesLanded: number;
  sigStrikesAttempted: number;
  takedownsLanded: number;
  takedownsAttempted: number;
  controlTimeSeconds: number;
  knockdowns: number;
  /** Count of matching rounds — UI uses this to warn on low-data conditions (n < 10) */
  sampleSize: number;
  /** Count of distinct fights contributing to this slice */
  fightCount: number;
}

// ── Query ─────────────────────────────────────────────────────────────────────

const ZERO_STATS: SituationalStats = {
  sigStrikesLanded: 0,
  sigStrikesAttempted: 0,
  takedownsLanded: 0,
  takedownsAttempted: 0,
  controlTimeSeconds: 0,
  knockdowns: 0,
  sampleSize: 0,
  fightCount: 0,
};

export async function getSituationalStats(
  fighterId: string,
  filters: SituationalFilters = {}
): Promise<SituationalStats> {
  "use cache";
  // Invalidated by revalidateTag("fighters") from the ingest worker (Story 1.9).
  // Fine-grained tag mirrors getFighterPageData so an admin purge of one fighter
  // invalidates their career stats AND situational slices in a single call.
  cacheTag("fighters", `fighter:${fighterId}`);
  cacheLife("days");

  // alias mirrors the pattern established in getSitemapFights / getFightPageData.
  const opp = alias(fighters, "opp");

  // Dynamic filter conditions — same SQL[] pattern as fighters-directory.ts.
  const conditions: SQL[] = [eq(rounds.fighterId, fighterId), eq(fights.status, "completed")];

  if (filters.opponentStance) {
    conditions.push(eq(opp.stance, filters.opponentStance));
  }
  if (filters.weightClass) {
    conditions.push(eq(fights.weightClass, filters.weightClass));
  }
  if (filters.eraFrom) {
    conditions.push(sql`${events.eventDate} >= ${filters.eraFrom}`);
  }
  if (filters.eraTo) {
    conditions.push(sql`${events.eventDate} <= ${filters.eraTo}`);
  }
  // !== undefined (not truthiness) so roundNumber=0 is not silently swallowed.
  if (filters.roundNumber !== undefined) {
    conditions.push(eq(rounds.roundNumber, filters.roundNumber));
  }

  const [row] = await db
    .select({
      sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
      sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
      takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
      takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
      controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
      knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
      sampleSize: sql<number>`COUNT(*)::int`,
      fightCount: sql<number>`COUNT(DISTINCT ${rounds.fightId})::int`,
    })
    .from(rounds)
    .innerJoin(fights, eq(rounds.fightId, fights.id))
    .innerJoin(events, eq(fights.eventId, events.id))
    // OR-based join to resolve the opponent without a CASE expression in the ON clause.
    // Mirrors the OR pattern in getFighterPageData (fighters.ts:98).
    .innerJoin(
      opp,
      sql`(${fights.fighterAId} = ${fighterId} AND ${opp.id} = ${fights.fighterBId}) OR (${fights.fighterBId} = ${fighterId} AND ${opp.id} = ${fights.fighterAId})`
    )
    .where(and(...conditions));

  return row ?? ZERO_STATS;
}
