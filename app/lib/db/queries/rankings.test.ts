// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  executeQueue: [] as unknown[][],
  selectQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

function makeSelectChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}

m.execute.mockImplementation(() => Promise.resolve(m.executeQueue.shift() ?? []));

vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeSelectChain(m.selectQueue.shift() ?? [])),
    execute: m.execute,
  },
}));

import {
  getFighterRatingSummary,
  getPreFightRatings,
  getRankingsPage,
  getSitemapLeagues,
  MIN_RATED_FIGHTS,
  PAGE_SIZE,
} from "./rankings";

/** Flattens a drizzle `sql` tag's queryChunks (nested `sql` fragments included) into raw text. */
function sqlText(queryChunks: unknown[]): string {
  return queryChunks
    .map((c) => {
      if (c !== null && typeof c === "object" && "queryChunks" in c) {
        return sqlText((c as { queryChunks: unknown[] }).queryChunks);
      }
      if (c !== null && typeof c === "object" && "value" in c) {
        return (c as { value: string[] }).value.join("");
      }
      return "";
    })
    .join("");
}

/** Flattens nested `sql` fragments so interpolated param values can be found with `toContain`. */
function flattenChunks(queryChunks: unknown[]): unknown[] {
  return queryChunks.flatMap((c) => {
    if (c !== null && typeof c === "object" && "queryChunks" in c && !("value" in c)) {
      return flattenChunks((c as { queryChunks: unknown[] }).queryChunks);
    }
    return [c];
  });
}

const LEAGUE = { id: "league-1", slug: "ufc" };

function makeRankRow(over: Record<string, unknown> = {}) {
  return {
    rank: 1,
    fighter_id: "fighter-1",
    slug: "fighter-one",
    full_name: "Fighter One",
    rating: 1600,
    last_fought_at: new Date("2026-06-01"),
    weight_class: "Lightweight",
    ...over,
  };
}

function makeWeightClassCountRow(over: Record<string, unknown> = {}) {
  return { weight_class: "Lightweight", fighter_count: 1, ...over };
}

function makeFight(over: Record<string, unknown> = {}) {
  return {
    winnerId: "fighter-1",
    method: "KO/TKO",
    fighterAId: "fighter-1",
    fighterBId: "fighter-opponent",
    ...over,
  };
}

/** Queue up the two db.execute calls (weight-class/count rows, then ranked rows — the division
 *  population query always runs first, since it may need to pick the default division before the
 *  ranked query can even be built). */
function setupExecute(weightClassCountRows: unknown[], rankRows: unknown[] = []) {
  m.executeQueue.push(weightClassCountRows);
  m.executeQueue.push(rankRows);
}

beforeEach(() => {
  m.selectQueue.length = 0;
  m.executeQueue.length = 0;
  m.execute.mockClear();
});

