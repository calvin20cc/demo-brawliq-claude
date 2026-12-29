import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { fighterRatingHistory, fighterRatings, fights, leagues } from "@/app/lib/db/schema";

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
  /** The division actually ranked (either `filters.weightClass`, or the busiest division when
   *  none was given — Story 7.5 Decision 1 made ratings per-division, so an unfiltered flat list
   *  spanning every division is no longer a single meaningful ordering). Null only when the
   *  league has no eligible fighters in any division. */
  selectedWeightClass: string | null;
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

interface WeightClassCountRow {
  weight_class: string;
  fighter_count: string | number;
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

  // Division populations among currently-eligible (active/threshold/window-filtered) fighters —
  // serves both the chip list (every distinct division, regardless of selection) and, when the
  // caller gave no `filters.weightClass`, picking which division to actually rank (Story 7.5
  // Decision 1: `fighter_ratings` is now one row per (fighter, weight_class), so "rank everyone
  // league-wide on one number" no longer has a single meaning — default to the division with the
  // most eligible fighters, tie-broken alphabetically for determinism). `weight_class` is a
  // direct column post-migration-0017 — no more lateral join to fighter_rating_history/fights.
  const weightClassRows = (await db.execute(sql`
    select fr.weight_class, count(*) as fighter_count
    from fighter_ratings fr
    inner join fighters f on f.id = fr.fighter_id
    where fr.league_id = ${leagueRow.id}
      and f.is_active = true
      and fr.rated_fights >= ${MIN_RATED_FIGHTS}
      and fr.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
    group by fr.weight_class
    order by fr.weight_class
  `)) as unknown as WeightClassCountRow[];

  const weightClasses = weightClassRows.map((r) => r.weight_class);
  const defaultWeightClass = weightClassRows.reduce<WeightClassCountRow | null>(
    (best, row) =>
      best === null || toNumber(row.fighter_count) > toNumber(best.fighter_count) ? row : best,
    null
  )?.weight_class;
  const selectedWeightClass = filters.weightClass ?? defaultWeightClass ?? null;

  if (selectedWeightClass === null) {
    return { fighters: [], nextCursor: null, weightClasses: [], selectedWeightClass: null };
  }

