import "server-only";

import { and, eq } from "drizzle-orm";

import { describeFailure } from "@/app/lib/account/sanitize";
import { db } from "@/app/lib/db/client";
import { divisionChampions, fighterRatings, fighters, leagues } from "@/app/lib/db/schema";

// Story 7.5, Task 8: the admin champions dashboard. Lists every (league, weight_class) that
// actually has rated fighters (from `fighter_ratings`, not a hardcoded division list), paired
// with its champion from `division_champions` if one is set — "vacant" is simply `champion: null`,
// matching the migration's "no row = vacant" convention (migration 0018, Task 7).
//
// Leagues enumerated dynamically via the `leagues` table (never a hardcoded "ufc"), same
// convention as rankings.ts's getSitemapLeagues().

export interface ChampionDivisionRow {
  weightClass: string;
  champion: { fighterId: string; slug: string; fullName: string } | null;
}

export interface ChampionsLeagueGroup {
  leagueSlug: string;
  leagueName: string;
  divisions: ChampionDivisionRow[];
}

export type ChampionsDashboardResult =
  | { ok: true; leagues: ChampionsLeagueGroup[] }
  | { ok: false };

export async function getChampionsDashboard(): Promise<ChampionsDashboardResult> {
  try {
    const leagueRows = await db.select().from(leagues);

    const divisionRows = await db
      .selectDistinct({
        leagueId: fighterRatings.leagueId,
        weightClass: fighterRatings.weightClass,
      })
      .from(fighterRatings);

    const championRows = await db
      .select({
        leagueId: divisionChampions.leagueId,
        weightClass: divisionChampions.weightClass,
        fighterId: divisionChampions.fighterId,
        slug: fighters.slug,
        fullName: fighters.fullName,
      })
      .from(divisionChampions)
      .innerJoin(fighters, eq(fighters.id, divisionChampions.fighterId));

    const championByKey = new Map<string, { fighterId: string; slug: string; fullName: string }>();
    for (const row of championRows) {
      championByKey.set(`${row.leagueId}|${row.weightClass}`, {
        fighterId: row.fighterId,
        slug: row.slug,
        fullName: row.fullName,
      });
    }

    const divisionsByLeague = new Map<string, ChampionDivisionRow[]>();
    for (const row of divisionRows) {
      const list = divisionsByLeague.get(row.leagueId) ?? [];
      list.push({
        weightClass: row.weightClass,
        champion: championByKey.get(`${row.leagueId}|${row.weightClass}`) ?? null,
      });
      divisionsByLeague.set(row.leagueId, list);
    }

    const leaguesOut: ChampionsLeagueGroup[] = leagueRows
      .map((l) => ({
        leagueSlug: l.slug,
        leagueName: l.name,
        divisions: (divisionsByLeague.get(l.id) ?? []).sort((a, b) =>
          a.weightClass.localeCompare(b.weightClass)
        ),
      }))
      // A league with no rated fighters yet has nothing for an admin to set — skip it rather
      // than show an empty section.
      .filter((g) => g.divisions.length > 0)
      .sort((a, b) => a.leagueSlug.localeCompare(b.leagueSlug));

    return { ok: true, leagues: leaguesOut };
  } catch (err) {
    console.error("[admin] could not load the champions dashboard:", describeFailure(err));
    return { ok: false };
  }
}

// ── Write-path helpers for app/actions/adminChampions.ts ─────────────────────────────────────
// Kept here (not inline in the action) so the action's own test can mock these the same way
// adminIngest.ts's test mocks getIngestDashboard, rather than mocking raw Drizzle chains.

export async function findLeagueBySlug(slug: string): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: leagues.id })
    .from(leagues)
    .where(eq(leagues.slug, slug))
    .limit(1);
  return row ?? null;
}

// `weightClass` is free text (no app-wide enum exists), so "is this a real division" is checked
// against `fighter_ratings` — the same source the dashboard listed it from.
export async function divisionExists(leagueId: string, weightClass: string): Promise<boolean> {
  const [row] = await db
    .select({ id: fighterRatings.id })
    .from(fighterRatings)
    .where(and(eq(fighterRatings.leagueId, leagueId), eq(fighterRatings.weightClass, weightClass)))
    .limit(1);
  return row !== undefined;
}

export async function findFighterInLeague(
  leagueId: string,
  slug: string
): Promise<{ id: string; fullName: string } | null> {
  const [row] = await db
    .select({ id: fighters.id, fullName: fighters.fullName })
    .from(fighters)
    .where(and(eq(fighters.leagueId, leagueId), eq(fighters.slug, slug)))
    .limit(1);
  return row ?? null;
}

// Upsert on the composite unique index migration 0018 created — the only one Postgres will
// accept ON CONFLICT against.
export async function upsertDivisionChampion(
  leagueId: string,
  weightClass: string,
  fighterId: string,
  updatedBy: string
): Promise<void> {
  await db
    .insert(divisionChampions)
    .values({ leagueId, weightClass, fighterId, updatedBy })
    .onConflictDoUpdate({
      target: [divisionChampions.leagueId, divisionChampions.weightClass],
      set: { fighterId, updatedBy },
    });
}

// Returns true iff a row actually existed to delete (so the caller can skip auditing a no-op
// clear of an already-vacant division).
export async function removeDivisionChampion(
  leagueId: string,
  weightClass: string
): Promise<boolean> {
  const deleted = await db
    .delete(divisionChampions)
    .where(
      and(eq(divisionChampions.leagueId, leagueId), eq(divisionChampions.weightClass, weightClass))
    )
    .returning({ id: divisionChampions.id });
  return deleted.length > 0;
}