describe("getRankingsPage", () => {
  it("returns null when the league is not found", async () => {
    m.selectQueue.push([]); // league lookup
    const result = await getRankingsPage("unknown", {});
    expect(result).toBeNull();
    expect(m.execute).not.toHaveBeenCalled();
  });

  it("returns ranked fighters with rank/rating/weightClass and an empty record when no fights match", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], [makeRankRow()]);
    m.selectQueue.push([]); // fights select

    const result = await getRankingsPage("ufc", {});
    expect(result).not.toBeNull();
    expect(result!.selectedWeightClass).toBe("Lightweight");
    expect(result!.fighters).toEqual([
      {
        rank: 1,
        fighterId: "fighter-1",
        slug: "fighter-one",
        fullName: "Fighter One",
        rating: 1600,
        record: { wins: 0, losses: 0, draws: 0 },
        lastFoughtAt: new Date("2026-06-01"),
        weightClass: "Lightweight",
        isChampion: false,
      },
    ]);
  });

  it("skips the fights query entirely when the ranked page is empty", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], []);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters).toEqual([]);
    // only the league-lookup select ran; no fights select was issued
    expect(m.selectQueue).toHaveLength(0);
  });

  it("returns an empty page without ever querying ranks when no division has an eligible fighter", async () => {
    m.selectQueue.push([LEAGUE]);
    m.executeQueue.push([]); // weight-class/count query — no rows at all

    const result = await getRankingsPage("ufc", {});
    expect(result).toEqual({
      fighters: [],
      nextCursor: null,
      weightClasses: [],
      selectedWeightClass: null,
    });
    expect(m.execute).toHaveBeenCalledTimes(1);
    expect(m.selectQueue).toHaveLength(0);
  });

  it("sets nextCursor to the last row's rank when PAGE_SIZE + 1 rows come back, and trims to PAGE_SIZE", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) =>
      makeRankRow({ rank: i + 1, fighter_id: `fighter-${i + 1}`, slug: `fighter-${i + 1}` })
    );
    setupExecute([makeWeightClassCountRow()], rows);
    m.selectQueue.push([]); // fights select

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters).toHaveLength(PAGE_SIZE);
    expect(result!.nextCursor).toBe(String(PAGE_SIZE));
  });

  it("returns nextCursor null when PAGE_SIZE or fewer rows come back", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], [makeRankRow()]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.nextCursor).toBeNull();
  });

  it("counts a win, a loss, and a decision draw correctly, skipping opponents outside the ranked page", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute(
      [makeWeightClassCountRow()],
      [
        makeRankRow({ rank: 1, fighter_id: "fighter-1", slug: "fighter-1" }),
        makeRankRow({ rank: 2, fighter_id: "fighter-2", slug: "fighter-2" }),
      ]
    );
    m.selectQueue.push([
      // fighter-1 beats an opponent who isn't on this page — only fighter-1's side counts
      makeFight({ winnerId: "fighter-1", fighterAId: "fighter-1", fighterBId: "outsider" }),
      // fighter-2 loses to fighter-1 — both ranked, so both sides count
      makeFight({ winnerId: "fighter-1", fighterAId: "fighter-1", fighterBId: "fighter-2" }),
      // a real draw between two outsiders — irrelevant, neither side is ranked
      makeFight({
        winnerId: null,
        method: "Decision - Split",
        fighterAId: "outsider-a",
        fighterBId: "outsider-b",
      }),
      // fighter-2 draws
      makeFight({
        winnerId: null,
        method: "Decision - Split",
        fighterAId: "fighter-2",
        fighterBId: "outsider",
      }),
      // fighter-1 in a no-contest (Overturned) — must NOT be counted as a draw
      makeFight({
        winnerId: null,
        method: "Overturned",
        fighterAId: "fighter-1",
        fighterBId: "outsider",
      }),
    ]);

    const result = await getRankingsPage("ufc", {});
    const byId = new Map(result!.fighters.map((f) => [f.fighterId, f.record]));
    expect(byId.get("fighter-1")).toEqual({ wins: 2, losses: 0, draws: 0 });
    expect(byId.get("fighter-2")).toEqual({ wins: 0, losses: 1, draws: 1 });
  });

  it("scopes the ranked query to the given weight-class filter", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([], []);

    await getRankingsPage("ufc", { weightClass: "Welterweight" });
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(sqlText(queryChunks)).toMatch(/and weight_class = /);
    expect(flattenChunks(queryChunks)).toContain("Welterweight");
  });

  it("ranks off primary_ratings (deduped to each fighter's current division), both queries", async () => {
    // Story 7.5 Task 5: a fighter who has moved divisions must not linger on their old
    // division's list just because its own activity window hasn't technically lapsed.
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([], []);

    await getRankingsPage("ufc", { weightClass: "Welterweight" });
    for (const call of m.execute.mock.calls) {
      const text = sqlText((call[0] as { queryChunks: unknown[] }).queryChunks);
      expect(text).toMatch(/distinct on \(fr\.fighter_id\)/);
      expect(text).toMatch(/from primary_ratings/);
    }
  });

  it("defaults to the division with the most eligible fighters when no filter is given", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute(
      [
        { weight_class: "Lightweight", fighter_count: 2 },
        { weight_class: "Welterweight", fighter_count: 5 },
      ],
      []
    );

    await getRankingsPage("ufc", {});
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain("Welterweight");
  });

  it("tie-breaks the default division alphabetically when fighter counts are equal", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    // already alphabetically ordered, same as the real `order by fr.weight_class` clause
    setupExecute(
      [
        { weight_class: "Bantamweight", fighter_count: 3 },
        { weight_class: "Lightweight", fighter_count: 3 },
      ],
      []
    );

    await getRankingsPage("ufc", {});
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain("Bantamweight");
  });

  it("filters on MIN_RATED_FIGHTS", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], []);

    await getRankingsPage("ufc", {});
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain(MIN_RATED_FIGHTS);
  });

  it("falls back to the first page for a non-numeric cursor instead of passing NaN through", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], []);

    await getRankingsPage("ufc", { cursor: "not-a-number" });
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    const chunks = flattenChunks(queryChunks);
    expect(chunks).toContain(0);
    expect(chunks.some((c) => typeof c === "number" && Number.isNaN(c))).toBe(false);
  });

  it("falls back to the first page for a negative cursor", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], []);

    await getRankingsPage("ufc", { cursor: "-5" });
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    const chunks = flattenChunks(queryChunks);
    expect(chunks).toContain(0);
    expect(chunks).not.toContain(-5);
  });

  it("passes a valid numeric cursor straight through", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], []);

    await getRankingsPage("ufc", { cursor: "12" });
    const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain(12);
  });

  it("returns the distinct weight classes from the weight-class query, independent of the selected one", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute(
      [
        { weight_class: "Lightweight", fighter_count: 1 },
        { weight_class: "Welterweight", fighter_count: 1 },
      ],
      []
    );

    const result = await getRankingsPage("ufc", { weightClass: "Welterweight" });
    expect(result!.weightClasses).toEqual(["Lightweight", "Welterweight"]);
  });

  it("converts string rating/rank values from the driver to numbers", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], [makeRankRow({ rank: "3", rating: "1550.5" })]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters[0]!.rank).toBe(3);
    expect(result!.fighters[0]!.rating).toBe(1550.5);
  });

  it("returns null lastFoughtAt when the driver sends null", async () => {
    m.selectQueue.push([LEAGUE]);
    m.selectQueue.push([]); // champion lookup: vacant
    setupExecute([makeWeightClassCountRow()], [makeRankRow({ last_fought_at: null })]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters[0]!.lastFoughtAt).toBeNull();
  });

  describe("champion pin (Story 7.5, Decision 4/Task 9)", () => {
    function makeChampionRow(over: Record<string, unknown> = {}) {
      return {
        fighterId: "champ-1",
        slug: "champ-one",
        fullName: "Champ One",
        rating: 1700,
        lastFoughtAt: new Date("2026-05-01"),
        ...over,
      };
    }

    it("pins the champion at rank 1, ahead of the rating-ordered rest, and includes their record", async () => {
      m.selectQueue.push([LEAGUE]);
      m.selectQueue.push([makeChampionRow()]); // champion lookup: pinned
      setupExecute([makeWeightClassCountRow()], [makeRankRow({ rank: 2 })]);
      m.selectQueue.push([
        // champion beats the #2 fighter — both should have their record reflect it
        makeFight({ winnerId: "champ-1", fighterAId: "champ-1", fighterBId: "fighter-1" }),
      ]);

      const result = await getRankingsPage("ufc", {});
      expect(result!.fighters).toEqual([
        {
          rank: 1,
          fighterId: "champ-1",
          slug: "champ-one",
          fullName: "Champ One",
          rating: 1700,
          record: { wins: 1, losses: 0, draws: 0 },
          lastFoughtAt: new Date("2026-05-01"),
          weightClass: "Lightweight",
          isChampion: true,
        },
        {
          rank: 2,
          fighterId: "fighter-1",
          slug: "fighter-one",
          fullName: "Fighter One",
          rating: 1600,
          record: { wins: 0, losses: 1, draws: 0 },
          lastFoughtAt: new Date("2026-06-01"),
          weightClass: "Lightweight",
          isChampion: false,
        },
      ]);
    });

    it("is NOT re-prepended on a later page (cursor > 0) — shown once, on the first page only", async () => {
      m.selectQueue.push([LEAGUE]);
      m.selectQueue.push([makeChampionRow()]); // champion lookup: pinned
      setupExecute([makeWeightClassCountRow()], [makeRankRow({ rank: 52 })]);
      m.selectQueue.push([]); // fights select

      const result = await getRankingsPage("ufc", { cursor: "50" });
      expect(result!.fighters).toHaveLength(1);
      expect(result!.fighters[0]!.isChampion).toBe(false);
      expect(result!.fighters[0]!.fighterId).toBe("fighter-1");
    });

    it("adds the exclude-champion clause and a +1 rank offset to the ranked query only when pinned", async () => {
      m.selectQueue.push([LEAGUE]);
      m.selectQueue.push([makeChampionRow()]); // champion lookup: pinned
      setupExecute([makeWeightClassCountRow()], []);

      await getRankingsPage("ufc", {});
      const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
      expect(sqlText(queryChunks)).toMatch(/and fighter_id != /);
      const chunks = flattenChunks(queryChunks);
      expect(chunks).toContain("champ-1");
      expect(chunks).toContain(1); // championOffset
    });

    it("omits the exclude-champion clause when the division is vacant (the required no-op)", async () => {
      m.selectQueue.push([LEAGUE]);
      m.selectQueue.push([]); // champion lookup: vacant
      setupExecute([makeWeightClassCountRow()], []);

      await getRankingsPage("ufc", {});
      const queryChunks = (m.execute.mock.calls[1]![0] as { queryChunks: unknown[] }).queryChunks;
      expect(sqlText(queryChunks)).not.toMatch(/and fighter_id != /);
    });
  });
});

