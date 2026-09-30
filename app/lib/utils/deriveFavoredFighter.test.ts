import { describe, expect, it } from "vitest";

import { deriveFavoredFighter, deriveFavoredWon, isPredictionGraded } from "./deriveFavoredFighter";

describe("deriveFavoredFighter", () => {
  it("favors fighter A when probFighterA >= 0.5", () => {
    const result = deriveFavoredFighter(0.65, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.65, favoredFighterName: "Alex Pereira" });
  });

  it("favors fighter B and inverts probability when probFighterA < 0.5", () => {
    const result = deriveFavoredFighter(0.35, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.65, favoredFighterName: "Jiri Prochazka" });
  });

  it("favors fighter A at the exact 0.5 boundary", () => {
    const result = deriveFavoredFighter(0.5, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.5, favoredFighterName: "Alex Pereira" });
  });
});

describe("deriveFavoredWon", () => {
  it("returns true when the favored fighter (A) actually won", () => {
    expect(deriveFavoredWon(0.65, "fa", "fb", "fa")).toBe(true);
  });

  it("returns true when the favored fighter (B, probFighterA < 0.5) actually won", () => {
    expect(deriveFavoredWon(0.35, "fa", "fb", "fb")).toBe(true);
  });

  it("returns false when the non-favored fighter won", () => {
    expect(deriveFavoredWon(0.65, "fa", "fb", "fb")).toBe(false);
  });

  it("returns null for a draw/no-contest (actualWinnerId === null)", () => {
    expect(deriveFavoredWon(0.65, "fa", "fb", null)).toBeNull();
  });
});

describe("isPredictionGraded", () => {
  const PREDICTION = { confident: true, generatedAt: new Date("2026-09-01T00:00:00Z") };
  const OUTCOME = { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") };

  it("returns true when confident, decisive, and generated before the outcome", () => {
    expect(isPredictionGraded(PREDICTION, OUTCOME)).toBe(true);
  });

  it("returns false when prediction is null", () => {
    expect(isPredictionGraded(null, OUTCOME)).toBe(false);
  });

  it("returns false when outcome is null", () => {
    expect(isPredictionGraded(PREDICTION, null)).toBe(false);
  });

  it("returns false when confident is false", () => {
    expect(isPredictionGraded({ ...PREDICTION, confident: false }, OUTCOME)).toBe(false);
  });

  it("returns false for a draw/no-contest (actualWinnerId === null)", () => {
    expect(isPredictionGraded(PREDICTION, { ...OUTCOME, actualWinnerId: null })).toBe(false);
  });

  it("returns false when the prediction was generated after the outcome was recorded", () => {
    const postHocPrediction = { confident: true, generatedAt: new Date("2026-09-10T00:00:00Z") };
    expect(isPredictionGraded(postHocPrediction, OUTCOME)).toBe(false);
  });

  it("returns false when generatedAt exactly equals completedAt", () => {
    const samePrediction = { confident: true, generatedAt: OUTCOME.completedAt };
    expect(isPredictionGraded(samePrediction, OUTCOME)).toBe(false);
  });
});
