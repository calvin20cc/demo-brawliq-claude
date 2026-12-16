// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ selectResults: [] as unknown[][] }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/client", () => {
  // Each db.select().from().where()[.orderBy()] resolves to the next queued result set.
  const next = () => Promise.resolve(m.selectResults.shift() ?? []);
  const chain: Record<string, unknown> = {};
  chain.from = () => chain;
  // Lazy: only the awaited/ordered call consumes a result set.
  chain.where = () => ({
    orderBy: () => next(),
    then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => next().then(res, rej),
  });
  return { db: { select: () => chain } };
});

import { loadPredictionsAndOutcomes } from "./fight-enrichment";

const pred = (over: Record<string, unknown>) => ({
  fightId: "f1",
  probFighterA: 0.6,
  confident: true,
  oneLine: "x",
  modelVersion: "1",
  calibrationBucket: "0.60-0.70",
  generatedAt: new Date("2026-01-01"),
  ...over,
});

beforeEach(() => {
  m.selectResults = [];
});

describe("loadPredictionsAndOutcomes", () => {
  it("keeps the FIRST (latest, DB-ordered) prediction per fight", async () => {
    m.selectResults = [[pred({ probFighterA: 0.9 }), pred({ probFighterA: 0.1 })], []];
    const { predictionByFightId } = await loadPredictionsAndOutcomes([
      { id: "f1", status: "scheduled" },
    ]);
    expect(predictionByFightId.get("f1")?.probFighterA).toBe(0.9);
  });

  it("returns empty maps without querying for an empty fight list", async () => {
    m.selectResults = [[pred({})]]; // would be consumed if a query ran
    const out = await loadPredictionsAndOutcomes([]);
    expect(out.predictionByFightId.size).toBe(0);
    expect(out.outcomeByFightId.size).toBe(0);
    expect(m.selectResults).toHaveLength(1);
  });

  it("does not query outcomes when no fight is completed", async () => {
    m.selectResults = [[]];
    const { outcomeByFightId } = await loadPredictionsAndOutcomes([
      { id: "f1", status: "scheduled" },
    ]);
    expect(outcomeByFightId.size).toBe(0);
    expect(m.selectResults).toHaveLength(0); // only the prediction query consumed a result set
  });

  it("maps outcomes for completed fights", async () => {
    const completedAt = new Date("2026-02-01");
    m.selectResults = [[], [{ fightId: "f2", actualWinnerId: "fa", completedAt }]];
    const { outcomeByFightId } = await loadPredictionsAndOutcomes([
      { id: "f2", status: "completed" },
    ]);
    expect(outcomeByFightId.get("f2")).toEqual({ actualWinnerId: "fa", completedAt });
  });
});