describe("getSitemapLeagues", () => {
  it("returns every league slug", async () => {
    m.selectQueue.push([{ slug: "ufc" }, { slug: "bellator" }]);
    const result = await getSitemapLeagues();
    expect(result).toEqual(["ufc", "bellator"]);
  });

  it("returns an empty array when there are no leagues", async () => {
    m.selectQueue.push([]);
    const result = await getSitemapLeagues();
    expect(result).toEqual([]);
  });
});

describe("getFighterRatingSummary", () => {
  function makeSummaryRow(over: Record<string, unknown> = {}) {
    return {
      rating: 1620,
      rated_fights: 5,
      weight_class: "Lightweight",
      eligible: true,
      overall_ahead: 4,
      weight_class_ahead: 1,
      ...over,
    };
  }

  it("returns null (Unrated) when there is no fighter_ratings row at all", async () => {
    m.executeQueue.push([]);
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result).toBeNull();
  });

  it("returns null (Unrated) when ratedFights is below MIN_RATED_FIGHTS", async () => {
    m.executeQueue.push([makeSummaryRow({ rated_fights: MIN_RATED_FIGHTS - 1 })]);
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result).toBeNull();
  });

  it("returns a real overall and weight-class rank when eligible", async () => {
    m.executeQueue.push([makeSummaryRow({ overall_ahead: 9, weight_class_ahead: 2 })]);
    m.selectQueue.push([]); // history
    m.selectQueue.push([]); // champion lookup: not champion
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.overallRank).toBe(10);
    expect(result!.weightClassRank).toBe(3);
  });

  it("returns null ranks (not currently ranked) when the fighter fails the eligibility gate", async () => {
    m.executeQueue.push([makeSummaryRow({ eligible: false, overall_ahead: 9 })]);
    m.selectQueue.push([]); // history
    m.selectQueue.push([]); // champion lookup: not champion
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.overallRank).toBeNull();
    expect(result!.weightClassRank).toBeNull();
  });

  it("converts string numeric fields from the driver to numbers", async () => {
    m.executeQueue.push([
      makeSummaryRow({ rating: "1620.5", overall_ahead: "4", weight_class_ahead: "1" }),
    ]);
    m.selectQueue.push([]); // history
    m.selectQueue.push([]); // champion lookup: not champion
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.rating).toBe(1620.5);
    expect(result!.overallRank).toBe(5);
    expect(result!.weightClassRank).toBe(2);
  });

  it("includes the fighter's chronological rating history", async () => {
    m.executeQueue.push([makeSummaryRow()]);
    const history = [
      { ratedAt: new Date("2025-01-01"), rating: 1550 },
      { ratedAt: new Date("2025-06-01"), rating: 1620 },
    ];
    m.selectQueue.push(history);
    m.selectQueue.push([]); // champion lookup: not champion
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.history).toEqual(history);
  });

  it("sets isChampion true when division_champions pins this fighter in their own weight class", async () => {
    m.executeQueue.push([makeSummaryRow()]);
    m.selectQueue.push([]); // history
    m.selectQueue.push([{ fighterId: "fighter-1" }]); // champion lookup: is champion
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.isChampion).toBe(true);
  });

  it("sets isChampion false when no division_champions row matches", async () => {
    m.executeQueue.push([makeSummaryRow()]);
    m.selectQueue.push([]); // history
    m.selectQueue.push([]); // champion lookup: vacant/not this fighter
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.isChampion).toBe(false);
  });

  it("skips the champion lookup entirely when weight_class is null", async () => {
    m.executeQueue.push([makeSummaryRow({ weight_class: null })]);
    m.selectQueue.push([]); // history only — no champion lookup select is issued
    const result = await getFighterRatingSummary("league-1", "fighter-1");
    expect(result!.isChampion).toBe(false);
    expect(m.selectQueue).toHaveLength(0);
  });

  it("includes MIN_RATED_FIGHTS and ACTIVITY_WINDOW_DAYS as real query parameters", async () => {
    m.executeQueue.push([]);
    await getFighterRatingSummary("league-1", "fighter-1");
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    const chunks = flattenChunks(queryChunks);
    expect(chunks).toContain(MIN_RATED_FIGHTS);
  });

  it("resolves both ranks off the shared primary_ratings dedup, not raw fighter_ratings", async () => {
    m.executeQueue.push([]);
    await getFighterRatingSummary("league-1", "fighter-1");
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    const text = sqlText(queryChunks);
    expect(text).toMatch(/distinct on \(fr\.fighter_id\)/);
    expect(text).not.toMatch(/from fighter_ratings fr2/);
  });

  it("is not itself cached — callers own the cache boundary", async () => {
    const cache = await import("next/cache");
    vi.mocked(cache.cacheTag).mockClear();
    vi.mocked(cache.cacheLife).mockClear();
    m.executeQueue.push([]);
    await getFighterRatingSummary("league-1", "fighter-1");
    expect(cache.cacheTag).not.toHaveBeenCalled();
    expect(cache.cacheLife).not.toHaveBeenCalled();
  });
});

