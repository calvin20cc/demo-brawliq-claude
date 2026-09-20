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

import { cacheLife, cacheTag } from "next/cache";
import { getSituationalStats } from "./situational";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const FIGHTER_ID = "aaaaaaaa-0000-0000-0000-000000000001";

const STATS_ROW = {
  sigStrikesLanded: 120,
  sigStrikesAttempted: 200,
  takedownsLanded: 15,
  takedownsAttempted: 25,
  controlTimeSeconds: 300,
  knockdowns: 4,
  sampleSize: 18,
  fightCount: 6,
};

beforeEach(() => {
  mockSelectQueue.length = 0;
  vi.clearAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("getSituationalStats", () => {
  describe("happy path", () => {
    it("returns aggregated stats from DB row", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, {});
      expect(result).toEqual(STATS_ROW);
    });

    it("returns ZERO_STATS when no rounds match (empty result set)", async () => {
      mockSelectQueue.push([]);
      const result = await getSituationalStats(FIGHTER_ID, {});
      expect(result.sampleSize).toBe(0);
      expect(result.fightCount).toBe(0);
      expect(result.sigStrikesLanded).toBe(0);
      expect(result.knockdowns).toBe(0);
    });

    it("defaults filters to {} when not provided", async () => {
      mockSelectQueue.push([STATS_ROW]);
      await expect(getSituationalStats(FIGHTER_ID)).resolves.toEqual(STATS_ROW);
    });
  });

  describe("filter combinations", () => {
    it("resolves with opponentStance filter applied", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, { opponentStance: "orthodox" });
      expect(result.sampleSize).toBe(18);
    });

    it("resolves with southpaw opponentStance filter applied", async () => {
      mockSelectQueue.push([{ ...STATS_ROW, sampleSize: 5, fightCount: 2 }]);
      const result = await getSituationalStats(FIGHTER_ID, { opponentStance: "southpaw" });
      expect(result.sampleSize).toBe(5);
      expect(result.fightCount).toBe(2);
    });

    it("resolves with weightClass filter applied", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, { weightClass: "Featherweight" });
      expect(result).toEqual(STATS_ROW);
    });

    it("resolves with roundNumber filter applied", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, { roundNumber: 1 });
      expect(result.fightCount).toBe(6);
    });

    it("does not treat roundNumber=0 as falsy (uses !== undefined guard)", async () => {
      // Verifies the function reaches db.select when roundNumber=0 (i.e., no early exit).
      // Note: the mock pattern cannot inspect the WHERE conditions directly — the guard
      // correctness is enforced by the `!== undefined` check in the source.
      mockSelectQueue.push([]);
      await getSituationalStats(FIGHTER_ID, { roundNumber: 0 });
      expect(mockSelectQueue).toHaveLength(0); // queue consumed → db.select was called
    });

    it("resolves with eraFrom filter applied", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, {
        eraFrom: new Date("2020-01-01"),
      });
      expect(result).toEqual(STATS_ROW);
    });

    it("resolves with eraTo filter applied", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, {
        eraTo: new Date("2024-12-31"),
      });
      expect(result).toEqual(STATS_ROW);
    });

    it("resolves with combined era filter (eraFrom + eraTo)", async () => {
      mockSelectQueue.push([STATS_ROW]);
      const result = await getSituationalStats(FIGHTER_ID, {
        eraFrom: new Date("2020-01-01"),
        eraTo: new Date("2024-12-31"),
      });
      expect(result).toEqual(STATS_ROW);
    });

    it("resolves with all filters combined", async () => {
      mockSelectQueue.push([{ ...STATS_ROW, sampleSize: 3 }]);
      const result = await getSituationalStats(FIGHTER_ID, {
        opponentStance: "southpaw",
        weightClass: "Lightweight",
        eraFrom: new Date("2022-01-01"),
        eraTo: new Date("2024-12-31"),
        roundNumber: 1,
      });
      expect(result.sampleSize).toBe(3);
    });

    it("returns ZERO_STATS when filter combination matches no rounds", async () => {
      mockSelectQueue.push([]);
      const result = await getSituationalStats(FIGHTER_ID, {
        opponentStance: "switch",
        roundNumber: 5,
      });
      expect(result.sigStrikesLanded).toBe(0);
      expect(result.sampleSize).toBe(0);
    });
  });

  describe("cache directives", () => {
    it("calls cacheTag with 'fighters' and the fighter-specific tag", async () => {
      mockSelectQueue.push([]);
      await getSituationalStats(FIGHTER_ID, {});
      expect(cacheTag).toHaveBeenCalledWith("fighters", `fighter:${FIGHTER_ID}`);
    });

    it("calls cacheLife with 'days'", async () => {
      mockSelectQueue.push([]);
      await getSituationalStats(FIGHTER_ID, {});
      expect(cacheLife).toHaveBeenCalledWith("days");
    });

    it("uses fighter-specific tag containing the fighterId", async () => {
      const otherId = "bbbbbbbb-0000-0000-0000-000000000002";
      mockSelectQueue.push([]);
      await getSituationalStats(otherId, {});
      expect(cacheTag).toHaveBeenCalledWith("fighters", `fighter:${otherId}`);
    });
  });
});
