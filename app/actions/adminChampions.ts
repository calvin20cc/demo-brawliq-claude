"use server";

import { revalidateTag } from "next/cache";
import { z } from "zod";

import { describeFailure } from "@/app/lib/account/sanitize";
import { requireAdminAction } from "@/app/lib/auth/admin";
import { db } from "@/app/lib/db/client";
import {
  divisionExists,
  findFighterInLeague,
  findLeagueBySlug,
  removeDivisionChampion,
  upsertDivisionChampion,
} from "@/app/lib/db/queries/champions";
import { auditLog } from "@/app/lib/db/schema";

// Story 7.5, Task 8: set/clear a division's champion (Decision 4). `league` and `weightClass` are
// bound server-side from the dashboard's own rendered rows (same `.bind(null, ...)` pattern as
// rerunIngestSource/purgeCachePreset), but a Server Action is still a public POST endpoint — both
// are re-validated against real data here, not trusted as-is.

export const CHAMPION_SET_ACTION = "admin.champion.set";
export const CHAMPION_CLEARED_ACTION = "admin.champion.cleared";

export type SetChampionResult =
  | { ok: true; fighterName: string }
  | { ok: false; error: "forbidden" | "invalid-division" | "fighter-not-found" };
export type SetChampionActionState = SetChampionResult | null;

export type ClearChampionResult = { ok: true } | { ok: false; error: "forbidden" };
export type ClearChampionActionState = ClearChampionResult | null;

const fighterSlugSchema = z.string().trim().min(1).max(100);

async function auditChampionChange(
  actorId: string,
  action: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorId,
      actorRole: "admin",
      action,
      targetTable: "division_champions",
      payloadJsonb: payload,
    });
  } catch (err) {
    console.error("[admin] could not write the champion audit row:", describeFailure(err));
  }
}

export async function setDivisionChampion(
  leagueSlug: string,
  weightClass: string,
  _previousState: SetChampionActionState,
  formData: FormData
): Promise<SetChampionResult> {
  void _previousState;

  const admin = await requireAdminAction();
  if (!admin.ok) return { ok: false, error: "forbidden" };

  const leagueRow = await findLeagueBySlug(leagueSlug);
  if (!leagueRow || !(await divisionExists(leagueRow.id, weightClass))) {
    return { ok: false, error: "invalid-division" };
  }

  const parsedSlug = fighterSlugSchema.safeParse(formData.get("fighterSlug"));
  if (!parsedSlug.success) return { ok: false, error: "fighter-not-found" };

  const fighterRow = await findFighterInLeague(leagueRow.id, parsedSlug.data);
  if (!fighterRow) return { ok: false, error: "fighter-not-found" };

  await upsertDivisionChampion(leagueRow.id, weightClass, fighterRow.id, admin.userId);

  // Not yet read by any cached query (Task 9 wires the rankings page to it), but set the
  // invalidation up now rather than leave it as a gap for that task to remember.
  revalidateTag("ratings", "max");

  await auditChampionChange(admin.userId, CHAMPION_SET_ACTION, {
    league: leagueSlug,
    weightClass,
    fighterId: fighterRow.id,
    fighterSlug: parsedSlug.data,
  });

  return { ok: true, fighterName: fighterRow.fullName };
}

export async function clearDivisionChampion(
  leagueSlug: string,
  weightClass: string,
  _previousState?: ClearChampionActionState,
  _formData?: FormData
): Promise<ClearChampionResult> {
  void _previousState;
  void _formData;

  const admin = await requireAdminAction();
  if (!admin.ok) return { ok: false, error: "forbidden" };

  const leagueRow = await findLeagueBySlug(leagueSlug);
  if (!leagueRow) return { ok: true }; // no such league — already vacant, nothing to do

  const deleted = await removeDivisionChampion(leagueRow.id, weightClass);

  if (deleted) {
    revalidateTag("ratings", "max");
    await auditChampionChange(admin.userId, CHAMPION_CLEARED_ACTION, {
      league: leagueSlug,
      weightClass,
    });
  }

  return { ok: true };
}
