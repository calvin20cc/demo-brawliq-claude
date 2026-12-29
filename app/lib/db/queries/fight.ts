import "server-only";

import { captureMessage } from "@sentry/nextjs";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/app/lib/db/client";
import {
  events,
  fighters,
  fights,
  leagues,
  modelCalibration,
  predictionOutcomes,
  predictions,
  rounds,
} from "@/app/lib/db/schema";
import type { Event, Fight, Fighter, League } from "@/app/lib/db/types";
import { getPreFightRatings } from "@/app/lib/db/queries/rankings";

// ── Exported types ────────────────────────────────────────────────────────────

export interface FighterRecord {
  wins: number;
  losses: number;
  draws: number;
}

export interface CareerStats {
  sigStrikesLanded: number;
  sigStrikesAttempted: number;
  takedownsLanded: number;
  takedownsAttempted: number;
  controlTimeSeconds: number;
  knockdowns: number;
}

export interface FightPageFighter {
  fighter: Fighter;
  record: FighterRecord;
  careerStats: CareerStats;
  /** Rating immediately before this fight; null = "Unrated" (Story 7.3). */
  preFightRating: number | null;
}

export interface PredictionData {
  probFighterA: number;
  confident: boolean;
  oneLine: string | null;
  modelVersion: string;
  calibrationBucket: string;
  generatedAt: Date;
}

export interface CalibrationData {
  realizedRate: number;
  sampleSize: number;
}

export interface PredictionOutcomeData {
  actualWinnerId: string | null;
  completedAt: Date;
}

export interface FightPageData {
  fight: Fight;
  event: Event;
  league: League;
  fighterA: FightPageFighter;
  fighterB: FightPageFighter;
  prediction: PredictionData | null;
  calibration: CalibrationData | null;
  outcome: PredictionOutcomeData | null;
}

// ── Sitemap queries ───────────────────────────────────────────────────────────

export interface SitemapFightEntry {
  fighterASlug: string;
  fighterBSlug: string;
  eventSlug: string;
  leagueSlug: string;
  updatedAt: Date;
}

export interface SitemapWeightClassEntry {
  weightClass: string;
  leagueSlug: string;
}

export async function getSitemapFights(): Promise<SitemapFightEntry[]> {
  "use cache";
  cacheTag("events");
  cacheLife("days");

  const fa = alias(fighters, "fa");
  const fb = alias(fighters, "fb");

  return db
    .select({
      fighterASlug: fa.slug,
      fighterBSlug: fb.slug,
      eventSlug: events.slug,
      leagueSlug: leagues.slug,
      updatedAt: fights.updatedAt,
    })
    .from(fights)
    .innerJoin(fa, eq(fights.fighterAId, fa.id))
    .innerJoin(fb, eq(fights.fighterBId, fb.id))
    .innerJoin(events, eq(fights.eventId, events.id))
    .innerJoin(leagues, eq(fights.leagueId, leagues.id))
    .orderBy(asc(events.slug), asc(fights.boutOrder));
}

export async function getSitemapWeightClasses(): Promise<SitemapWeightClassEntry[]> {
  "use cache";
  cacheTag("events");
  cacheLife("days");

  const rows = await db
    .selectDistinct({
      weightClass: fights.weightClass,
      leagueSlug: leagues.slug,
    })
    .from(fights)
    .innerJoin(leagues, eq(fights.leagueId, leagues.id))
    .orderBy(asc(leagues.slug), asc(fights.weightClass));

  return rows.filter((r): r is SitemapWeightClassEntry => Boolean(r.weightClass));
}

// ── Query ─────────────────────────────────────────────────────────────────────

// Mirrors ml_service's gender derivation exactly (e.g.
// packages/ml-service/ml_service/training/calibrate.py:166) — weight class is the
// only signal available; there is no gender column on fighters/fights.
export function deriveGenderFromWeightClass(
  weightClass: string | null | undefined
): "men" | "women" {
  return weightClass?.includes("Women's") ? "women" : "men";
}

// Mirrors ml_service's bucket-boundary rule exactly (calibrate.py:187-191):
// [binMin, binMax), except the top bucket (binMax === 1), which is inclusive.
export function isInCalibrationBucket(
  probability: number,
  binMin: number,
  binMax: number
): boolean {
  if (binMax === 1) return probability >= binMin && probability <= binMax;
  return probability >= binMin && probability < binMax;
}

