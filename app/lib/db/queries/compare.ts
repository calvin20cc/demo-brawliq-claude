import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { fighters, fights, leagues, rounds } from "@/app/lib/db/schema";
import { getSituationalStats } from "@/app/lib/db/queries/situational";
import type { CareerStats } from "@/app/lib/db/queries/fighters";
import type { Fighter } from "@/app/lib/db/types";
import type { RoundStat } from "@/app/components/composite/PerRoundTimeline";
import type { SituationalStatsDisplay } from "@/app/components/composite/SituationalSplits";
import type { ComparisonViewStatRow } from "@/app/components/composite/ComparisonView";

// ── Exported types ────────────────────────────────────────────────────────────

export interface ComparisonFighterInfo {
  fighter: Fighter;
  record: { wins: number; losses: number; draws: number };
  careerStats: CareerStats;
  /** Per-round aggregated across all fights (group by roundNumber). */
  roundStats: RoundStat[];
  /** Default unfiltered situational stats. Story 3.7 wires filtered data. */
  situationalStats: SituationalStatsDisplay;
}

export interface ComparisonPageData {
  fighterA: ComparisonFighterInfo;
  fighterB: ComparisonFighterInfo;
}

// ── Pure helper ───────────────────────────────────────────────────────────────

export function buildComparisonRows(
  statsA: CareerStats,
  statsB: CareerStats
): ComparisonViewStatRow[] {
  function favored(a: number, b: number): "left" | "right" | "none" {
    return a > b ? "left" : b > a ? "right" : "none";
  }
  return [
    {
      label: "Sig. Strikes",
      leftValue: statsA.sigStrikesLanded,
      rightValue: statsB.sigStrikesLanded,
      favored: favored(statsA.sigStrikesLanded, statsB.sigStrikesLanded),
      tooltip: "Total significant strikes landed across career.",
    },
    {
      label: "Takedowns",
      leftValue: statsA.takedownsLanded,
      rightValue: statsB.takedownsLanded,
      favored: favored(statsA.takedownsLanded, statsB.takedownsLanded),
    },
    {
      label: "Control (s)",
      leftValue: statsA.controlTimeSeconds,
      rightValue: statsB.controlTimeSeconds,
      favored: favored(statsA.controlTimeSeconds, statsB.controlTimeSeconds),
    },
    {
      label: "Knockdowns",
      leftValue: statsA.knockdowns,
      rightValue: statsB.knockdowns,
      favored: favored(statsA.knockdowns, statsB.knockdowns),
    },
  ];
}

// ── Query ─────────────────────────────────────────────────────────────────────

const ZERO_CAREER: CareerStats = {
  sigStrikesLanded: 0,
  sigStrikesAttempted: 0,
  takedownsLanded: 0,
  takedownsAttempted: 0,
  controlTimeSeconds: 0,
  knockdowns: 0,
};

