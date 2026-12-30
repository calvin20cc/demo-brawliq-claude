import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

// Queue of responses consumed in order by db.select() calls.
const { mockSelectQueue, mockExecuteQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
  mockExecuteQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// Each db.select() call pops one response off the queue. The returned chain is
// awaitable at any point (thenable), matching Drizzle's lazy-execution model.
vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => {
      const data = mockSelectQueue.shift() ?? [];
      const p = Promise.resolve(data);
      const chain: Record<string, unknown> = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        innerJoin: vi.fn(() => chain),
        then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
          p.then(res, rej),
        catch: p.catch.bind(p),
        finally: p.finally.bind(p),
      };
      return chain;
    }),
    execute: vi.fn(() => Promise.resolve(mockExecuteQueue.shift() ?? [])),
  },
}));

// Import AFTER mocks are registered
import { getFighterPageData, getSitemapFighters } from "./fighters";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "league-1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHTER = {
  id: "fighter-1",
  leagueId: "league-1",
  slug: "ilia-topuria",
  fullName: "Ilia Topuria",
  nickname: "El Matador",
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const OPPONENT = {
  id: "fighter-2",
  leagueId: "league-1",
  slug: "alexander-volkanovski",
  fullName: "Alexander Volkanovski",
  nickname: null,
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHT_WIN = {
  id: "fight-1",
  leagueId: "league-1",
  eventId: "event-1",
  fighterAId: "fighter-1",
  fighterBId: "fighter-2",
  weightClass: "Featherweight",
  scheduledRounds: 5,
  boutOrder: 1,
  status: "completed" as const,
  winnerId: "fighter-1",
  method: "KO/TKO",
  endRound: 2,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const STATS_ROW = {
  sigStrikesLanded: 150,
  sigStrikesAttempted: 200,
  takedownsLanded: 5,
  takedownsAttempted: 10,
  controlTimeSeconds: 300,
  knockdowns: 3,
};

const ROUND = {
  id: "round-1",
  leagueId: "league-1",
  fightId: "fight-1",
  fighterId: "fighter-1",
  roundNumber: 1,
  sigStrikesLanded: 50,
  sigStrikesAttempted: 70,
  takedownsLanded: 1,
  takedownsAttempted: 2,
  controlTimeSeconds: 60,
  knockdowns: 1,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function setupHappyPath() {
  // Call order matches getFighterPageData:
  // 1. leagues lookup
  // 2. fighters lookup
  // 3. completedFights (record aggregation)
  // 4. career stats (aggregation row)
  // 5. recentFightRows (last 5 fights)
  // 6. opponent lookup (per fight)
  // 7. rounds lookup (per fight)
  mockSelectQueue.push(
    [LEAGUE],
    [FIGHTER],
    [{ winnerId: "fighter-1", method: "KO/TKO" }],
    [STATS_ROW],
    [{ fight: FIGHT_WIN }],
    [OPPONENT],
    [ROUND]
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("getFighterPageData", () => {
  beforeEach(() => {
    mockSelectQueue.length = 0;
    mockExecuteQueue.length = 0;
    vi.clearAllMocks();
  });

  it("returns null when league is not found", async () => {
    mockSelectQueue.push([]); // leagues → empty
    const result = await getFighterPageData("unknown-league", "some-fighter");
    expect(result).toBeNull();
  });

  it("returns null when fighter is not found", async () => {
    mockSelectQueue.push([LEAGUE]); // leagues → found
    mockSelectQueue.push([]); // fighters → empty
    const result = await getFighterPageData("ufc", "unknown-fighter");
    expect(result).toBeNull();
  });

  it("returns FighterPageData with correct shape on happy path", async () => {
    setupHappyPath();
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result).not.toBeNull();
    expect(result!.fighter.slug).toBe("ilia-topuria");
    expect(result!.record).toEqual({ wins: 1, losses: 0, draws: 0 });
    expect(result!.careerStats.sigStrikesLanded).toBe(150);
    expect(result!.recentFights).toHaveLength(1);
    expect(result!.recentFights[0]!.opponent.slug).toBe("alexander-volkanovski");
    expect(result!.recentFights[0]!.rounds).toHaveLength(1);
  });

  it("computes wins correctly", async () => {
    // Fighter wins fight-1, loses fight-2
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHTER],
      [
        { winnerId: "fighter-1", method: "KO/TKO" },
        { winnerId: "fighter-2", method: "Decision - Unanimous" },
      ],
      [STATS_ROW],
      [] // no recent fights
    );
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.record).toEqual({ wins: 1, losses: 1, draws: 0 });
  });

  it("computes draws correctly", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHTER],
      [{ winnerId: null, method: "Decision - Majority" }],
      [STATS_ROW],
      []
    );
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.record).toEqual({ wins: 0, losses: 0, draws: 1 });
  });

  it("does not count a no-contest (winnerId null, non-decision method) as a draw", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHTER],
      [{ winnerId: null, method: "No Contest" }],
      [STATS_ROW],
      []
    );
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.record).toEqual({ wins: 0, losses: 0, draws: 0 });
  });

  it("uses zero CareerStats when no rounds exist", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHTER],
      [], // no completed fights
      [undefined], // aggregation returns single undefined row (no rounds)
      [] // no recent fights
    );
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.careerStats).toEqual({
      sigStrikesLanded: 0,
      sigStrikesAttempted: 0,
      takedownsLanded: 0,
      takedownsAttempted: 0,
      controlTimeSeconds: 0,
      knockdowns: 0,
    });
  });

  it("omits a recent fight when the opponent row is missing", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHTER],
      [{ winnerId: "fighter-1", method: "KO/TKO" }],
      [STATS_ROW],
      [{ fight: FIGHT_WIN }],
      [], // opponent lookup → empty (broken FK scenario)
      [ROUND]
    );
    const result = await getFighterPageData("ufc", "ilia-topuria");
    // The fight is silently dropped when opponent is missing
    expect(result!.recentFights).toHaveLength(0);
  });

  it("calls cacheTag with 'fighters', 'ratings', and the fighter slug tag", async () => {
    setupHappyPath();
    const { cacheTag } = await import("next/cache");
    await getFighterPageData("ufc", "ilia-topuria");
    expect(cacheTag).toHaveBeenCalledWith("fighters", "ratings", "fighter:ilia-topuria");
  });

  it("returns rating: null (Unrated) when there is no fighter_ratings row", async () => {
    setupHappyPath();
    mockExecuteQueue.push([]); // getFighterRatingSummary's CTE query → no row
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.rating).toBeNull();
  });

  it("returns a real rating summary when the fighter is rated", async () => {
    setupHappyPath();
    mockExecuteQueue.push([
      {
        rating: 1620,
        rated_fights: 5,
        weight_class: "Featherweight",
        eligible: true,
        overall_ahead: 2,
        weight_class_ahead: 0,
      },
    ]);
    mockSelectQueue.push([{ ratedAt: new Date("2025-01-01"), rating: 1620 }]); // history
    mockSelectQueue.push([]); // champion lookup: not champion
    const result = await getFighterPageData("ufc", "ilia-topuria");
    expect(result!.rating).toEqual({
      rating: 1620,
      ratedFights: 5,
      weightClass: "Featherweight",
      overallRank: 3,
      weightClassRank: 1,
      history: [{ ratedAt: new Date("2025-01-01"), rating: 1620 }],
      isChampion: false,
    });
  });

  it("calls cacheLife with 'days'", async () => {
    setupHappyPath();
    const { cacheLife } = await import("next/cache");
    await getFighterPageData("ufc", "ilia-topuria");
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});