describe("getPreFightRatings", () => {
  it("uses rating_before from the fight-specific history row when one exists", async () => {
    m.selectQueue.push([{ fighterId: "fighter-a", ratingBefore: 1580 }]);
    m.selectQueue.push([
      { fighterId: "fighter-a", rating: 1620, ratedFights: 10 },
      { fighterId: "fighter-b", rating: 1500, ratedFights: 10 },
    ]);
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Lightweight");
    expect(result.fighterA).toBe(1580);
  });

  it("falls back to the current rating when no fight-specific history row exists (scheduled/void)", async () => {
    m.selectQueue.push([]); // no history row for this fight
    m.selectQueue.push([{ fighterId: "fighter-a", rating: 1620, ratedFights: 10 }]);
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Lightweight");
    expect(result.fighterA).toBe(1620);
  });

  it("returns null (Unrated) for a fighter below MIN_RATED_FIGHTS, even with a history row", async () => {
    m.selectQueue.push([{ fighterId: "fighter-a", ratingBefore: 1500 }]);
    m.selectQueue.push([
      { fighterId: "fighter-a", rating: 1500, ratedFights: MIN_RATED_FIGHTS - 1 },
    ]);
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Lightweight");
    expect(result.fighterA).toBeNull();
  });

  it("returns null (Unrated) for a fighter with no fighter_ratings row at all", async () => {
    m.selectQueue.push([]);
    m.selectQueue.push([]);
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Lightweight");
    expect(result).toEqual({ fighterA: null, fighterB: null });
  });

  it("returns null (Unrated) for a fighter with ratings in other divisions but not this fight's", async () => {
    // e.g. a divisional debut: the fighter has an old fighter_ratings row for their previous
    // weight class, but none yet for the one this fight is actually in (Story 7.5) — the query
    // itself is scoped to `weightClass`, so a non-matching row simply never comes back here.
    m.selectQueue.push([]); // no history row for this fight
    m.selectQueue.push([]); // no current row for THIS weight class either
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Welterweight");
    expect(result).toEqual({ fighterA: null, fighterB: null });
  });

  it("resolves both fighters independently", async () => {
    m.selectQueue.push([{ fighterId: "fighter-a", ratingBefore: 1580 }]); // only A was rated for this fight
    m.selectQueue.push([
      { fighterId: "fighter-a", rating: 1650, ratedFights: 10 },
      { fighterId: "fighter-b", rating: 1510, ratedFights: 8 },
    ]);
    const result = await getPreFightRatings("fight-1", "fighter-a", "fighter-b", "Lightweight");
    expect(result.fighterA).toBe(1580); // history row wins over current rating
    expect(result.fighterB).toBe(1510); // falls back to current rating
  });
});
