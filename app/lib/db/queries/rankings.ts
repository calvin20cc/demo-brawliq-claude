import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, eq, inArray, or, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { fights, leagues } from "@/app/lib/db/schema";

// ── Constants (Story 7.2, Open Question 1) ───────────────────────────────────

// Same "too little data to mean anything" line ml-service/predict_upcoming.py already draws
// ("Fights whose fighters have fewer than 3 prior fights get no prediction, by design") — one
// consistent threshold across the app rather than a second one invented just for rankings.
export const MIN_RATED_FIGHTS = 3;

// ~24 months. Generous enough to keep a fighter coming off a long injury layoff or contract
// dispute (both common in this sport) on the list, while still excluding genuinely retired
// fighters. `fighters.isActive` is a named gate too (AC1), but it is hardcoded `true` for every
// fighter in real data today (verified against the ingest worker) — this window is the gate that
// actually does something.
export const ACTIVITY_WINDOW_DAYS = 730;

// A ranked leaderboard reads naturally with more rows per page than a browsing grid;
// `/[league]/fighter`'s PAGE_SIZE=24 is sized for a multi-column grid, not a single list.
export const PAGE_SIZE = 50;

// ── Exported types ────────────────────────────────────────────────────────────

export interface RankedFighterRecord {
  wins: number;
  losses: number;
  draws: number;
}

export interface RankedFighter {
  /** Absolute position in the full ranking (1-based) — stable across pages. */
  rank: number;
  fighterId: string;
  slug: string;
  fullName: string;
  rating: number;
  record: RankedFighterRecord;
  lastFoughtAt: Date | null;
  /** Weight class of this fighter's most recent *rated* fight; null if undetermined. */
  weightClass: string | null;
}

export interface RankingsFilters {
  /** e.g. "Lightweight" — undefined means every weight class */
  weightClass?: string;
  /** The last-seen `rank` from the previous page (rank-based keyset cursor) */
  cursor?: string;
}

export interface RankingsPage {
  fighters: RankedFighter[];
  /** rank of the last fighter on this page, or null if there is no next page */
  nextCursor: string | null;
  /** distinct weight classes among currently-ranked (active/threshold/window-filtered) fighters */
  weightClasses: string[];
}

// ── Internal row shapes (raw `db.execute` results are snake_case, untyped) ──────

interface RankRow {
  rank: string | number;
  fighter_id: string;
  slug: string;
  full_name: string;
  rating: string | number;
  last_fought_at: Date | string | null;
  weight_class: string | null;
}

function toDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? value : new Date(value);
}

function toNumber(value: string | number): number {
  return typeof value === "number" ? value : Number(value);
}

// ── Sitemap query ─────────────────────────────────────────────────────────────

// One rankings URL per league (never per-fighter — the page's own rank order already
// changes too often for a per-fighter last-modified to mean anything), leagues enumerated
// dynamically via the `leagues` table — same pattern as events.ts's getSitemapEvents(),
// never a hardcoded "ufc".
export async function getSitemapLeagues(): Promise<string[]> {
  "use cache";
  cacheTag("ratings");
  cacheLife("days");

  const rows = await db.select({ slug: leagues.slug }).from(leagues);
  return rows.map((r) => r.slug);
}

// ── Query ─────────────────────────────────────────────────────────────────────