describe("getSitemapFighters", () => {
  beforeEach(() => {
    mockSelectQueue.length = 0;
    mockExecuteQueue.length = 0;
    vi.clearAllMocks();
  });

  it("returns SitemapFighterEntry array with slug, leagueSlug, updatedAt", async () => {
    const date = new Date("2024-06-15T00:00:00Z");
    mockSelectQueue.push([{ slug: "conor-mcgregor", leagueSlug: "ufc", updatedAt: date }]);
    const result = await getSitemapFighters();
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      slug: "conor-mcgregor",
      leagueSlug: "ufc",
      updatedAt: date,
    });
  });

  it("returns empty array when no fighters exist", async () => {
    mockSelectQueue.push([]);
    const result = await getSitemapFighters();
    expect(result).toEqual([]);
  });

  it("returns multiple entries in order", async () => {
    const date = new Date();
    mockSelectQueue.push([
      { slug: "dustin-poirier", leagueSlug: "ufc", updatedAt: date },
      { slug: "ilia-topuria", leagueSlug: "ufc", updatedAt: date },
    ]);
    const result = await getSitemapFighters();
    expect(result).toHaveLength(2);
    expect(result[0]!.slug).toBe("dustin-poirier");
    expect(result[1]!.slug).toBe("ilia-topuria");
  });

  it("calls cacheTag with 'fighters'", async () => {
    mockSelectQueue.push([]);
    const { cacheTag } = await import("next/cache");
    await getSitemapFighters();
    expect(cacheTag).toHaveBeenCalledWith("fighters");
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectQueue.push([]);
    const { cacheLife } = await import("next/cache");
    await getSitemapFighters();
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});
