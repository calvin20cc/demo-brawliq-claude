// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  results: [] as unknown[],
  selects: 0,
  wheres: [] as unknown[],
  getFollowedTargets: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/queries/home", () => ({ getFollowedTargets: m.getFollowedTargets }));
vi.mock("@/app/lib/db/client", () => {
  // One chainable, thenable builder: awaiting it yields the next queued result.
  const chain: Record<string, unknown> = {};
  for (const name of ["from", "innerJoin"]) chain[name] = () => chain;
  chain.where = (arg: unknown) => {
    m.wheres.push(arg);
    return chain;
  };
  chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    Promise.resolve(m.results.shift() ?? []).then(res, rej);
  return {
    db: {
      select: () => {
        m.selects++;
        return chain;
      },
    },
  };
});

import { getFollowsList } from "./follows-list";

const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as SQL);

const NONE = { fighterIds: [], fightIds: [], eventIds: [] };

beforeEach(() => {
  vi.clearAllMocks();
  m.results = [];
  m.selects = 0;
  m.wheres = [];
});

describe("getFollowsList", () => {
  it("issues NO query when the user follows nothing (inArray([]) guard)", async () => {
    m.getFollowedTargets.mockResolvedValue(NONE);
    await expect(getFollowsList("u1")).resolves.toEqual({
      fighters: [],
      fights: [],
      events: [],
      orphanCount: 0,
    });
    expect(m.selects).toBe(0);
    expect(m.getFollowedTargets).toHaveBeenCalledWith("u1");
  });

  it("only queries the target types the user actually follows, scoped to those ids", async () => {
    m.getFollowedTargets.mockResolvedValue({ ...NONE, eventIds: ["e1"] });
    m.results = [
      [{ id: "e1", slug: "ufc-300", name: "UFC 300", eventDate: null, leagueSlug: "ufc" }],
    ];
    const out = await getFollowsList("u1");
    expect(m.selects).toBe(1);
    const { sql: text, params } = render(m.wheres[0]);
    expect(text).toMatch(/"events"\."id" in/);
    expect(params).toContain("e1");
    expect(out.events).toHaveLength(1);
  });

  it("returns rows in the user's follow order, not DB order", async () => {
    m.getFollowedTargets.mockResolvedValue({ ...NONE, fighterIds: ["f2", "f1"] });
    m.results = [
      [
        { id: "f1", slug: "a", fullName: "A", leagueSlug: "ufc" },
        { id: "f2", slug: "b", fullName: "B", leagueSlug: "ufc" },
      ],
    ];
    const out = await getFollowsList("u1");
    expect(out.fighters.map((f) => f.id)).toEqual(["f2", "f1"]);
  });

  it("counts orphans (deleted targets) instead of rendering or throwing", async () => {
    m.getFollowedTargets.mockResolvedValue({
      fighterIds: ["f1", "gone-fighter"],
      fightIds: ["gone-fight"],
      eventIds: ["gone-event"],
    });
    m.results = [
      [{ id: "f1", slug: "a", fullName: "A", leagueSlug: "ufc" }], // fighters
      [], // events: none exist
      [], // fights: none exist
    ];
    const out = await getFollowsList("u1");
    expect(out.fighters).toHaveLength(1);
    expect(out.fights).toEqual([]);
    expect(out.events).toEqual([]);
    expect(out.orphanCount).toBe(3);
  });

  it("resolves followed fights with both fighter names; a missing fighter makes it an orphan", async () => {
    m.getFollowedTargets.mockResolvedValue({ ...NONE, fightIds: ["x1", "x2"] });
    m.results = [
      [
        {
          id: "x1",
          fighterAId: "a",
          fighterBId: "b",
          eventSlug: "ufc-300",
          eventName: "UFC 300",
          leagueSlug: "ufc",
        },
        {
          id: "x2",
          fighterAId: "a",
          fighterBId: "missing",
          eventSlug: "ufc-301",
          eventName: "UFC 301",
          leagueSlug: "ufc",
        },
      ],
      [
        { id: "a", slug: "alpha", fullName: "Alpha" },
        { id: "b", slug: "bravo", fullName: "Bravo" },
      ],
    ];
    const out = await getFollowsList("u1");
    expect(m.selects).toBe(2); // fights + one batched fighters lookup
    expect(out.fights).toEqual([
      {
        id: "x1",
        leagueSlug: "ufc",
        eventSlug: "ufc-300",
        eventName: "UFC 300",
        fighterA: { name: "Alpha", slug: "alpha" },
        fighterB: { name: "Bravo", slug: "bravo" },
      },
    ]);
    expect(out.orphanCount).toBe(1);
  });

  it("propagates a failed follows read (callers render a calm error line)", async () => {
    m.getFollowedTargets.mockRejectedValue(new Error("db down"));
    await expect(getFollowsList("u1")).rejects.toThrow("db down");
  });
});
