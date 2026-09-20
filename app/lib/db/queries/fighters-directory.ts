import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, gt } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { fighters, fights, leagues } from "@/app/lib/db/schema";
import type { Fighter } from "@/app/lib/db/types";

// ── Exported types ────────────────────────────────────────────────────────────

export interface FighterDirectoryFilters {
  /** e.g. "Lightweight" — undefined means all weight classes */
  weightClass?: string;
  /** "m" = men's divisions; "f" = women's divisions (derived from weight_class name) */
  gender?: "m" | "f";
  /** Maps to fighters.isActive */
  status?: "active" | "retired";
  /** fighters.slug value from the previous page (cursor-based pagination) */
  cursor?: string;
}

export interface FighterDirectoryPage {
  fighters: Fighter[];
  /** slug of the first fighter on the next page, or null if no more pages */
  nextCursor: string | null;
  /** distinct weight classes available for this league (for filter UI) */
  weightClasses: string[];
}

export const PAGE_SIZE = 24;

// ── Query ─────────────────────────────────────────────────────────────────────

export async function getFighterDirectoryPage(
  league: string,
  filters: FighterDirectoryFilters
): Promise<FighterDirectoryPage | null> {
  "use cache";
  // Directory invalidated by the same revalidateTag("fighters") call that Story 1.9
  // wires from the ingest worker — new fighters appear after the next request once
  // the daily ingest completes.
  cacheTag("fighters");
  cacheLife("hours");

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // 2. Build weight class / gender filter as an EXISTS subquery.
  //    Avoids materialising a large ID list into an IN clause (PgBouncer has a
  //    max_message_size limit that a full-league roster can exceed).
  let weightFilterCondition: SQL | null = null;
  if (filters.weightClass || filters.gender) {
    const fightClauses: SQL[] = [
      eq(fights.leagueId, leagueRow.id),
      sql`(${fights.fighterAId} = ${fighters.id} OR ${fights.fighterBId} = ${fighters.id})`,
    ];
    if (filters.weightClass) {
      fightClauses.push(eq(fights.weightClass, filters.weightClass));
    }
    if (filters.gender === "f") {
      fightClauses.push(sql`${fights.weightClass} ILIKE 'Women%'`);
    }
    if (filters.gender === "m") {
      fightClauses.push(sql`${fights.weightClass} NOT ILIKE 'Women%'`);
    }
    weightFilterCondition = sql`EXISTS (SELECT 1 FROM ${fights} WHERE ${and(...fightClauses)})`;
  }

  // 3. Build fighter WHERE conditions
  const conditions: SQL[] = [eq(fighters.leagueId, leagueRow.id)];
  if (filters.status === "active") conditions.push(eq(fighters.isActive, true));
  if (filters.status === "retired") conditions.push(eq(fighters.isActive, false));
  if (filters.cursor) conditions.push(gt(fighters.slug, filters.cursor));
  if (weightFilterCondition !== null) conditions.push(weightFilterCondition);

  // 4. Paginated fetch — one extra row detects whether another page exists
  const rows = await db
    .select()
    .from(fighters)
    .where(and(...conditions))
    .orderBy(asc(fighters.slug))
    .limit(PAGE_SIZE + 1);

  const hasNextPage = rows.length > PAGE_SIZE;
  const pageRows = hasNextPage ? rows.slice(0, PAGE_SIZE) : rows;
  const nextCursor = hasNextPage ? pageRows[pageRows.length - 1].slug : null;

  // 5. Weight classes for filter UI (independent of current filter selection)
  const weightClasses = await fetchWeightClasses(leagueRow.id);

  return { fighters: pageRows, nextCursor, weightClasses };
}

// ── Internal helper ───────────────────────────────────────────────────────────

async function fetchWeightClasses(leagueId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ weightClass: fights.weightClass })
    .from(fights)
    .where(eq(fights.leagueId, leagueId))
    .orderBy(asc(fights.weightClass));
  return rows.map((r) => r.weightClass).filter((wc): wc is string => Boolean(wc));
}
