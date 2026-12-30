import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

const { mockSelectQueue, mockInsertCalls, mockDeleteResult } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
  mockInsertCalls: [] as unknown[],
  mockDeleteResult: { current: [] as unknown[] },
}));

vi.mock("server-only", () => ({}));

// Same "queue-of-arrays" chain mock as events.test.ts/fight.test.ts: db.select()/selectDistinct()
// pops the next queued result, in call order.
function makeSelectChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}

function makeInsertChain() {
  const p = Promise.resolve(undefined);
  const chain: Record<string, unknown> = {
    values: vi.fn((v: unknown) => {
      mockInsertCalls.push(v);
      return chain;
    }),
    onConflictDoUpdate: vi.fn((v: unknown) => {
      mockInsertCalls.push(v);
      return chain;
    }),
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}

function makeDeleteChain() {
  const chain: Record<string, unknown> = {
    where: vi.fn(() => chain),
    returning: vi.fn(() => Promise.resolve(mockDeleteResult.current)),
  };
  return chain;
}

vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeSelectChain(mockSelectQueue.shift() ?? [])),
    selectDistinct: vi.fn(() => makeSelectChain(mockSelectQueue.shift() ?? [])),
    insert: vi.fn(() => makeInsertChain()),
    delete: vi.fn(() => makeDeleteChain()),
  },
}));

import {
  divisionExists,
  findFighterInLeague,
  findLeagueBySlug,
  getChampionsDashboard,
  removeDivisionChampion,
  upsertDivisionChampion,
} from "./champions";

const LEAGUE = { id: "l1", slug: "ufc", name: "UFC" };

beforeEach(() => {
  vi.clearAllMocks();
  mockSelectQueue.length = 0;
  mockInsertCalls.length = 0;
  mockDeleteResult.current = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getChampionsDashboard", () => {
  it("pairs each rated (league, weight_class) with its champion, or null if vacant", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [
        { leagueId: "l1", weightClass: "Lightweight" },
        { leagueId: "l1", weightClass: "Heavyweight" },
      ],
      [
        {
          leagueId: "l1",
          weightClass: "Lightweight",
          fighterId: "f1",
          slug: "islam-makhachev",
          fullName: "Islam Makhachev",
        },
      ]
    );

    const result = await getChampionsDashboard();
    expect(result).toEqual({
      ok: true,
      leagues: [
        {
          leagueSlug: "ufc",
          leagueName: "UFC",
          divisions: [
            { weightClass: "Heavyweight", champion: null },
            {
              weightClass: "Lightweight",
              champion: { fighterId: "f1", slug: "islam-makhachev", fullName: "Islam Makhachev" },
            },
          ],
        },
      ],
    });
  });

  it("skips a league with no rated divisions at all", async () => {
    mockSelectQueue.push([LEAGUE], [], []);
    const result = await getChampionsDashboard();
    expect(result).toEqual({ ok: true, leagues: [] });
  });

  it("fails closed when the query throws", async () => {
    const { db } = await import("@/app/lib/db/client");
    vi.mocked(db.select).mockImplementationOnce(() => {
      throw new Error("connection refused");
    });
    const result = await getChampionsDashboard();
    expect(result).toEqual({ ok: false });
  });
});

describe("write-path helpers", () => {
  it("findLeagueBySlug returns null when there's no match", async () => {
    mockSelectQueue.push([]);
    expect(await findLeagueBySlug("not-a-league")).toBeNull();
  });

  it("findLeagueBySlug returns the row when found", async () => {
    mockSelectQueue.push([{ id: "l1" }]);
    expect(await findLeagueBySlug("ufc")).toEqual({ id: "l1" });
  });

  it("divisionExists is true only when fighter_ratings has a matching row", async () => {
    mockSelectQueue.push([]);
    expect(await divisionExists("l1", "Flyweight")).toBe(false);
    mockSelectQueue.push([{ id: "r1" }]);
    expect(await divisionExists("l1", "Lightweight")).toBe(true);
  });

  it("findFighterInLeague returns null when there's no match", async () => {
    mockSelectQueue.push([]);
    expect(await findFighterInLeague("l1", "nobody")).toBeNull();
  });

  it("findFighterInLeague returns the fighter when found", async () => {
    mockSelectQueue.push([{ id: "f1", fullName: "Jon Jones" }]);
    expect(await findFighterInLeague("l1", "jon-jones")).toEqual({
      id: "f1",
      fullName: "Jon Jones",
    });
  });

  it("upsertDivisionChampion inserts with the composite ON CONFLICT target", async () => {
    await upsertDivisionChampion("l1", "Heavyweight", "f1", "admin-1");
    expect(mockInsertCalls).toEqual([
      { leagueId: "l1", weightClass: "Heavyweight", fighterId: "f1", updatedBy: "admin-1" },
      {
        target: expect.any(Array),
        set: { fighterId: "f1", updatedBy: "admin-1" },
      },
    ]);
  });

  it("removeDivisionChampion returns true only when a row was actually deleted", async () => {
    mockDeleteResult.current = [];
    expect(await removeDivisionChampion("l1", "Flyweight")).toBe(false);
    mockDeleteResult.current = [{ id: "c1" }];
    expect(await removeDivisionChampion("l1", "Lightweight")).toBe(true);
  });
});
