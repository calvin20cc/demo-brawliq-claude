import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { fights, leagues, predictionOutcomes, predictions } from "@/app/lib/db/schema";
import { deriveFavoredWon, isPredictionGraded } from "@/app/lib/utils/deriveFavoredFighter";

// ── Exported types ────────────────────────────────────────────────────────────

export interface CalibrationBucket {
  weightClass: string;
  correct: number;
  graded: number;
}

export interface CalibrationPageData {
  overallCorrect: number;
  overallGraded: number;
  buckets: CalibrationBucket[];
}

// ── Query ─────────────────────────────────────────────────────────────────────

export async function getCalibrationPageData(
  leagueSlug: string
): Promise<CalibrationPageData | null> {
  "use cache";
  cacheTag("events", "predictions");
  cacheLife("days");

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, leagueSlug)).limit(1);
  if (!leagueRow) return null;

  // 2. All completed fights for this league (only completed fights can have a
  //    recorded, gradeable outcome).
  const fightRows = await db
    .select({
      id: fights.id,
      weightClass: fights.weightClass,
      fighterAId: fights.fighterAId,
      fighterBId: fights.fighterBId,
    })
    .from(fights)
    .where(and(eq(fights.leagueId, leagueRow.id), eq(fights.status, "completed")));

  if (fightRows.length === 0) {
    return { overallCorrect: 0, overallGraded: 0, buckets: [] };
  }

  const fightIds = fightRows.map((f) => f.id);

  // 3. Batch-fetch predictions for all fights (mirrors events.ts's established
  //    latest-per-fight reduction — a fight can have rows for more than one
  //    model_version, UNIQUE is (fight_id, model_version)).
  const predictionRows = await db
    .select()
    .from(predictions)
    .where(inArray(predictions.fightId, fightIds))
    .orderBy(desc(predictions.generatedAt), desc(predictions.id));

  const predictionMap = new Map<string, (typeof predictionRows)[number]>();
  for (const row of predictionRows) {
    if (!predictionMap.has(row.fightId)) {
      predictionMap.set(row.fightId, row);
    }
  }

  // 4. Batch-fetch outcomes (all fight IDs are already completed; at most one
  //    row per fight — UNIQUE on fight_id — no reduction needed).
  const outcomeRows = await db
    .select()
    .from(predictionOutcomes)
    .where(inArray(predictionOutcomes.fightId, fightIds));
  const outcomeMap = new Map(outcomeRows.map((row) => [row.fightId, row]));

  // 5. Accumulate overall + per-weight-class correct/graded counts.
  let overallCorrect = 0;
  let overallGraded = 0;
  const bucketMap = new Map<string, { correct: number; graded: number }>();

  for (const fight of fightRows) {
    const prediction = predictionMap.get(fight.id);
    const outcome = outcomeMap.get(fight.id);
    if (!isPredictionGraded(prediction, outcome)) continue;

    const won =
      deriveFavoredWon(
        prediction!.probFighterA,
        fight.fighterAId,
        fight.fighterBId,
        outcome!.actualWinnerId
      ) === true;

    overallGraded += 1;
    if (won) overallCorrect += 1;

    if (fight.weightClass) {
      const bucket = bucketMap.get(fight.weightClass) ?? { correct: 0, graded: 0 };
      bucket.graded += 1;
      if (won) bucket.correct += 1;
      bucketMap.set(fight.weightClass, bucket);
    }
  }

  const buckets: CalibrationBucket[] = [...bucketMap.entries()]
    .map(([weightClass, counts]) => ({ weightClass, ...counts }))
    .sort((a, b) => a.weightClass.localeCompare(b.weightClass));

  return { overallCorrect, overallGraded, buckets };
}
