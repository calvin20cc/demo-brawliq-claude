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
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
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

import { getRankingsPage, getSitemapLeagues, MIN_RATED_FIGHTS, PAGE_SIZE } from "./rankings";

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

function makeFight(over: Record<string, unknown> = {}) {
  return {
    winnerId: "fighter-1",
    method: "KO/TKO",
    fighterAId: "fighter-1",
    fighterBId: "fighter-opponent",
    ...over,
  };
}

/** Queue up the two db.execute calls (ranked rows, then weight-class rows). */
function setupExecute(rankRows: unknown[], weightClassRows: unknown[] = []) {
  m.executeQueue.push(rankRows);
  m.executeQueue.push(weightClassRows);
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
    setupExecute([makeRankRow()]);
    m.selectQueue.push([]); // fights select

    const result = await getRankingsPage("ufc", {});
    expect(result).not.toBeNull();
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
      },
    ]);
  });

  it("skips the fights query entirely when the page is empty", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters).toEqual([]);
    // only the league-lookup select ran; no fights select was issued
    expect(m.selectQueue).toHaveLength(0);
  });

  it("sets nextCursor to the last row's rank when PAGE_SIZE + 1 rows come back, and trims to PAGE_SIZE", async () => {
    m.selectQueue.push([LEAGUE]);
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) =>
      makeRankRow({ rank: i + 1, fighter_id: `fighter-${i + 1}`, slug: `fighter-${i + 1}` })
    );
    setupExecute(rows);
    m.selectQueue.push([]); // fights select

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters).toHaveLength(PAGE_SIZE);
    expect(result!.nextCursor).toBe(String(PAGE_SIZE));
  });

  it("returns nextCursor null when PAGE_SIZE or fewer rows come back", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([makeRankRow()]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.nextCursor).toBeNull();
  });

  it("counts a win, a loss, and a decision draw correctly, skipping opponents outside the ranked page", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([
      makeRankRow({ rank: 1, fighter_id: "fighter-1", slug: "fighter-1" }),
      makeRankRow({ rank: 2, fighter_id: "fighter-2", slug: "fighter-2" }),
    ]);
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

  it("includes the weight-class filter in the raw SQL when provided", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", { weightClass: "Welterweight" });
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(sqlText(queryChunks)).toMatch(/and mrwc\.weight_class = /);
    expect(flattenChunks(queryChunks)).toContain("Welterweight");
  });

  it("omits the weight-class condition when no filter is given", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", {});
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(sqlText(queryChunks)).not.toMatch(/and mrwc\.weight_class = /);
  });

  it("filters on MIN_RATED_FIGHTS", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", {});
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain(MIN_RATED_FIGHTS);
  });

  it("falls back to the first page for a non-numeric cursor instead of passing NaN through", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", { cursor: "not-a-number" });
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    const chunks = flattenChunks(queryChunks);
    expect(chunks).toContain(0);
    expect(chunks.some((c) => typeof c === "number" && Number.isNaN(c))).toBe(false);
  });

  it("falls back to the first page for a negative cursor", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", { cursor: "-5" });
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    const chunks = flattenChunks(queryChunks);
    expect(chunks).toContain(0);
    expect(chunks).not.toContain(-5);
  });

  it("passes a valid numeric cursor straight through", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([]);

    await getRankingsPage("ufc", { cursor: "12" });
    const queryChunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    expect(flattenChunks(queryChunks)).toContain(12);
  });

  it("returns the distinct weight classes from the second query", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([], [{ weight_class: "Lightweight" }, { weight_class: "Welterweight" }]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.weightClasses).toEqual(["Lightweight", "Welterweight"]);
  });

  it("converts string rating/rank values from the driver to numbers", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([makeRankRow({ rank: "3", rating: "1550.5" })]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters[0]!.rank).toBe(3);
    expect(result!.fighters[0]!.rating).toBe(1550.5);
  });

  it("returns null lastFoughtAt and weightClass when the driver sends null", async () => {
    m.selectQueue.push([LEAGUE]);
    setupExecute([makeRankRow({ last_fought_at: null, weight_class: null })]);
    m.selectQueue.push([]);

    const result = await getRankingsPage("ufc", {});
    expect(result!.fighters[0]!.lastFoughtAt).toBeNull();
    expect(result!.fighters[0]!.weightClass).toBeNull();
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
