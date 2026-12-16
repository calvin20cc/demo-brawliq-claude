import "server-only";

import { desc, inArray } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { predictionOutcomes, predictions } from "@/app/lib/db/schema";
import type { Fight } from "@/app/lib/db/types";
import type { PredictionData, PredictionOutcomeData } from "@/app/lib/db/queries/fight";

// Shared batch fetch of the latest prediction per fight and the recorded outcome per COMPLETED
// fight (extracted from events.ts so the event page and the /home view agree on both). Two
// queries total regardless of how many fights — never N+1. NOT cached: callers decide caching.
export interface FightEnrichment {
  predictionByFightId: Map<string, PredictionData>;
  outcomeByFightId: Map<string, PredictionOutcomeData>;
}

export async function loadPredictionsAndOutcomes(
  fightRows: Pick<Fight, "id" | "status">[]
): Promise<FightEnrichment> {
  // inArray(col, []) is not valid SQL — nothing to look up.
  if (fightRows.length === 0) {
    return { predictionByFightId: new Map(), outcomeByFightId: new Map() };
  }
  // A fight can have rows for more than one model_version (UNIQUE is (fight_id, model_version)),
  // so reduce to the latest per fight. Ordered by the DB (generatedAt desc, id desc as a
  // deterministic tiebreak for rows stamped with an identical generatedAt, e.g. a batch
  // backfill) — taking the first row seen per fightId is then always the correct pick.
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

  const predictionByFightId = new Map<string, PredictionData>();
  for (const row of predictionRows) {
    if (!predictionByFightId.has(row.fightId)) {
      predictionByFightId.set(row.fightId, {
        probFighterA: row.probFighterA,
        confident: row.confident,
        oneLine: row.oneLine,
        modelVersion: row.modelVersion,
        calibrationBucket: row.calibrationBucket,
        generatedAt: row.generatedAt,
      });
    }
  }

  // Outcomes for completed fights only (mirrors fight.ts's status gate) — a fight can only have an
  // outcome once its result has landed, and gating here keeps a stale/premature row from ever
  // reaching a non-completed fight's card or a roll-up tally. At most one row per fight (UNIQUE).
  const completedFightIds = fightRows.filter((f) => f.status === "completed").map((f) => f.id);
  const outcomeRows =
    completedFightIds.length > 0
      ? await db
          .select()
          .from(predictionOutcomes)
          .where(inArray(predictionOutcomes.fightId, completedFightIds))
      : [];
  const outcomeByFightId = new Map<string, PredictionOutcomeData>(
    outcomeRows.map((row) => [
      row.fightId,
      { actualWinnerId: row.actualWinnerId, completedAt: row.completedAt },
    ])
  );

  return { predictionByFightId, outcomeByFightId };
}
