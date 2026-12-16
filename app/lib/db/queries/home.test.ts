// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  results: [] as unknown[],
  selects: 0,
  wheres: [] as unknown[],
  limits: [] as number[],
  orders: [] as unknown[][],
  withUserContext: vi.fn(),
  loadPredictionsAndOutcomes: vi.fn(),
}));

vi.mock("server-only", () => ({}));
// React's cache() is a no-op outside a request; pass the function through.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <T>(f: T) => f,
}));
vi.mock("@/app/lib/db/with-user-context", () => ({ withUserContext: m.withUserContext }));
vi.mock("@/app/lib/db/queries/fight-enrichment", () => ({
  loadPredictionsAndOutcomes: m.loadPredictionsAndOutcomes,
}));
vi.mock("@/app/lib/db/client", () => {
  // One chainable, thenable builder: every call returns it; awaiting it yields the next queued result.
  const chain: Record<string, unknown> = {};
  for (const name of ["from", "innerJoin"]) chain[name] = () => chain;
  chain.orderBy = (...args: unknown[]) => {
    m.orders.push(args);
    return chain;
  };
  chain.where = (arg: unknown) => {
    m.wheres.push(arg);
    return chain;
  };
  chain.limit = (n: number) => {
    m.limits.push(n);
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

import {
  EVENTS_LIMIT,
  RESULTS_LIMIT,
  UPCOMING_LIMIT,
  countFollowedTargets,
  getFollowedTargets,
  getRecentResults,
  getThisWeekEvents,
  getUpcomingBouts,
  hasFollowedParticipants,
  RECENT_RESULTS_WINDOW_DAYS,
  type FollowedTargets,
} from "./home";

const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as SQL);

const NONE: FollowedTargets = { fighterIds: [], fightIds: [], eventIds: [] };
const FIGHTER = "11111111-1111-4111-8111-111111111111";
const FIGHT = "22222222-2222-4222-8222-222222222222";
const EVENT = "33333333-3333-4333-8333-333333333333";

const fighterRow = (id: string, slug: string) => ({ id, slug, fullName: slug });
const fightRow = (over: Record<string, unknown> = {}) => ({
  fight: { id: "fi1", fighterAId: "fa", fighterBId: "fb", status: "scheduled", ...over },
  event: { id: "e1", slug: "ufc-300" },
  leagueSlug: "ufc",
});

beforeEach(() => {
  vi.clearAllMocks();
  m.results = [];
  m.selects = 0;
  m.wheres = [];
  m.limits = [];
  m.orders = [];
  m.loadPredictionsAndOutcomes.mockResolvedValue({
    predictionByFightId: new Map(),
    outcomeByFightId: new Map(),
  });
});

describe("getFollowedTargets", () => {
  it("reads the caller's follows read-only (ensureUser:false) and groups them by type", async () => {
    m.withUserContext.mockImplementation(async (_id: string, fn: (tx: unknown) => unknown) => {
      const rows = [
        { targetType: "fighter", targetId: FIGHTER },
        { targetType: "fight", targetId: FIGHT },
        { targetType: "event", targetId: EVENT },
        { targetType: "fighter", targetId: "other" },
      ];
      const tx = {
        select: () => ({
          from: () => ({
            where: (w: unknown) => {
              m.wheres.push(w);
              return { orderBy: () => rows };
            },
          }),
        }),
      };
      await fn(tx); // run the real query-building callback
      return rows;
    });
    const t = await getFollowedTargets("user-1");
    expect(m.withUserContext).toHaveBeenCalledWith("user-1", expect.any(Function), {
      ensureUser: false,
    });
    expect(t).toEqual({ fighterIds: [FIGHTER, "other"], fightIds: [FIGHT], eventIds: [EVENT] });
    expect(countFollowedTargets(t)).toBe(4);
    // The query is scoped to the caller's own rows.
    const { sql: text, params } = render(m.wheres[0]);
    expect(text).toMatch(/"user_id" = /);
    expect(params).toContain("user-1");
  });

  it("passes orphan target ids through untouched (no FK) — later queries just match nothing", async () => {
    m.withUserContext.mockResolvedValue([{ targetType: "fighter", targetId: "deleted-fighter" }]);
    const t = await getFollowedTargets("user-1");
    expect(t.fighterIds).toEqual(["deleted-fighter"]);
    m.results = [[]];
    await expect(getUpcomingBouts(t)).resolves.toEqual([]);
  });
});

describe("hasFollowedParticipants", () => {
  it("is true only for fighter/fight follows (event-only → empty state)", () => {
    expect(hasFollowedParticipants(NONE)).toBe(false);
    expect(hasFollowedParticipants({ ...NONE, eventIds: [EVENT] })).toBe(false);
    expect(hasFollowedParticipants({ ...NONE, fighterIds: [FIGHTER] })).toBe(true);
    expect(hasFollowedParticipants({ ...NONE, fightIds: [FIGHT] })).toBe(true);
  });
});

describe("getUpcomingBouts / getRecentResults", () => {
  it.each([
    ["getUpcomingBouts", getUpcomingBouts],
    ["getRecentResults", getRecentResults],
  ])(
    "%s issues NO query when the user follows no fighters or fights (inArray([]) guard)",
    async (_n, fn) => {
      // Following only an event must not match fights either.
      expect(await fn({ ...NONE, eventIds: [EVENT] })).toEqual([]);
      expect(await fn(NONE)).toEqual([]);
      expect(m.selects).toBe(0);
    }
  );

  it("matches a followed fighter in EITHER corner, or a followed fight, and filters scheduled", async () => {
    m.results = [[fightRow()], [fighterRow("fa", "a"), fighterRow("fb", "b")]];
    const out = await getUpcomingBouts({ ...NONE, fighterIds: [FIGHTER], fightIds: [FIGHT] });
    const { sql: text, params } = render(m.wheres[0]);
    expect(text).toMatch(/"fighter_a_id" in/);
    expect(text).toMatch(/"fighter_b_id" in/);
    expect(text).toMatch(/"fights"\."id" in/);
    expect(params).toEqual(expect.arrayContaining([FIGHTER, FIGHT, "scheduled"]));
    expect(m.limits[0]).toBe(UPCOMING_LIMIT);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ leagueSlug: "ufc", prediction: null, outcome: null });
  });

  it("recent results filter completed fights and apply the results limit", async () => {
    m.results = [
      [fightRow({ status: "completed" })],
      [fighterRow("fa", "a"), fighterRow("fb", "b")],
    ];
    await getRecentResults({ ...NONE, fighterIds: [FIGHTER] });
    const { params } = render(m.wheres[0]);
    expect(params).toContain("completed");
    expect(m.limits[0]).toBe(RESULTS_LIMIT);
    // Bounded to the recency window.
    const cutoff = params.find((p) => typeof p === "string" && /^\d{4}-\d{2}-\d{2}T/.test(p));
    const ageDays = (Date.now() - new Date(cutoff as string).getTime()) / (24 * 60 * 60 * 1000);
    expect(Math.round(ageDays)).toBe(RECENT_RESULTS_WINDOW_DAYS);
  });

  it("upcoming keeps today's bouts: cutoff is start of today (UTC), not now", async () => {
    m.results = [[]];
    await getUpcomingBouts({ ...NONE, fighterIds: [FIGHTER] });
    const cutoff = render(m.wheres[0]).params.find(
      (p) => typeof p === "string" && /^\d{4}-\d{2}-\d{2}T/.test(p)
    ) as string;
    expect(cutoff.endsWith("T00:00:00.000Z")).toBe(true);
  });

  it("skips a fight whose fighter rows are missing (orphan/integrity guard) without throwing", async () => {
    m.results = [[fightRow()], [fighterRow("fa", "a")]]; // fighter B row missing
    await expect(getUpcomingBouts({ ...NONE, fighterIds: [FIGHTER] })).resolves.toEqual([]);
  });

  it("returns [] (and does not touch fighters/predictions) when no fight rows match", async () => {
    m.results = [[]];
    await expect(getUpcomingBouts({ ...NONE, fighterIds: [FIGHTER] })).resolves.toEqual([]);
    expect(m.selects).toBe(1);
    expect(m.loadPredictionsAndOutcomes).not.toHaveBeenCalled();
  });
});