export async function getComparisonPageData(
  league: string,
  slugA: string,
  slugB: string
): Promise<ComparisonPageData | null> {
  "use cache";
  // Two fine-grained tags so a targeted admin purge (Story 6.3) or ingest
  // revalidation invalidates this page for either fighter.
  cacheTag("fighters", `fighter:${slugA}`, `fighter:${slugB}`);
  cacheLife("days");

  // 1. League lookup
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // 2. Both fighters in parallel
  const [fighterARows, fighterBRows] = await Promise.all([
    db
      .select()
      .from(fighters)
      .where(and(eq(fighters.leagueId, leagueRow.id), eq(fighters.slug, slugA)))
      .limit(1),
    db
      .select()
      .from(fighters)
      .where(and(eq(fighters.leagueId, leagueRow.id), eq(fighters.slug, slugB)))
      .limit(1),
  ]);
  if (!fighterARows.length || !fighterBRows.length) return null;

  const fA = fighterARows[0];
  const fB = fighterBRows[0];

  // 3. All per-fighter data in one Promise.all (6 DB queries + 2 cached function calls)
  const [
    statsRowsA,
    statsRowsB,
    perRoundA,
    perRoundB,
    completedFightsA,
    completedFightsB,
    situationalA,
    situationalB,
  ] = await Promise.all([
    // Career stats A
    db
      .select({
        sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
        sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
        takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
        takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
        controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
        knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
      })
      .from(rounds)
      .where(eq(rounds.fighterId, fA.id)),

    // Career stats B
    db
      .select({
        sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
        sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
        takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
        takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
        controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
        knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
      })
      .from(rounds)
      .where(eq(rounds.fighterId, fB.id)),

    // Per-round aggregated A (keep nullability — PerRoundTimeline handles null via ??)
    db
      .select({
        roundNumber: rounds.roundNumber,
        sigStrikesLanded: sql<number | null>`SUM(${rounds.sigStrikesLanded})`,
        sigStrikesAttempted: sql<number | null>`SUM(${rounds.sigStrikesAttempted})`,
        takedownsLanded: sql<number | null>`SUM(${rounds.takedownsLanded})`,
        knockdowns: sql<number | null>`SUM(${rounds.knockdowns})`,
      })
      .from(rounds)
      .where(eq(rounds.fighterId, fA.id))
      .groupBy(rounds.roundNumber)
      .orderBy(asc(rounds.roundNumber)),

    // Per-round aggregated B
    db
      .select({
        roundNumber: rounds.roundNumber,
        sigStrikesLanded: sql<number | null>`SUM(${rounds.sigStrikesLanded})`,
        sigStrikesAttempted: sql<number | null>`SUM(${rounds.sigStrikesAttempted})`,
        takedownsLanded: sql<number | null>`SUM(${rounds.takedownsLanded})`,
        knockdowns: sql<number | null>`SUM(${rounds.knockdowns})`,
      })
      .from(rounds)
      .where(eq(rounds.fighterId, fB.id))
      .groupBy(rounds.roundNumber)
      .orderBy(asc(rounds.roundNumber)),

    // Completed fights A — mirrors getFighterPageData record logic exactly
    db
      .select({ winnerId: fights.winnerId, method: fights.method })
      .from(fights)
      .where(
        and(
          sql`(${fights.fighterAId} = ${fA.id} OR ${fights.fighterBId} = ${fA.id})`,
          eq(fights.status, "completed")
        )
      ),

    // Completed fights B
    db
      .select({ winnerId: fights.winnerId, method: fights.method })
      .from(fights)
      .where(
        and(
          sql`(${fights.fighterAId} = ${fB.id} OR ${fights.fighterBId} = ${fB.id})`,
          eq(fights.status, "completed")
        )
      ),

    // Situational stats (default unfiltered) — cached independently per fighter ID
    getSituationalStats(fA.id),
    getSituationalStats(fB.id),
  ]);

  // 4. Records — mirrors getFighterPageData logic exactly. Draw = winnerId null AND method
  //    starts with "Decision - " (the only real shape a draw takes in this data; see
  //    queries/rankings.ts's same check).
  const recordA = {
    wins: completedFightsA.filter((f) => f.winnerId === fA.id).length,
    losses: completedFightsA.filter((f) => f.winnerId !== null && f.winnerId !== fA.id).length,
    draws: completedFightsA.filter(
      (f) => f.winnerId === null && (f.method?.startsWith("Decision - ") ?? false)
    ).length,
  };
  const recordB = {
    wins: completedFightsB.filter((f) => f.winnerId === fB.id).length,
    losses: completedFightsB.filter((f) => f.winnerId !== null && f.winnerId !== fB.id).length,
    draws: completedFightsB.filter(
      (f) => f.winnerId === null && (f.method?.startsWith("Decision - ") ?? false)
    ).length,
  };

  // 5. Map SituationalStats → SituationalStatsDisplay (drop fightCount)
  function toDisplay(s: typeof situationalA): SituationalStatsDisplay {
    return {
      sigStrikesLanded: s.sigStrikesLanded,
      sigStrikesAttempted: s.sigStrikesAttempted,
      takedownsLanded: s.takedownsLanded,
      takedownsAttempted: s.takedownsAttempted,
      controlTimeSeconds: s.controlTimeSeconds,
      knockdowns: s.knockdowns,
      sampleSize: s.sampleSize,
    };
  }

  return {
    fighterA: {
      fighter: fA,
      record: recordA,
      careerStats: statsRowsA[0] ?? ZERO_CAREER,
      roundStats: perRoundA,
      situationalStats: toDisplay(situationalA),
    },
    fighterB: {
      fighter: fB,
      record: recordB,
      careerStats: statsRowsB[0] ?? ZERO_CAREER,
      roundStats: perRoundB,
      situationalStats: toDisplay(situationalB),
    },
  };
}