const zeroStats: CareerStats = {
  sigStrikesLanded: 0,
  sigStrikesAttempted: 0,
  takedownsLanded: 0,
  takedownsAttempted: 0,
  controlTimeSeconds: 0,
  knockdowns: 0,
};

export async function getFightPageData(
  leagueSlug: string,
  eventSlug: string,
  matchupSlug: string
): Promise<FightPageData | null> {
  "use cache";
  // "ratings" added for Story 7.3 — the pre-fight rating shown here must be purged by a
  // ratings recompute too, same as the fighter page.
  cacheTag("events", "predictions", "ratings", `fight:${eventSlug}:${matchupSlug}`);
  cacheLife("days");

  // 0. Parse matchupSlug → fighterASlug + fighterBSlug
  // lastIndexOf so a fighter slug that itself contains "-vs-" (e.g. "evan-vs-fight")
  // doesn't corrupt slugA; the separator is always the final "-vs-" token.
  const vsIdx = matchupSlug.lastIndexOf("-vs-");
  if (vsIdx === -1) return null;
  const slugA = matchupSlug.slice(0, vsIdx);
  const slugB = matchupSlug.slice(vsIdx + 4);
  if (!slugA || !slugB) return null;

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, leagueSlug)).limit(1);
  if (!leagueRow) return null;

  // 2. Resolve event (leagueId + slug — unique index on both)
  const [eventRow] = await db
    .select()
    .from(events)
    .where(and(eq(events.leagueId, leagueRow.id), eq(events.slug, eventSlug)))
    .limit(1);
  if (!eventRow) return null;

  // 3. Batch-resolve both fighters by slug (one query via inArray)
  const fighterRows = await db
    .select()
    .from(fighters)
    .where(and(eq(fighters.leagueId, leagueRow.id), inArray(fighters.slug, [slugA, slugB])));
  const fighterARow = fighterRows.find((f) => f.slug === slugA);
  const fighterBRow = fighterRows.find((f) => f.slug === slugB);
  if (!fighterARow || !fighterBRow) return null;

  // 4. Resolve fight (canonical A/B order: slugA = fighter_a_id in DB,
  //    as emitted by the ingest worker and linked from the event page)
  const [fightRow] = await db
    .select()
    .from(fights)
    .where(
      and(
        eq(fights.eventId, eventRow.id),
        eq(fights.fighterAId, fighterARow.id),
        eq(fights.fighterBId, fighterBRow.id)
      )
    )
    .limit(1);
  if (!fightRow) return null;

  // 5. Career stats for BOTH fighters in one query (GROUP BY fighter_id).
  //    Scope by fighterId ONLY — rounds.leagueId can diverge from fight.leagueId
  //    (known schema issue in deferred-work.md).
  const statsRows = await db
    .select({
      fighterId: rounds.fighterId,
      sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
      sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
      takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
      takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
      controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
      knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
    })
    .from(rounds)
    .where(inArray(rounds.fighterId, [fighterARow.id, fighterBRow.id]))
    .groupBy(rounds.fighterId);

  const statsMap = new Map(
    statsRows.map(({ fighterId, ...stats }) => [fighterId, stats as CareerStats])
  );

  // 6. Records for BOTH fighters — one query covering all their completed fights.
  //    Scoped to this league so cross-league records don't contaminate the count.
  const completedFightRows = await db
    .select({
      fighterAId: fights.fighterAId,
      fighterBId: fights.fighterBId,
      winnerId: fights.winnerId,
      method: fights.method,
    })
    .from(fights)
    .where(
      and(
        eq(fights.leagueId, leagueRow.id),
        or(
          inArray(fights.fighterAId, [fighterARow.id, fighterBRow.id]),
          inArray(fights.fighterBId, [fighterARow.id, fighterBRow.id])
        ),
        eq(fights.status, "completed")
      )
    );

  function computeRecord(fid: string): FighterRecord {
    const relevant = completedFightRows.filter((f) => f.fighterAId === fid || f.fighterBId === fid);
    return {
      wins: relevant.filter((f) => f.winnerId === fid).length,
      losses: relevant.filter((f) => f.winnerId !== null && f.winnerId !== fid).length,
      // Draw = winnerId null AND method starts with "Decision - " (the only real shape a draw
      // takes in this data; see queries/rankings.ts's same check).
      draws: relevant.filter(
        (f) => f.winnerId === null && (f.method?.startsWith("Decision - ") ?? false)
      ).length,
    };
  }

  // 7. Latest prediction for this fight (optional — null if ML hasn't run yet)
  const [predictionRow] = await db
    .select()
    .from(predictions)
    .where(eq(predictions.fightId, fightRow.id))
    .orderBy(desc(predictions.generatedAt))
    .limit(1);

  // 7b. Non-fatal telemetry: a scheduled fight with no prediction row is the
  //     DB-observable proxy for "the ML service hasn't produced one" (Story 4.10) —
  //     there is no synchronous web -> ml-service call to fail against directly.
  //     Completed and cancelled fights are both distinct, permanent, expected
  //     no-prediction states (historical/pre-ML-rollout data, or a fight that will
  //     never happen) and must not trigger this.
  if (!predictionRow && fightRow.status === "scheduled") {
    const requestId = crypto.randomUUID();
    try {
      captureMessage("ml_prediction_unavailable", {
        level: "warning",
        tags: { fightId: fightRow.id },
        extra: { requestId, fightStatus: fightRow.status },
      });
    } catch {
      // Telemetry must never break the page render.
    }
  }

  // 8. Calibration row for the matching weight class + gender + probability
  //    bucket (optional). Gender-filtered as of Story 4.8 — without it, a
  //    weight class with both a men's and women's bucket at the same model
  //    version resolves non-deterministically. Bucket-filtered as of this
  //    review round — a weight class has one row per probability bin (10 by
  //    default), so without matching bin_min/bin_max against the actual
  //    predicted probability, an unfiltered LIMIT 1 could return any bucket's
  //    stats. Fetches the (small, ~10-row) candidate set for this
  //    model/weight-class/gender and picks the containing bucket in JS —
  //    same batch-then-reduce shape used elsewhere in this file/events.ts.
  let calibrationRow: typeof modelCalibration.$inferSelect | undefined;
  if (predictionRow && fightRow.weightClass) {
    const calibrationCandidates = await db
      .select()
      .from(modelCalibration)
      .where(
        and(
          eq(modelCalibration.modelVersion, predictionRow.modelVersion),
          eq(modelCalibration.weightClass, fightRow.weightClass),
          eq(modelCalibration.gender, deriveGenderFromWeightClass(fightRow.weightClass))
        )
      );
    calibrationRow = calibrationCandidates.find((row) =>
      isInCalibrationBucket(predictionRow.probFighterA, row.binMin, row.binMax)
    );
  }

  // 9. Recorded outcome (optional — only exists once the webhook has processed
  //    the result). Skipped entirely for non-completed fights.
  let outcomeRow: typeof predictionOutcomes.$inferSelect | undefined;
  if (fightRow.status === "completed") {
    [outcomeRow] = await db
      .select()
      .from(predictionOutcomes)
      .where(eq(predictionOutcomes.fightId, fightRow.id))
      .limit(1);
  }

  // 10. Pre-fight ratings for both fighters (Story 7.3 AC2).
  const preFightRatings = await getPreFightRatings(
    fightRow.id,
    fighterARow.id,
    fighterBRow.id,
    fightRow.weightClass
  );

  return {
    fight: fightRow,
    event: eventRow,
    league: leagueRow,
    fighterA: {
      fighter: fighterARow,
      record: computeRecord(fighterARow.id),
      careerStats: statsMap.get(fighterARow.id) ?? zeroStats,
      preFightRating: preFightRatings.fighterA,
    },
    fighterB: {
      fighter: fighterBRow,
      record: computeRecord(fighterBRow.id),
      careerStats: statsMap.get(fighterBRow.id) ?? zeroStats,
      preFightRating: preFightRatings.fighterB,
    },
    prediction: predictionRow
      ? {
          probFighterA: predictionRow.probFighterA,
          confident: predictionRow.confident,
          oneLine: predictionRow.oneLine,
          modelVersion: predictionRow.modelVersion,
          calibrationBucket: predictionRow.calibrationBucket,
          generatedAt: predictionRow.generatedAt,
        }
      : null,
    calibration: calibrationRow
      ? { realizedRate: calibrationRow.realizedRate, sampleSize: calibrationRow.sampleSize }
      : null,
    outcome: outcomeRow
      ? { actualWinnerId: outcomeRow.actualWinnerId, completedAt: outcomeRow.completedAt }
      : null,
  };
}