describe("getThisWeekEvents", () => {
  it("with no followed events, only the 7-day window applies", async () => {
    m.results = [[]];
    await getThisWeekEvents(NONE);
    const { sql: text, params } = render(m.wheres[0]);
    expect(text).not.toMatch(/"events"\."id" in/);
    expect(params).toHaveLength(2); // [now, now + 7d]
    expect(m.limits[0]).toBe(EVENTS_LIMIT);
  });

  it("sorts followed events first so the limit can't drop them", async () => {
    m.results = [[]];
    await getThisWeekEvents({ ...NONE, eventIds: [EVENT] });
    expect(render(m.orders[0][0]).sql).toMatch(/CASE WHEN .*"events"."id" in/);
  });

  it("with followed events, unions in followed upcoming events", async () => {
    m.results = [[]];
    await getThisWeekEvents({ ...NONE, eventIds: [EVENT] });
    const { sql: text, params } = render(m.wheres[0]);
    expect(text).toMatch(/"events"\."id" in/);
    expect(text).toMatch(/\bor\b/);
    expect(params).toContain(EVENT);
  });

  it("the 7-day window is exactly now → now+7d", async () => {
    m.results = [[]];
    await getThisWeekEvents(NONE);
    const [from, to] = render(m.wheres[0]).params as unknown as string[];
    expect(new Date(to).getTime() - new Date(from).getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