export async function getRankingsPage(
  league: string,
  filters: RankingsFilters
): Promise<RankingsPage | null> {
  "use cache";
  // Either a ratings recompute (ingest/ratings.py, Story 7.1) or a fighter-data ingest
  // (run.py's existing "fighters" purge) invalidates this. No Python change needed for
  // either — both calls already exist.
  cacheTag("ratings", "fighters");
  cacheLife("hours");

  // 1. Resolve league
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.slug, league)).limit(1);
  if (!leagueRow) return null;

  // A malformed/tampered `?cursor=` must never reach the query as NaN (the driver errors
  // binding it as an integer parameter) — fall back to the first page instead of a 500.
  const parsedCursor = filters.cursor !== undefined ? Number(filters.cursor) : 0;
  const cursorRank = Number.isFinite(parsedCursor) && parsedCursor >= 0 ? parsedCursor : 0;
  const weightClassCondition =
    filters.weightClass !== undefined ? sql`and mrwc.weight_class = ${filters.weightClass}` : sql``;

  // Ranked, filtered candidate set, keyset-paginated by absolute rank (also the display value
  // AC1 needs — computing rank via `row_number()` over the full ordering serves double duty as
  // both the cursor and what's shown, rather than a separate (rating, fighterId) tuple cursor).
  // `left join lateral` for the weight-class filter rather than denormalizing it onto
  // fighter_ratings (Open Question 2) — correlated against the (fighter_id, rated_at) index
  // migration 0016 already created, bounded by this league's roster size.
  const rows = (await db.execute(sql`
    select * from (
      select
        fr.fighter_id,
        fr.rating,
        fr.last_fought_at,
        f.slug,
        f.full_name,
        mrwc.weight_class,
        row_number() over (order by fr.rating desc, fr.fighter_id asc) as rank
      from fighter_ratings fr
      inner join fighters f on f.id = fr.fighter_id
      left join lateral (
        select fi.weight_class
        from fighter_rating_history frh
        inner join fights fi on fi.id = frh.fight_id
        where frh.fighter_id = fr.fighter_id
        order by frh.rated_at desc nulls last
        limit 1
      ) mrwc on true
      where fr.league_id = ${leagueRow.id}
        and f.is_active = true
        and fr.rated_fights >= ${MIN_RATED_FIGHTS}
        and fr.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
        ${weightClassCondition}
    ) ranked
    where rank > ${cursorRank}
    order by rank
    limit ${PAGE_SIZE + 1}
  `)) as unknown as RankRow[];

  const hasNextPage = rows.length > PAGE_SIZE;
  const pageRows = hasNextPage ? rows.slice(0, PAGE_SIZE) : rows;
  const nextCursor = hasNextPage ? String(pageRows[pageRows.length - 1]!.rank) : null;

  // 2. Record (W-L-D) for just this page's fighters — never the whole roster, and never N+1.
  //    One batch select (inArray, same precedent as fight.ts/events.ts's batch-resolve queries),
  //    counted in JS. Uses the CORRECTED draw definition from Story 7.1's elo.py (winner_id IS
  //    NULL AND method LIKE 'Decision - %'), not the pre-existing (and, per 7.1's live-data
  //    check, always-false) `method.toLowerCase().includes("draw")` in queries/fighters.ts — see
  //    the story's Open Question 4.
  const fighterIds = pageRows.map((r) => r.fighter_id);
  const recordByFighter = new Map<string, RankedFighterRecord>(
    fighterIds.map((id) => [id, { wins: 0, losses: 0, draws: 0 }])
  );
  if (fighterIds.length > 0) {
    const matchedFights = await db
      .select({
        winnerId: fights.winnerId,
        method: fights.method,
        fighterAId: fights.fighterAId,
        fighterBId: fights.fighterBId,
      })
      .from(fights)
      .where(
        and(
          eq(fights.status, "completed"),
          or(inArray(fights.fighterAId, fighterIds), inArray(fights.fighterBId, fighterIds))
        )
      );

    for (const fight of matchedFights) {
      const isDraw = fight.winnerId === null && (fight.method?.startsWith("Decision - ") ?? false);
      for (const fid of [fight.fighterAId, fight.fighterBId]) {
        const rec = recordByFighter.get(fid);
        if (!rec) continue; // this fight's other side isn't one of our ranked fighters
        if (fight.winnerId === fid) rec.wins += 1;
        else if (fight.winnerId !== null) rec.losses += 1;
        else if (isDraw) rec.draws += 1;
      }
    }
  }

  const fighters: RankedFighter[] = pageRows.map((row) => ({
    rank: toNumber(row.rank),
    fighterId: row.fighter_id,
    slug: row.slug,
    fullName: row.full_name,
    rating: toNumber(row.rating),
    record: recordByFighter.get(row.fighter_id) ?? { wins: 0, losses: 0, draws: 0 },
    lastFoughtAt: toDate(row.last_fought_at),
    weightClass: row.weight_class,
  }));

  // 3. Weight classes for the chip list — scoped to the already-filtered candidate set (active +
  //    threshold + window), independent of any currently-selected weight class, so switching
  //    chips always shows the other classes that still have ranked fighters in them.
  const weightClassRows = (await db.execute(sql`
    select distinct mrwc.weight_class
    from fighter_ratings fr
    inner join fighters f on f.id = fr.fighter_id
    left join lateral (
      select fi.weight_class
      from fighter_rating_history frh
      inner join fights fi on fi.id = frh.fight_id
      where frh.fighter_id = fr.fighter_id
      order by frh.rated_at desc nulls last
      limit 1
    ) mrwc on true
    where fr.league_id = ${leagueRow.id}
      and f.is_active = true
      and fr.rated_fights >= ${MIN_RATED_FIGHTS}
      and fr.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
      and mrwc.weight_class is not null
    order by mrwc.weight_class
  `)) as unknown as { weight_class: string }[];

  return {
    fighters,
    nextCursor,
    weightClasses: weightClassRows.map((r) => r.weight_class),
  };
}
