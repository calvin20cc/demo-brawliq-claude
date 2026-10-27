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

vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeChain(mockSelectQueue.shift() ?? [])),
  },
}));

import { cacheLife, cacheTag } from "next/cache";
import { getCalibrationPageData } from "./calibration";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "l1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHT_LHW_1 = {
  id: "f1",
  weightClass: "Light Heavyweight",
  fighterAId: "fa1",
  fighterBId: "fb1",
};
const FIGHT_LHW_2 = {
  id: "f2",
  weightClass: "Light Heavyweight",
  fighterAId: "fa2",
  fighterBId: "fb2",
};
const FIGHT_WSW = {
  id: "f3",
  weightClass: "Women's Strawweight",
  fighterAId: "fa3",
  fighterBId: "fb3",
};
const FIGHT_NO_WEIGHT_CLASS = {
  id: "f4",
  weightClass: null,
  fighterAId: "fa4",
  fighterBId: "fb4",
};

function prediction(fightId: string, probFighterA: number, generatedAt: Date, confident = true) {
  return { id: `pred-${fightId}`, fightId, probFighterA, confident, generatedAt };
}

function outcome(fightId: string, actualWinnerId: string | null, completedAt: Date) {
  return { fightId, actualWinnerId, completedAt };
}

const EARLY = new Date("2026-01-01T00:00:00Z");
const LATE = new Date("2026-01-02T00:00:00Z");

beforeEach(() => {
  mockSelectQueue.length = 0;
  vi.clearAllMocks();
});

describe("getCalibrationPageData", () => {
  it("returns null when league not found", async () => {
    mockSelectQueue.push([]);
    const result = await getCalibrationPageData("ufc");
    expect(result).toBeNull();
  });

  it("returns zeroed data with no queries beyond fights when league has no completed fights", async () => {
    mockSelectQueue.push([LEAGUE], []);
    const result = await getCalibrationPageData("ufc");
    expect(result).toEqual({ overallCorrect: 0, overallGraded: 0, buckets: [] });
    expect(mockSelectQueue).toEqual([]); // no leftover queries — predictions/outcomes never queried
  });

  it("computes overall and per-weight-class correct/graded counts from graded fights only", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHT_LHW_1, FIGHT_LHW_2, FIGHT_WSW],
      [
        prediction("f1", 0.7, EARLY), // favored = fighterA (fa1); winner fa1 -> correct
        prediction("f2", 0.3, EARLY), // favored = fighterB (fb2); winner fa2 -> incorrect
        prediction("f3", 0.6, EARLY), // favored = fighterA (fa3); winner fa3 -> correct
      ],
      [outcome("f1", "fa1", LATE), outcome("f2", "fa2", LATE), outcome("f3", "fa3", LATE)]
    );

    const result = await getCalibrationPageData("ufc");

    expect(result).toEqual({
      overallCorrect: 2,
      overallGraded: 3,
      buckets: [
        { weightClass: "Light Heavyweight", correct: 1, graded: 2 },
        { weightClass: "Women's Strawweight", correct: 1, graded: 1 },
      ],
    });
  });

  it("excludes non-graded predictions (confident:false, draw/no-contest, or generated after the outcome)", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHT_LHW_1, FIGHT_LHW_2, FIGHT_WSW],
      [
        prediction("f1", 0.7, EARLY, false), // confident:false -> not graded
        prediction("f2", 0.3, EARLY), // draw (actualWinnerId null) -> not graded
        prediction("f3", 0.6, LATE), // generated AFTER outcome.completedAt -> not graded
      ],
      [outcome("f1", "fa1", LATE), outcome("f2", null, LATE), outcome("f3", "fa3", EARLY)]
    );

    const result = await getCalibrationPageData("ufc");

    expect(result).toEqual({ overallCorrect: 0, overallGraded: 0, buckets: [] });
  });

  it("counts a graded prediction toward the overall tally even when the fight has no weightClass, but not toward any bucket", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHT_NO_WEIGHT_CLASS],
      [prediction("f4", 0.8, EARLY)],
      [outcome("f4", "fa4", LATE)]
    );

    const result = await getCalibrationPageData("ufc");

    expect(result).toEqual({ overallCorrect: 1, overallGraded: 1, buckets: [] });
  });

  it("reduces multiple prediction rows per fight to the latest by generatedAt/id (mirrors events.ts)", async () => {
    const OLD_WRONG = {
      id: "pred-old",
      fightId: "f1",
      probFighterA: 0.2,
      confident: true,
      generatedAt: EARLY,
    };
    const NEW_RIGHT = {
      id: "pred-new",
      fightId: "f1",
      probFighterA: 0.9,
      confident: true,
      generatedAt: LATE,
    };
    // Query layer orders DESC by generatedAt/id — newest first, as events.ts's own query does.
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHT_LHW_1],
      [NEW_RIGHT, OLD_WRONG],
      [outcome("f1", "fa1", new Date("2026-01-03T00:00:00Z"))]
    );

    const result = await getCalibrationPageData("ufc");

    // NEW_RIGHT favors fighterA (0.9 >= 0.5) and fa1 won -> correct
    expect(result?.overallCorrect).toBe(1);
    expect(result?.overallGraded).toBe(1);
  });

  it("sorts buckets alphabetically by weight class", async () => {
    mockSelectQueue.push(
      [LEAGUE],
      [FIGHT_WSW, FIGHT_LHW_1],
      [prediction("f3", 0.6, EARLY), prediction("f1", 0.7, EARLY)],
      [outcome("f3", "fa3", LATE), outcome("f1", "fa1", LATE)]
    );

    const result = await getCalibrationPageData("ufc");

    expect(result?.buckets.map((b) => b.weightClass)).toEqual([
      "Light Heavyweight",
      "Women's Strawweight",
    ]);
  });

  it("calls cacheTag with 'events' and 'predictions'", async () => {
    mockSelectQueue.push([LEAGUE], []);
    await getCalibrationPageData("ufc");
    expect(cacheTag).toHaveBeenCalledWith("events", "predictions");
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectQueue.push([LEAGUE], []);
    await getCalibrationPageData("ufc");
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});
