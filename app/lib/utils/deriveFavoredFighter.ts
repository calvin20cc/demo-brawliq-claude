export function deriveFavoredFighter(
  probFighterA: number,
  fighterAName: string,
  fighterBName: string
): { probability: number; favoredFighterName: string } {
  return probFighterA >= 0.5
    ? { probability: probFighterA, favoredFighterName: fighterAName }
    : { probability: 1 - probFighterA, favoredFighterName: fighterBName };
}
