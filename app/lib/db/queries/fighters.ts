import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { events, fighters, fights, leagues, rounds } from "@/app/lib/db/schema";
import type { Fighter, Fight, Round } from "@/app/lib/db/types";
import { getFighterRatingSummary, type FighterRatingSummary } from "@/app/lib/db/queries/rankings";

// ── Exported types ────────────────────────────────────────────────────────────

export interface SitemapFighterEntry {
  slug: string;
  leagueSlug: string;
  updatedAt: Date;
}

export interface CareerStats {
  sigStrikesLanded: number;
  sigStrikesAttempted: number;
  takedownsLanded: number;
  takedownsAttempted: number;
  controlTimeSeconds: number;
  knockdowns: number;
}

export interface RecentFight {
  fight: Fight;
  opponent: Fighter;
  rounds: Round[];
}

export interface FighterPageData {
  fighter: Fighter;
  record: { wins: number; losses: number; draws: number };
  careerStats: CareerStats;
  recentFights: RecentFight[];
  /** null = "Unrated" (Story 7.3) — fewer than MIN_RATED_FIGHTS rated fights. */
  rating: FighterRatingSummary | null;
}

// ── Sitemap query ─────────────────────────────────────────────────────────────

export async function getSitemapFighters(): Promise<SitemapFighterEntry[]> {
  "use cache";
  // Same tag as getFighterPageData — revalidateTag("fighters") from the ingest
  // worker (Story 1.9) invalidates this cached result so new fighters appear
  // in the sitemap within one revalidation cycle.
  cacheTag("fighters");
  cacheLife("days");

  return db
    .select({
      slug: fighters.slug,
      leagueSlug: leagues.slug,
      updatedAt: fighters.updatedAt,
    })
    .from(fighters)
    .innerJoin(leagues, eq(fighters.leagueId, leagues.id))
    .orderBy(asc(fighters.slug));
}

// ── Fighter page query ────────────────────────────────────────────────────────

export async function getFighterPageData(
  league: string,
  slug: string
): Promise<FighterPageData | null> {
  "use cache";
  // Three tags: coarse "fighters" (invalidated by every ingest run via Story 1.9
  // revalidateTag("fighters","max")), fine `fighter:<slug>` (reserved for
  // targeted admin purge in Story 6.3), and "ratings" (Story 7.3 — a ratings
  // recompute must now purge this page too, since it shows current rating/rank).
  cacheTag("fighters", "ratings", `fighter:${slug}`);
  cacheLife("days");

  // 1. Lookup league by slug
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // 2. Lookup fighter by (league_id, slug)
  const [fighterRow] = await db
    .select()
    .from(fighters)
    .where(and(eq(fighters.leagueId, leagueRow.id), eq(fighters.slug, slug)))
    .limit(1);
  if (!fighterRow) return null;

  const fid = fighterRow.id;

  // 3. Record aggregation — completed fights only
  const completedFights = await db
    .select({ winnerId: fights.winnerId, method: fights.method })
    .from(fights)
    .where(
      and(
        sql`(${fights.fighterAId} = ${fid} OR ${fights.fighterBId} = ${fid})`,
        eq(fights.status, "completed")
      )
    );

  const wins = completedFights.filter((f) => f.winnerId === fid).length;
  const losses = completedFights.filter((f) => f.winnerId !== null && f.winnerId !== fid).length;
  // Draw = winnerId null AND method starts with "Decision - " (the only real shape a draw takes
  // in this data; a plain "draw" substring match never fires — see rankings.ts's same check).
  const draws = completedFights.filter(
    (f) => f.winnerId === null && (f.method?.startsWith("Decision - ") ?? false)
  ).length;

  // 4. Career stats — scope by fighter_id ONLY (never by league_id: known
  //    divergence risk documented in deferred-work.md).
  const [statsRow] = await db
    .select({
      sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
      sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
      takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
      takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
      controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
      knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
    })
    .from(rounds)
    .where(eq(rounds.fighterId, fid));

  const careerStats: CareerStats = statsRow ?? {
    sigStrikesLanded: 0,
    sigStrikesAttempted: 0,
    takedownsLanded: 0,
    takedownsAttempted: 0,
    controlTimeSeconds: 0,
    knockdowns: 0,
  };

  // 5. Recent fights: last 5 completed, ordered by event date desc
  const recentFightRows = await db
    .select({ fight: fights })
    .from(fights)
    .innerJoin(events, eq(fights.eventId, events.id))
    .where(
      and(
        sql`(${fights.fighterAId} = ${fid} OR ${fights.fighterBId} = ${fid})`,
        eq(fights.status, "completed")
      )
    )
    .orderBy(desc(events.eventDate))
    .limit(5);

  // 6. For each recent fight: fetch opponent row + this fighter's rounds
  //    N+1 is acceptable at N≤5 (noted as follow-up in story deferred-work)
  const recentFights: RecentFight[] = (
    await Promise.all(
      recentFightRows.map(async ({ fight }) => {
        const opponentId = fight.fighterAId === fid ? fight.fighterBId : fight.fighterAId;

        const [opponent] = await db
          .select()
          .from(fighters)
          .where(eq(fighters.id, opponentId))
          .limit(1);

        const roundRows = await db
          .select()
          .from(rounds)
          .where(and(eq(rounds.fightId, fight.id), eq(rounds.fighterId, fid)))
          .orderBy(rounds.roundNumber);

        if (!opponent) return null;
        return { fight, opponent, rounds: roundRows };
      })
    )
  ).filter((rf): rf is RecentFight => rf !== null);

  // 7. Current rating/rank summary (Story 7.3) — null means "Unrated".
  const rating = await getFighterRatingSummary(leagueRow.id, fid);

  return {
    fighter: fighterRow,
    record: { wins, losses, draws },
    careerStats,
    recentFights,
    rating,
  };
}
