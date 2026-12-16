import { describe, expect, it } from "vitest";

import type { EventFight } from "@/app/lib/db/queries/events";

import { buildFightCardProps } from "./fightCardProps";

const A = { id: "fa", fullName: "Alex Pereira", slug: "alex-pereira" };
const B = { id: "fb", fullName: "Jiri Prochazka", slug: "jiri-prochazka" };

function ef(overrides: Record<string, unknown> & { fight?: Record<string, unknown> } = {}) {
  const { fight, ...rest } = overrides;
  return {
    fight: {
      id: "fi",
      status: "scheduled",
      fighterAId: "fa",
      fighterBId: "fb",
      winnerId: null,
      method: null,
      endRound: null,
      ...fight,
    },
    fighterA: A,
    fighterB: B,
    prediction: null,
    outcome: null,
    ...rest,
  } as unknown as EventFight;
}

const PREDICTION = {
  probFighterA: 0.65,
  confident: true,
  oneLine: "Volume tips the scales.",
  modelVersion: "1.0.0",
  calibrationBucket: "0.60-0.70",
  generatedAt: new Date("2026-09-01T00:00:00Z"),
};

describe("buildFightCardProps", () => {
  it("scheduled fight without a prediction → no result, no prediction", () => {
    expect(buildFightCardProps(ef())).toEqual({ result: undefined, prediction: undefined });
  });

  it("scheduled fight with a prediction maps the favored fighter and never sets favoredWon", () => {
    const { prediction, result } = buildFightCardProps(ef({ prediction: PREDICTION }));
    expect(result).toBeUndefined();
    expect(prediction).toMatchObject({
      confident: true,
      oneLine: "Volume tips the scales.",
      favoredFighterName: "Alex Pereira",
    });
    expect(prediction?.favoredWon).toBeUndefined();
  });

  it("completed fight maps winner name, method and end round", () => {
    const { result } = buildFightCardProps(
      ef({ fight: { status: "completed", winnerId: "fb", method: "KO", endRound: 2 } })
    );
    expect(result).toEqual({ winnerName: "Jiri Prochazka", method: "KO", endRound: 2 });
  });

  it("completed fight with no winner is a draw (winnerName null)", () => {
    const { result } = buildFightCardProps(ef({ fight: { status: "completed", winnerId: null } }));
    expect(result?.winnerName).toBeNull();
  });

  it("sets favoredWon only for a graded completed fight (prediction generated before the outcome)", () => {
    const graded = buildFightCardProps(
      ef({
        fight: { status: "completed", winnerId: "fa" },
        prediction: PREDICTION,
        outcome: { actualWinnerId: "fa", completedAt: new Date("2026-10-01T00:00:00Z") },
      })
    );
    expect(graded.prediction?.favoredWon).toBe(true);

    const ungraded = buildFightCardProps(
      ef({ fight: { status: "completed", winnerId: "fa" }, prediction: PREDICTION, outcome: null })
    );
    expect(ungraded.prediction?.favoredWon).toBeUndefined();
  });
});
