import type { FightCardProps } from "@/app/components/composite/FightCard";
import type { EventFight } from "@/app/lib/db/queries/events";
import {
  deriveFavoredFighter,
  deriveFavoredWon,
  isPredictionGraded,
} from "@/app/lib/utils/deriveFavoredFighter";

// Maps an enriched fight (fight + both fighters + latest prediction + outcome) to the optional
// `result` / `prediction` props of <FightCard>. Shared by the event page and the /home view so a
// fight reads identically everywhere (extracted from EventPageTemplate, behavior unchanged).
export function buildFightCardProps(ef: EventFight): Pick<FightCardProps, "result" | "prediction"> {
  const result: FightCardProps["result"] =
    ef.fight.status === "completed"
      ? {
          // winnerId null → Draw; FightCard.buildResultLine handles this
          winnerName: ef.fight.winnerId
            ? ef.fight.winnerId === ef.fight.fighterAId
              ? ef.fighterA.fullName
              : ef.fighterB.fullName
            : null,
          method: ef.fight.method ?? undefined,
          endRound: ef.fight.endRound ?? undefined,
        }
      : undefined;

  const prediction: FightCardProps["prediction"] = ef.prediction
    ? {
        ...deriveFavoredFighter(
          ef.prediction.probFighterA,
          ef.fighterA.fullName,
          ef.fighterB.fullName
        ),
        confident: ef.prediction.confident,
        oneLine: ef.prediction.oneLine,
        favoredWon:
          ef.fight.status === "completed" && isPredictionGraded(ef.prediction, ef.outcome)
            ? (deriveFavoredWon(
                ef.prediction.probFighterA,
                ef.fighterA.id,
                ef.fighterB.id,
                ef.outcome!.actualWinnerId
              ) ?? undefined)
            : undefined,
      }
    : undefined;

  return { result, prediction };
}
