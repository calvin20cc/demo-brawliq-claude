import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSelectQueue, mockSelectDistinctQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
  mockSelectDistinctQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
}));

function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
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
    selectDistinct: vi.fn(() => makeChain(mockSelectDistinctQueue.shift() ?? [])),
  },
}));

import { cacheLife, cacheTag } from "next/cache";
import { captureMessage } from "@sentry/nextjs";
import {
  deriveGenderFromWeightClass,
  getFightPageData,
  getSitemapFights,
  getSitemapWeightClasses,
  isInCalibrationBucket,
} from "./fight";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "l1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const EVENT = {
  id: "e1",
  leagueId: "l1",
  slug: "ufc-300",
  name: "UFC 300",
  eventDate: new Date("2025-04-12T23:00:00Z"),
  location: "Las Vegas, NV",
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHTER_A = {
  id: "fa",
  leagueId: "l1",
  slug: "alex-pereira",
  fullName: "Alex Pereira",
  nickname: null,
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHTER_B = {
  id: "fb",
  leagueId: "l1",
  slug: "jiri-prochazka",
  fullName: "Jiri Prochazka",
  nickname: null,
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHT = {
  id: "fi1",
  leagueId: "l1",
  eventId: "e1",
  fighterAId: "fa",
  fighterBId: "fb",
  weightClass: "Light Heavyweight",
  scheduledRounds: 5,
  boutOrder: 10,
  status: "completed" as const,
  winnerId: "fa",
  method: "KO",
  endRound: 4,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const STATS_A = {
  fighterId: "fa",
  sigStrikesLanded: 300,
  sigStrikesAttempted: 500,
  takedownsLanded: 5,
  takedownsAttempted: 10,
  controlTimeSeconds: 120,
  knockdowns: 8,
};
const STATS_B = {
  fighterId: "fb",
  sigStrikesLanded: 200,
  sigStrikesAttempted: 400,
  takedownsLanded: 3,
  takedownsAttempted: 8,
  controlTimeSeconds: 60,
  knockdowns: 3,
};
const PREDICTION_ROW = {
  id: "pred1",
  fightId: "fi1",
  probFighterA: 0.65,
  confident: true,
  oneLine: "Pereira's striking volume tips the scales.",
  modelVersion: "1.0.0",
  calibrationBucket: "0.60-0.70",
  confidenceBand: "medium",
  generatedAt: new Date("2026-09-01T00:00:00Z"),
};
const CALIBRATION_ROW = {
  modelVersion: "1.0.0",
  weightClass: "Light Heavyweight",
  gender: "men",
  binMin: 0.6,
  binMax: 0.7,
  realizedRate: 0.67,
  sampleSize: 88,
};
const PREDICTION_OUTCOME_ROW = {
  fightId: "fi1",
  actualWinnerId: "fa",
  completedAt: new Date("2026-09-05T00:00:00Z"),
};
const SCHEDULED_FIGHT = { ...FIGHT, status: "scheduled" as const, winnerId: null, method: null };
const CANCELLED_FIGHT = { ...FIGHT, status: "cancelled" as const, winnerId: null, method: null };
const COMPLETED_FIGHTS = [
  { fighterAId: "fa", fighterBId: "fb", winnerId: "fa", method: "KO" },
  { fighterAId: "fc", fighterBId: "fa", winnerId: "fa", method: "Decision" },
  { fighterAId: "fa", fighterBId: "fd", winnerId: "fd", method: "Sub" },
  { fighterAId: "fb", fighterBId: "fe", winnerId: "fb", method: "Decision" },
];

beforeEach(() => {
  mockSelectQueue.length = 0;
  mockSelectDistinctQueue.length = 0;
  vi.clearAllMocks();
});

describe("getFightPageData", () => {
  it("returns null when matchupSlug has no '-vs-' separator", async () => {
    const result = await getFightPageData("ufc", "ufc-300", "no-separator");
    expect(result).toBeNull();
  });

  it("returns null when league not found", async () => {
    mockSelectQueue.push([]);
    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result).toBeNull();
  });

  it("returns null when event not found", async () => {
    mockSelectQueue.push([LEAGUE], []);
    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result).toBeNull();
  });

  it("returns null when fighterA slug absent from batch result", async () => {
    mockSelectQueue.push([LEAGUE], [EVENT], [FIGHTER_B]);
    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result).toBeNull();
  });

  it("returns null when fighterB slug absent from batch result", async () => {
    mockSelectQueue.push([LEAGUE], [EVENT], [FIGHTER_A]);
    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result).toBeNull();
  });

  it("returns null when fight row not found", async () => {
    mockSelectQueue.push([LEAGUE], [EVENT], [FIGHTER_A, FIGHTER_B], []);
    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result).toBeNull();
  });

  it("returns complete FightPageData on happy path", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result).not.toBeNull();
    expect(result!.fight.id).toBe("fi1");
    expect(result!.event.slug).toBe("ufc-300");
    expect(result!.league.slug).toBe("ufc");

    // FighterA: wins 2 (won as winner), losses 1
    expect(result!.fighterA.record.wins).toBe(2);
    expect(result!.fighterA.record.losses).toBe(1);
    expect(result!.fighterA.record.draws).toBe(0);

    // FighterB: wins 1, losses 1
    expect(result!.fighterB.record.wins).toBe(1);
    expect(result!.fighterB.record.losses).toBe(1);

    // Career stats mapped correctly
    expect(result!.fighterA.careerStats.sigStrikesLanded).toBe(300);
    expect(result!.fighterB.careerStats.sigStrikesLanded).toBe(200);
    expect(result!.fighterA.careerStats.knockdowns).toBe(8);

    // No prediction row in queue → prediction and calibration are null
    expect(result!.prediction).toBeNull();
    expect(result!.calibration).toBeNull();
  });

  it("uses rating_before from fight-specific history for both fighters when it exists", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [], // predictionRow
      [], // outcome (FIGHT.status is "completed")
      [
        { fighterId: "fa", ratingBefore: 1580 },
        { fighterId: "fb", ratingBefore: 1495 },
      ], // getPreFightRatings: historyRows
      [
        { fighterId: "fa", rating: 1650, ratedFights: 10 },
        { fighterId: "fb", rating: 1510, ratedFights: 10 },
      ] // getPreFightRatings: currentRows
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.fighterA.preFightRating).toBe(1580);
    expect(result!.fighterB.preFightRating).toBe(1495);
  });

  it("falls back to the current rating when no fight-specific history row exists", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [SCHEDULED_FIGHT],
      [STATS_A, STATS_B],
      [],
      [], // predictionRow
      [], // getPreFightRatings: historyRows — no row for this fight (scheduled)
      [{ fighterId: "fa", rating: 1650, ratedFights: 10 }] // getPreFightRatings: currentRows
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.fighterA.preFightRating).toBe(1650);
    expect(result!.fighterB.preFightRating).toBeNull();
  });

  it("falls back to zeroStats when fighter has no rounds rows", async () => {
    mockSelectQueue.push([LEAGUE], [EVENT], [FIGHTER_A, FIGHTER_B], [FIGHT], [], COMPLETED_FIGHTS);

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");
    expect(result!.fighterA.careerStats.sigStrikesLanded).toBe(0);
    expect(result!.fighterB.careerStats.knockdowns).toBe(0);
  });

  it("maps prediction and calibration rows to PredictionData and CalibrationData", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [PREDICTION_ROW],
      [CALIBRATION_ROW]
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.prediction).toEqual({
      probFighterA: 0.65,
      confident: true,
      oneLine: "Pereira's striking volume tips the scales.",
      modelVersion: "1.0.0",
      calibrationBucket: "0.60-0.70",
      generatedAt: new Date("2026-09-01T00:00:00Z"),
    });
    expect(result!.calibration).toEqual({ realizedRate: 0.67, sampleSize: 88 });
  });

  it("maps the recorded outcome row to PredictionOutcomeData for a completed fight", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [], // no prediction row
      [PREDICTION_OUTCOME_ROW]
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.outcome).toEqual({
      actualWinnerId: "fa",
      completedAt: new Date("2026-09-05T00:00:00Z"),
    });
  });

  it("returns outcome null when no outcome row exists for a completed fight", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [],
      []
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.outcome).toBeNull();
  });

  it("skips the outcome query entirely for a non-completed fight", async () => {
    // Sentinel: if the status === "completed" gate broke and an outcome query fired anyway, it
    // would wrongly consume this (it's the next item in the queue after predictionRow) and —
    // since it's truthy — `result.outcome` would become a non-null, garbage-shaped object
    // instead of staying null. getPreFightRatings' own 2 queries always run regardless of
    // status, so they are the real next consumers once the (correctly skipped) outcome step is
    // out of the way.
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [SCHEDULED_FIGHT],
      [STATS_A, STATS_B],
      [], // COMPLETED_FIGHTS
      [], // predictionRow query (step 7 always runs) — empty, no prediction
      [{ sentinel: true }], // would be consumed here if the outcome gate broke
      [] // getPreFightRatings: currentRows
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.outcome).toBeNull();
  });

  it("returns prediction null and calibration null when no prediction row exists", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      []
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.prediction).toBeNull();
    expect(result!.calibration).toBeNull();
  });

  it("picks the calibration row whose bucket contains the predicted probability, not just the first weight-class/gender match", async () => {
    // Three buckets share modelVersion + weightClass + gender — realistic,
    // since a weight class has one calibration row per probability bin.
    // PREDICTION_ROW.probFighterA is 0.65; only the 0.6-0.7 bucket should match.
    const WRONG_BUCKET_LOW = { ...CALIBRATION_ROW, binMin: 0.3, binMax: 0.4, realizedRate: 0.31 };
    const CORRECT_BUCKET = { ...CALIBRATION_ROW, binMin: 0.6, binMax: 0.7, realizedRate: 0.67 };
    const WRONG_BUCKET_HIGH = { ...CALIBRATION_ROW, binMin: 0.8, binMax: 0.9, realizedRate: 0.85 };

    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [PREDICTION_ROW],
      [WRONG_BUCKET_LOW, CORRECT_BUCKET, WRONG_BUCKET_HIGH]
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.calibration).toEqual({ realizedRate: 0.67, sampleSize: 88 });
  });

  it("returns calibration null when prediction exists but no calibration row matches", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [PREDICTION_ROW],
      []
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result!.prediction).not.toBeNull();
    expect(result!.calibration).toBeNull();
  });

  it("captures a non-fatal Sentry warning when a non-completed fight has no prediction row", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [SCHEDULED_FIGHT],
      [STATS_A, STATS_B],
      [],
      [] // predictionRow query — empty, no prediction
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(captureMessage).toHaveBeenCalledTimes(1);
    const [message, context] = vi.mocked(captureMessage).mock.calls[0]!;
    expect(message).toBe("ml_prediction_unavailable");
    expect(context).toMatchObject({
      level: "warning",
      tags: { fightId: "fi1" },
      extra: { fightStatus: "scheduled" },
    });
    expect((context as { extra: { requestId: string } }).extra.requestId).toEqual(
      expect.any(String)
    );
  });

  it("does not capture Sentry when a cancelled fight has no prediction row (will never get one)", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [CANCELLED_FIGHT],
      [STATS_A, STATS_B],
      [],
      [] // predictionRow query — empty, no prediction
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("does not capture Sentry when a completed fight has no prediction row (permanent historical state, not a degradation signal)", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT], // status: "completed"
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS,
      [], // predictionRow query — empty, no prediction
      [] // outcome query (runs — fight is completed)
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("does not capture Sentry when a non-completed fight has a prediction row", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [SCHEDULED_FIGHT],
      [STATS_A, STATS_B],
      [],
      [PREDICTION_ROW],
      [CALIBRATION_ROW]
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("swallows a failure from the Sentry call itself without throwing", async () => {
    vi.mocked(captureMessage).mockImplementationOnce(() => {
      throw new Error("sentry misconfigured");
    });
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [SCHEDULED_FIGHT],
      [STATS_A, STATS_B],
      [],
      []
    );

    const result = await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(result).not.toBeNull();
    expect(result!.prediction).toBeNull();
  });

  it("calls cacheTag with events, predictions, ratings, and fight fine tag", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(cacheTag).toHaveBeenCalledWith(
      "events",
      "predictions",
      "ratings",
      "fight:ufc-300:alex-pereira-vs-jiri-prochazka"
    );
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [EVENT],
      [FIGHTER_A, FIGHTER_B],
      [FIGHT],
      [STATS_A, STATS_B],
      COMPLETED_FIGHTS
    );

    await getFightPageData("ufc", "ufc-300", "alex-pereira-vs-jiri-prochazka");

    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});

