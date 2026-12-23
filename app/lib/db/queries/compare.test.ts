import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSelectQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    groupBy: vi.fn(() => chain),
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}

vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeChain(mockSelectQueue.shift() ?? [])),
  },
}));

// Mock situational so getComparisonPageData doesn't need to queue those DB calls
vi.mock("@/app/lib/db/queries/situational", () => ({
  getSituationalStats: vi.fn().mockResolvedValue({
    sigStrikesLanded: 100,
    sigStrikesAttempted: 180,
    takedownsLanded: 10,
    takedownsAttempted: 20,
    controlTimeSeconds: 240,
    knockdowns: 2,
    sampleSize: 15,
    fightCount: 5,
  }),
}));

import { cacheTag, cacheLife } from "next/cache";
import { buildComparisonRows, getComparisonPageData } from "./compare";
import type { CareerStats } from "./fighters";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE_ROW = { id: "league-uuid", slug: "ufc", name: "UFC" };

const FIGHTER_A = {
  id: "fighter-a-uuid",
  slug: "ilia-topuria",
  fullName: "Ilia Topuria",
  leagueId: "league-uuid",
  dataSource: "ufcstats",
  nickname: null,
  isActive: true,
  stance: "orthodox",
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

const FIGHTER_B = {
  id: "fighter-b-uuid",
  slug: "max-holloway",
  fullName: "Max Holloway",
  leagueId: "league-uuid",
  dataSource: "ufcstats",
  nickname: "Blessed",
  isActive: true,
  stance: "orthodox",
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

const CAREER_STATS_ROW = {
  sigStrikesLanded: 350,
  sigStrikesAttempted: 600,
  takedownsLanded: 20,
  takedownsAttempted: 35,
  controlTimeSeconds: 480,
  knockdowns: 8,
};

const CAREER_STATS_ROW_B = {
  sigStrikesLanded: 520,
  sigStrikesAttempted: 850,
  takedownsLanded: 12,
  takedownsAttempted: 28,
  controlTimeSeconds: 310,
  knockdowns: 4,
};

const PER_ROUND_A = [
  {
    roundNumber: 1,
    sigStrikesLanded: 42,
    sigStrikesAttempted: 68,
    takedownsLanded: 1,
    knockdowns: 1,
  },
  {
    roundNumber: 2,
    sigStrikesLanded: 35,
    sigStrikesAttempted: 55,
    takedownsLanded: 0,
    knockdowns: 0,
  },
];

const PER_ROUND_B = [
  {
    roundNumber: 1,
    sigStrikesLanded: 55,
    sigStrikesAttempted: 80,
    takedownsLanded: 0,
    knockdowns: 0,
  },
];

const COMPLETED_FIGHTS_A = [
  { winnerId: "fighter-a-uuid", method: "TKO" },
  { winnerId: "fighter-a-uuid", method: "Decision" },
  { winnerId: "fighter-b-uuid", method: "Decision" },
];

const COMPLETED_FIGHTS_B = [
  { winnerId: "fighter-b-uuid", method: "Decision" },
  { winnerId: "fighter-b-uuid", method: "KO" },
  { winnerId: null, method: "Decision - Majority" },
];

function pushHappyPath() {
  // Order matches the db.select() call sequence in getComparisonPageData:
  // 1. league, 2. fighterA (Promise.all #1), 3. fighterB (Promise.all #1),
  // 4. statsA, 5. statsB, 6. perRoundA, 7. perRoundB,
  // 8. completedFightsA, 9. completedFightsB (all in Promise.all #2)
  mockSelectQueue.push(
    [LEAGUE_ROW],
    [FIGHTER_A],
    [FIGHTER_B],
    [CAREER_STATS_ROW],
    [CAREER_STATS_ROW_B],
    PER_ROUND_A,
    PER_ROUND_B,
    COMPLETED_FIGHTS_A,
    COMPLETED_FIGHTS_B
  );
}

beforeEach(() => {
  mockSelectQueue.length = 0;
  vi.clearAllMocks();
});

// ── buildComparisonRows (pure function — no mocks needed) ─────────────────────

describe("buildComparisonRows", () => {
  const statsA: CareerStats = {
    sigStrikesLanded: 350,
    sigStrikesAttempted: 600,
    takedownsLanded: 20,
    takedownsAttempted: 35,
    controlTimeSeconds: 480,
    knockdowns: 8,
  };
  const statsB: CareerStats = {
    sigStrikesLanded: 520,
    sigStrikesAttempted: 850,
    takedownsLanded: 12,
    takedownsAttempted: 28,
    controlTimeSeconds: 310,
    knockdowns: 8,
  };

  it("returns 4 comparison rows", () => {
    expect(buildComparisonRows(statsA, statsB)).toHaveLength(4);
  });

  it("favored='right' when B sig strikes > A sig strikes", () => {
    const rows = buildComparisonRows(statsA, statsB);
    expect(rows[0].label).toBe("Sig. Strikes");
    expect(rows[0].favored).toBe("right");
    expect(rows[0].leftValue).toBe(350);
    expect(rows[0].rightValue).toBe(520);
  });

  it("favored='left' when A takedowns > B takedowns", () => {
    const rows = buildComparisonRows(statsA, statsB);
    expect(rows[1].label).toBe("Takedowns");
    expect(rows[1].favored).toBe("left");
  });

  it("favored='left' when A control time > B control time", () => {
    const rows = buildComparisonRows(statsA, statsB);
    expect(rows[2].label).toBe("Control (s)");
    expect(rows[2].favored).toBe("left");
  });

  it("favored='none' when both knockdowns are equal", () => {
    const rows = buildComparisonRows(statsA, statsB);
    expect(rows[3].label).toBe("Knockdowns");
    expect(rows[3].favored).toBe("none");
  });

  it("favored='right' when B has more knockdowns", () => {
    const bMore: CareerStats = { ...statsB, knockdowns: 10 };
    const rows = buildComparisonRows(statsA, bMore);
    expect(rows[3].favored).toBe("right");
  });

  it("Sig. Strikes row has a tooltip", () => {
    const rows = buildComparisonRows(statsA, statsB);
    expect(rows[0].tooltip).toBeTruthy();
  });
});

// ── getComparisonPageData ─────────────────────────────────────────────────────

describe("getComparisonPageData", () => {
  describe("null cases", () => {
    it("returns null when league slug is not found", async () => {
      mockSelectQueue.push([]);
      const result = await getComparisonPageData("unknown-league", "a", "b");
      expect(result).toBeNull();
    });

    it("returns null when fighter A slug is not found", async () => {
      mockSelectQueue.push([LEAGUE_ROW], [], [FIGHTER_B]);
      const result = await getComparisonPageData("ufc", "unknown-a", "max-holloway");
      expect(result).toBeNull();
    });

    it("returns null when fighter B slug is not found", async () => {
      mockSelectQueue.push([LEAGUE_ROW], [FIGHTER_A], []);
      const result = await getComparisonPageData("ufc", "ilia-topuria", "unknown-b");
      expect(result).toBeNull();
    });
  });

  describe("happy path", () => {
    it("returns ComparisonPageData with both fighters when both found", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(result).not.toBeNull();
      expect(result!.fighterA.fighter.slug).toBe("ilia-topuria");
      expect(result!.fighterB.fighter.slug).toBe("max-holloway");
    });

    it("computes correct record for fighter A (2 wins, 1 loss, 0 draws)", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(result!.fighterA.record).toEqual({ wins: 2, losses: 1, draws: 0 });
    });

    it("computes correct record for fighter B (2 wins, 0 losses, 1 draw)", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(result!.fighterB.record).toEqual({ wins: 2, losses: 0, draws: 1 });
    });

    it("includes correct career stats for fighter A", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(result!.fighterA.careerStats.sigStrikesLanded).toBe(350);
      expect(result!.fighterA.careerStats.knockdowns).toBe(8);
    });

    it("roundStats are ordered by roundNumber ascending", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      const rounds = result!.fighterA.roundStats;
      expect(rounds[0].roundNumber).toBe(1);
      expect(rounds[1].roundNumber).toBe(2);
    });

    it("situationalStats drops fightCount (SituationalStatsDisplay shape)", async () => {
      pushHappyPath();
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect("fightCount" in result!.fighterA.situationalStats).toBe(false);
      expect(result!.fighterA.situationalStats.sampleSize).toBe(15);
    });

    it("returns zero careerStats when no round rows exist", async () => {
      // Push empty arrays for statsA (and rest of happy-path for the other calls)
      mockSelectQueue.push(
        [LEAGUE_ROW],
        [FIGHTER_A],
        [FIGHTER_B],
        [], // statsA — empty (no rounds found)
        [CAREER_STATS_ROW_B],
        PER_ROUND_A,
        PER_ROUND_B,
        COMPLETED_FIGHTS_A,
        COMPLETED_FIGHTS_B
      );
      const result = await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(result!.fighterA.careerStats.sigStrikesLanded).toBe(0);
      expect(result!.fighterA.careerStats.knockdowns).toBe(0);
    });
  });

  describe("cache directives", () => {
    it("calls cacheTag with fighters tag and both fighter slugs", async () => {
      pushHappyPath();
      await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(cacheTag).toHaveBeenCalledWith(
        "fighters",
        "fighter:ilia-topuria",
        "fighter:max-holloway"
      );
    });

    it("calls cacheLife with 'days'", async () => {
      pushHappyPath();
      await getComparisonPageData("ufc", "ilia-topuria", "max-holloway");
      expect(cacheLife).toHaveBeenCalledWith("days");
    });
  });
});
