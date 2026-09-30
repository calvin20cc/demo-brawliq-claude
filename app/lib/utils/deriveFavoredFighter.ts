export function deriveFavoredFighter(
  probFighterA: number,
  fighterAName: string,
  fighterBName: string
): { probability: number; favoredFighterName: string } {
  return probFighterA >= 0.5
    ? { probability: probFighterA, favoredFighterName: fighterAName }
    : { probability: 1 - probFighterA, favoredFighterName: fighterBName };
}

// Whether the model's favored fighter actually won. `null` when the outcome
// is a draw/no-contest (actualWinnerId === null) — not gradeable either way.
export function deriveFavoredWon(
  probFighterA: number,
  fighterAId: string,
  fighterBId: string,
  actualWinnerId: string | null
): boolean | null {
  if (actualWinnerId === null) return null;
  const favoredId = probFighterA >= 0.5 ? fighterAId : fighterBId;
  return actualWinnerId === favoredId;
}

// Whether a prediction is eligible to be graded (counted in a "BrawlIQ went
// X/Y" tally, or shown a won/lost marker on an individual card). A prediction
// is graded only when: it wasn't a suppressed "no confident pick"; the fight
// has a decisive outcome (draws/no-contests are excluded — neither a hit nor
// a miss); and the prediction was generated before the outcome was recorded
// (excludes a prediction generated from/after an already-known result, or a
// later model re-run that would otherwise retroactively flip an
// already-graded verdict).
export function isPredictionGraded(
  prediction: { confident: boolean; generatedAt: Date } | null | undefined,
  outcome: { actualWinnerId: string | null; completedAt: Date } | null | undefined
): boolean {
  return (
    !!prediction &&
    !!outcome &&
    prediction.confident !== false &&
    outcome.actualWinnerId !== null &&
    prediction.generatedAt < outcome.completedAt
  );
}