  // Ranked, filtered candidate set, keyset-paginated by absolute rank (also the display value
  // AC1 needs — computing rank via `row_number()` over the full ordering serves double duty as
  // both the cursor and what's shown, rather than a separate (rating, fighterId) tuple cursor).
  // Always scoped to exactly one division (`selectedWeightClass`) — ranking across independently-
  // seeded division pools isn't a meaningful single ordering (Story 7.5 Decision 1).
  const rows = (await db.execute(sql`
    select * from (
      select
        fr.fighter_id,
        fr.rating,
        fr.last_fought_at,
        f.slug,
        f.full_name,
        fr.weight_class,
        row_number() over (order by fr.rating desc, fr.fighter_id asc) as rank
      from fighter_ratings fr
      inner join fighters f on f.id = fr.fighter_id
      where fr.league_id = ${leagueRow.id}
        and f.is_active = true
        and fr.rated_fights >= ${MIN_RATED_FIGHTS}
        and fr.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
        and fr.weight_class = ${selectedWeightClass}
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
  //    counted in JS. Uses the draw definition from Story 7.1's elo.py (winner_id IS NULL AND
  //    method LIKE 'Decision - %') — every other draw-counting call site in this codebase
  //    (queries/fighters.ts, queries/fight.ts, queries/compare.ts,
  //    components/templates/FightPageTemplate.tsx) uses the same predicate now (fixed post-7.3
  //    code review; they previously used an always-false
  //    `method.toLowerCase().includes("draw")` check).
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

  return {
    fighters,
    nextCursor,
    weightClasses,
    selectedWeightClass,
  };
}

// ── Fighter rating summary (Story 7.3) ───────────────────────────────────────

export interface RatingHistoryPoint {
  ratedAt: Date | null;
  rating: number;
}

export interface FighterRatingSummary {
  rating: number;
  ratedFights: number;
  /** Weight class of this fighter's most recent *rated* fight. */
  weightClass: string | null;
  /** 1-based position among eligible fighters league-wide; null = not currently ranked
   *  (meets MIN_RATED_FIGHTS but fails the activity-window/isActive gate, same as getRankingsPage). */
  overallRank: number | null;
  /** 1-based position among eligible fighters in the same weight class; same null meaning. */
  weightClassRank: number | null;
  /** Chronological rating-after-each-fight trajectory, oldest first. */
  history: RatingHistoryPoint[];
}

interface RatingSummaryRow {
  rating: string | number;
  rated_fights: number;
  weight_class: string | null;
  eligible: boolean;
  overall_ahead: string | number;
  weight_class_ahead: string | number;
}

// NOT cached itself (same posture as fight-enrichment.ts's loadPredictionsAndOutcomes): the
// caller — getFighterPageData — already wraps this in its own "use cache" scope; a second,
// independent cache entry here would just be redundant.
//
// Returns null = "Unrated" (Story 7.3 AC1): no fighter_ratings row at all (never had a
// decisive-or-drawn completed fight — see elo.py), or ratedFights below MIN_RATED_FIGHTS (reused
// from Story 7.2, not redeclared). Rank is a COUNT-based lookup (same `rating desc, fighterId
// asc` order getRankingsPage uses), not a full list fetch — O(1) regardless of roster size.
export async function getFighterRatingSummary(
  leagueId: string,
  fighterId: string
): Promise<FighterRatingSummary | null> {
  // `fighter_ratings` is now one row per (fighter, weight_class) (Story 7.5, migration 0017), so
  // a fighter can have several rows — `my_primary` picks each fighter's single most-recently-
  // fought division (same "mrwc" semantic the old lateral join computed, now just the row with
  // the latest `last_fought_at`, no join needed) and is reused both to resolve this fighter's own
  // row and, for `overall_ahead`'s P4P comparison, to dedupe every *other* fighter down to one row
  // each too — otherwise a fighter who has competed in multiple divisions would be counted once
  // per division instead of once. `weight_class_ahead` deliberately does NOT dedupe: it compares
  // against every row actually in this fighter's division, same scope as getRankingsPage.
  const rows = (await db.execute(sql`
    with my_primary as (
      select distinct on (fr.fighter_id)
        fr.fighter_id,
        fr.rating,
        fr.rated_fights,
        fr.weight_class,
        fr.last_fought_at,
        f.is_active
      from fighter_ratings fr
      inner join fighters f on f.id = fr.fighter_id
      where fr.league_id = ${leagueId}
      order by fr.fighter_id, fr.last_fought_at desc nulls last
    ),
    my as (
      select
        fighter_id,
        rating,
        rated_fights,
        weight_class,
        (
          is_active
          and last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
        ) as eligible
      from my_primary
      where fighter_id = ${fighterId}
    )
    select
      my.rating,
      my.rated_fights,
      my.weight_class,
      my.eligible,
      (
        select count(*) from my_primary p2
        where p2.is_active = true
          and p2.rated_fights >= ${MIN_RATED_FIGHTS}
          and p2.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
          and (p2.rating > my.rating or (p2.rating = my.rating and p2.fighter_id < my.fighter_id))
      ) as overall_ahead,
      (
        select count(*) from fighter_ratings fr2
        inner join fighters f2 on f2.id = fr2.fighter_id
        where fr2.league_id = ${leagueId}
          and f2.is_active = true
          and fr2.rated_fights >= ${MIN_RATED_FIGHTS}
          and fr2.last_fought_at >= now() - (${ACTIVITY_WINDOW_DAYS} || ' days')::interval
          and fr2.weight_class = my.weight_class
          and (fr2.rating > my.rating or (fr2.rating = my.rating and fr2.fighter_id < my.fighter_id))
      ) as weight_class_ahead
    from my
  `)) as unknown as RatingSummaryRow[];

  const [row] = rows;
  if (!row || row.rated_fights < MIN_RATED_FIGHTS) return null;

  const historyRows = await db
    .select({ ratedAt: fighterRatingHistory.ratedAt, rating: fighterRatingHistory.ratingAfter })
    .from(fighterRatingHistory)
    .where(eq(fighterRatingHistory.fighterId, fighterId))
    .orderBy(asc(fighterRatingHistory.ratedAt));

  return {
    rating: toNumber(row.rating),
    ratedFights: row.rated_fights,
    weightClass: row.weight_class,
    overallRank: row.eligible ? toNumber(row.overall_ahead) + 1 : null,
    weightClassRank: row.eligible ? toNumber(row.weight_class_ahead) + 1 : null,
    history: historyRows,
  };
}

// ── Pre-fight ratings (Story 7.3 AC2) ────────────────────────────────────────

// NOT cached itself — same reasoning as getFighterRatingSummary; getFightPageData is the "use
// cache" boundary.
//
// null = "Unrated" (same MIN_RATED_FIGHTS gate as getFighterRatingSummary — one consistent
// meaning across the app, see the story's Dev Notes). The fight's own `status` never needs to be
// passed in: a fight that was actually rated (completed, decisive-or-drawn) has a
// fighter_rating_history row keyed on (fightId, fighterId) and that row's `ratingBefore` is used;
// every other case (scheduled, cancelled, or a completed void/no-contest result elo.py never
// rates) has no such row and falls back to the fighter's current fighter_ratings.rating for THIS
// fight's own weight class (Story 7.5 — `fighter_ratings` is now one row per (fighter,
// weight_class), so the fallback must be scoped to the division this fight is actually in; a
// fighter making their debut in a new division before it's rated has no such row yet and
// correctly falls back to null/"Unrated", same as never having a fighter_ratings row at all).
export async function getPreFightRatings(
  fightId: string,
  fighterAId: string,
  fighterBId: string,
  weightClass: string
): Promise<{ fighterA: number | null; fighterB: number | null }> {
  const fighterIds = [fighterAId, fighterBId];

  const [historyRows, currentRows] = await Promise.all([
    db
      .select({
        fighterId: fighterRatingHistory.fighterId,
        ratingBefore: fighterRatingHistory.ratingBefore,
      })
      .from(fighterRatingHistory)
      .where(
        and(
          eq(fighterRatingHistory.fightId, fightId),
          inArray(fighterRatingHistory.fighterId, fighterIds)
        )
      ),
    db
      .select({
        fighterId: fighterRatings.fighterId,
        rating: fighterRatings.rating,
        ratedFights: fighterRatings.ratedFights,
      })
      .from(fighterRatings)
      .where(
        and(
          inArray(fighterRatings.fighterId, fighterIds),
          eq(fighterRatings.weightClass, weightClass)
        )
      ),
  ]);

  const historyByFighter = new Map(historyRows.map((r) => [r.fighterId, r.ratingBefore]));
  const currentByFighter = new Map(currentRows.map((r) => [r.fighterId, r]));

  function resolve(fighterId: string): number | null {
    const current = currentByFighter.get(fighterId);
    if (!current || current.ratedFights < MIN_RATED_FIGHTS) return null;
    return historyByFighter.get(fighterId) ?? current.rating;
  }

  return { fighterA: resolve(fighterAId), fighterB: resolve(fighterBId) };
}