// ── deriveGenderFromWeightClass ───────────────────────────────────────────────

describe("deriveGenderFromWeightClass", () => {
  it("returns 'women' when weightClass contains \"Women's\"", () => {
    expect(deriveGenderFromWeightClass("Women's Strawweight")).toBe("women");
  });

  it("returns 'men' for a men's weight class", () => {
    expect(deriveGenderFromWeightClass("Lightweight")).toBe("men");
  });

  it("returns 'men' when weightClass is null", () => {
    expect(deriveGenderFromWeightClass(null)).toBe("men");
  });

  it("returns 'men' when weightClass is undefined", () => {
    expect(deriveGenderFromWeightClass(undefined)).toBe("men");
  });
});

// ── isInCalibrationBucket ─────────────────────────────────────────────────────

describe("isInCalibrationBucket", () => {
  it("matches when probability falls strictly inside [binMin, binMax)", () => {
    expect(isInCalibrationBucket(0.65, 0.6, 0.7)).toBe(true);
  });

  it("matches at the lower boundary (inclusive)", () => {
    expect(isInCalibrationBucket(0.6, 0.6, 0.7)).toBe(true);
  });

  it("does not match at the upper boundary of a non-terminal bucket (exclusive)", () => {
    expect(isInCalibrationBucket(0.7, 0.6, 0.7)).toBe(false);
  });

  it("matches at the upper boundary when binMax is 1 (top bucket, inclusive)", () => {
    expect(isInCalibrationBucket(1.0, 0.9, 1.0)).toBe(true);
  });

  it("does not match probabilities outside the bucket", () => {
    expect(isInCalibrationBucket(0.5, 0.6, 0.7)).toBe(false);
    expect(isInCalibrationBucket(0.75, 0.6, 0.7)).toBe(false);
  });
});

