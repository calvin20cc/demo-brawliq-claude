// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdminAction: vi.fn(),
  findLeagueBySlug: vi.fn(),
  divisionExists: vi.fn(),
  findFighterInLeague: vi.fn(),
  upsertDivisionChampion: vi.fn(),
  removeDivisionChampion: vi.fn(),
  revalidateTag: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: m.revalidateTag }));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminAction: m.requireAdminAction }));
vi.mock("@/app/lib/db/queries/champions", () => ({
  findLeagueBySlug: m.findLeagueBySlug,
  divisionExists: m.divisionExists,
  findFighterInLeague: m.findFighterInLeague,
  upsertDivisionChampion: m.upsertDivisionChampion,
  removeDivisionChampion: m.removeDivisionChampion,
}));
vi.mock("@/app/lib/db/client", () => ({ db: { insert: m.insert } }));
vi.mock("@/app/lib/db/schema", () => ({ auditLog: {} }));

import {
  CHAMPION_CLEARED_ACTION,
  CHAMPION_SET_ACTION,
  clearDivisionChampion,
  setDivisionChampion,
} from "./adminChampions";

const ADMIN = "123e4567-e89b-12d3-a456-426614174000";
const LEAGUE = { id: "l1" };
const FIGHTER = { id: "f1", fullName: "Jon Jones" };

function formWith(slug: string | null): FormData {
  const fd = new FormData();
  if (slug !== null) fd.set("fighterSlug", slug);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.requireAdminAction.mockResolvedValue({ ok: true, userId: ADMIN });
  m.findLeagueBySlug.mockResolvedValue(LEAGUE);
  m.divisionExists.mockResolvedValue(true);
  m.findFighterInLeague.mockResolvedValue(FIGHTER);
  m.upsertDivisionChampion.mockResolvedValue(undefined);
  m.removeDivisionChampion.mockResolvedValue(true);
  m.values.mockResolvedValue(undefined);
  m.insert.mockReturnValue({ values: m.values });
});

describe("setDivisionChampion", () => {
  it("is forbidden for a non-admin, and nothing is read or written", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(
      setDivisionChampion("ufc", "Lightweight", null, formWith("jon-jones"))
    ).resolves.toEqual({ ok: false, error: "forbidden" });
    expect(m.findLeagueBySlug).not.toHaveBeenCalled();
    expect(m.upsertDivisionChampion).not.toHaveBeenCalled();
  });

  it("refuses an unknown league without writing", async () => {
    m.findLeagueBySlug.mockResolvedValue(null);
    await expect(
      setDivisionChampion("fake-league", "Lightweight", null, formWith("jon-jones"))
    ).resolves.toEqual({ ok: false, error: "invalid-division" });
    expect(m.upsertDivisionChampion).not.toHaveBeenCalled();
  });

  it("refuses a weight class with no rated fighters, even for a real league", async () => {
    m.divisionExists.mockResolvedValue(false);
    await expect(
      setDivisionChampion("ufc", "Not A Real Division", null, formWith("jon-jones"))
    ).resolves.toEqual({ ok: false, error: "invalid-division" });
    expect(m.upsertDivisionChampion).not.toHaveBeenCalled();
  });

  it.each([null, "", "   "])("refuses a blank/missing fighter slug (%j)", async (slug) => {
    await expect(setDivisionChampion("ufc", "Lightweight", null, formWith(slug))).resolves.toEqual({
      ok: false,
      error: "fighter-not-found",
    });
    expect(m.findFighterInLeague).not.toHaveBeenCalled();
  });

  it("refuses a slug that doesn't resolve to a fighter in this league", async () => {
    m.findFighterInLeague.mockResolvedValue(null);
    await expect(
      setDivisionChampion("ufc", "Lightweight", null, formWith("nobody"))
    ).resolves.toEqual({ ok: false, error: "fighter-not-found" });
    expect(m.upsertDivisionChampion).not.toHaveBeenCalled();
  });

  it("upserts, revalidates the ratings tag, and audits on success", async () => {
    await expect(
      setDivisionChampion("ufc", "Lightweight", null, formWith("jon-jones"))
    ).resolves.toEqual({ ok: true, fighterName: "Jon Jones" });
    expect(m.upsertDivisionChampion).toHaveBeenCalledWith("l1", "Lightweight", "f1", ADMIN);
    expect(m.revalidateTag).toHaveBeenCalledWith("ratings", "max");
    expect(m.insert).toHaveBeenCalledTimes(1);
    expect(m.values).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: ADMIN, action: CHAMPION_SET_ACTION })
    );
  });

  it("still returns success if the audit write itself fails", async () => {
    m.values.mockRejectedValue(new Error("db down"));
    await expect(
      setDivisionChampion("ufc", "Lightweight", null, formWith("jon-jones"))
    ).resolves.toEqual({ ok: true, fighterName: "Jon Jones" });
  });
});

describe("clearDivisionChampion", () => {
  it("is forbidden for a non-admin, and nothing is read or written", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(clearDivisionChampion("ufc", "Lightweight")).resolves.toEqual({
      ok: false,
      error: "forbidden",
    });
    expect(m.findLeagueBySlug).not.toHaveBeenCalled();
    expect(m.removeDivisionChampion).not.toHaveBeenCalled();
  });

  it("is a no-op success for an unknown league (already effectively vacant)", async () => {
    m.findLeagueBySlug.mockResolvedValue(null);
    await expect(clearDivisionChampion("fake-league", "Lightweight")).resolves.toEqual({
      ok: true,
    });
    expect(m.removeDivisionChampion).not.toHaveBeenCalled();
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("deletes, revalidates, and audits when a champion was actually set", async () => {
    await expect(clearDivisionChampion("ufc", "Lightweight")).resolves.toEqual({ ok: true });
    expect(m.removeDivisionChampion).toHaveBeenCalledWith("l1", "Lightweight");
    expect(m.revalidateTag).toHaveBeenCalledWith("ratings", "max");
    expect(m.values).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: ADMIN, action: CHAMPION_CLEARED_ACTION })
    );
  });

  it("skips the revalidate/audit for a no-op clear of an already-vacant division", async () => {
    m.removeDivisionChampion.mockResolvedValue(false);
    await expect(clearDivisionChampion("ufc", "Lightweight")).resolves.toEqual({ ok: true });
    expect(m.revalidateTag).not.toHaveBeenCalled();
    expect(m.insert).not.toHaveBeenCalled();
  });
});