// ── getSitemapFights ──────────────────────────────────────────────────────────

const SITEMAP_FIGHT_ROW = {
  fighterASlug: "alex-pereira",
  fighterBSlug: "jiri-prochazka",
  eventSlug: "ufc-300",
  leagueSlug: "ufc",
  updatedAt: new Date("2025-04-12T23:00:00Z"),
};

describe("getSitemapFights", () => {
  it("returns mapped SitemapFightEntry array", async () => {
    mockSelectQueue.push([SITEMAP_FIGHT_ROW]);
    const result = await getSitemapFights();
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(SITEMAP_FIGHT_ROW);
  });

  it("returns empty array when no fights exist", async () => {
    mockSelectQueue.push([]);
    const result = await getSitemapFights();
    expect(result).toEqual([]);
  });

  it("calls cacheTag with 'events'", async () => {
    mockSelectQueue.push([]);
    await getSitemapFights();
    expect(cacheTag).toHaveBeenCalledWith("events");
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectQueue.push([]);
    await getSitemapFights();
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});

// ── getSitemapWeightClasses ───────────────────────────────────────────────────

describe("getSitemapWeightClasses", () => {
  it("returns rows with non-null weightClass", async () => {
    mockSelectDistinctQueue.push([
      { weightClass: "Light Heavyweight", leagueSlug: "ufc" },
      { weightClass: "Welterweight", leagueSlug: "ufc" },
    ]);
    const result = await getSitemapWeightClasses();
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ weightClass: "Light Heavyweight", leagueSlug: "ufc" });
  });

  it("filters out rows where weightClass is null", async () => {
    mockSelectDistinctQueue.push([
      { weightClass: null, leagueSlug: "ufc" },
      { weightClass: "Heavyweight", leagueSlug: "ufc" },
    ]);
    const result = await getSitemapWeightClasses();
    expect(result).toHaveLength(1);
    expect(result[0]!.weightClass).toBe("Heavyweight");
  });

  it("returns empty array when no fights have a weight class", async () => {
    mockSelectDistinctQueue.push([]);
    const result = await getSitemapWeightClasses();
    expect(result).toEqual([]);
  });

  it("calls cacheTag with 'events'", async () => {
    mockSelectDistinctQueue.push([]);
    await getSitemapWeightClasses();
    expect(cacheTag).toHaveBeenCalledWith("events");
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectDistinctQueue.push([]);
    await getSitemapWeightClasses();
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});
