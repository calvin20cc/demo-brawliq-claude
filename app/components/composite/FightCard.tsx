import Link from "next/link";

import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { PredictionBar, PredictionBarSkeleton } from "@/app/components/atomic/PredictionBar";
import { PredictionWhy } from "@/app/components/atomic/PredictionWhy";
import { cn } from "@/app/lib/utils/cn";

export interface FightCardFighter {
  name: string;
  slug: string;
  avatarSrc?: string;
}

export interface FightCardPrediction {
  probability?: number;
  favoredFighterName?: string;
  confident?: boolean;
  oneLine?: string | null;
  favoredWon?: boolean;
}

export interface FightCardProps {
  fighterA: FightCardFighter;
  fighterB: FightCardFighter;
  league: string;
  weightClass: string;
  eventDate?: Date | null;
  status: "scheduled" | "completed" | "cancelled";
  result?: {
    winnerName: string | null;
    method?: string | null;
    endRound?: number | null;
  };
  prediction?: FightCardPrediction | null;
  className?: string;
}

type FightState = "upcoming" | "this-week" | "past";

function deriveFightState(
  status: FightCardProps["status"],
  eventDate: Date | null | undefined
): FightState {
  if (status === "completed" || status === "cancelled") return "past";
  if (!eventDate) return "upcoming";
  const now = new Date();
  if (eventDate <= now) return "past";
  const sevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (eventDate <= sevenDays) return "this-week";
  return "upcoming";
}

function buildResultLine(result: FightCardProps["result"]): string | null {
  if (!result) return null;
  if (!result.winnerName) return "Draw";
  const parts: string[] = [result.winnerName];
  if (result.method != null) parts.push(result.method);
  if (result.endRound) parts.push(`R${result.endRound}`);
  return parts.join(" · ");
}

export function FightCard({
  fighterA,
  fighterB,
  league,
  weightClass,
  eventDate,
  status,
  result,
  prediction,
  className,
}: FightCardProps) {
  const state = deriveFightState(status, eventDate);
  const resultLine = buildResultLine(result);

  return (
    <div
      className={cn(
        "bg-surface hover:bg-surface-2 border border-border flex flex-col gap-3 rounded p-4 transition-colors",
        state === "this-week" && "ring-1 ring-brand-gold",
        state === "past" && "opacity-75",
        className
      )}
    >
      {/* Fighter matchup row */}
      <div className="flex items-center gap-2">
        {/* Fighter A */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
          <FighterAvatar src={fighterA.avatarSrc} name={fighterA.name} size={40} />
          <Link
            href={`/${league}/fighter/${fighterA.slug}`}
            className="text-text hover:text-brand-gold text-body-sm font-medium truncate max-w-full transition-colors"
          >
            {fighterA.name}
          </Link>
        </div>

        {/* VS separator */}
        <span className="text-text-muted font-mono text-[11px] shrink-0 uppercase tracking-[0.1em]">
          vs
        </span>

        {/* Fighter B */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
          <FighterAvatar src={fighterB.avatarSrc} name={fighterB.name} size={40} />
          <Link
            href={`/${league}/fighter/${fighterB.slug}`}
            className="text-text hover:text-brand-gold text-body-sm font-medium truncate max-w-full transition-colors"
          >
            {fighterB.name}
          </Link>
        </div>
      </div>

      {/* Prediction */}
      <PredictionBar
        variant={status === "completed" ? "result" : "inline"}
        probability={prediction?.probability}
        favoredFighterName={prediction?.favoredFighterName}
        confident={prediction?.confident}
        favoredWon={prediction?.favoredWon}
      />
      <PredictionWhy
        text={prediction && prediction.confident !== false ? prediction.oneLine : undefined}
      />

      {/* Matchup caption: weight class + result */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase">
          {weightClass}
        </span>
        {resultLine && <span className="text-text-muted text-body-sm">{resultLine}</span>}
      </div>
    </div>
  );
}

export function FightCardSkeleton() {
  return (
    <div aria-hidden="true" className="bg-surface flex flex-col gap-3 rounded p-4">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 flex-col items-center gap-1">
          <FighterAvatarSkeleton size={40} />
          <span className="bg-surface-2 h-3 w-20 animate-pulse rounded" />
        </div>
        <span className="bg-surface-2 h-3 w-4 animate-pulse rounded" />
        <div className="flex flex-1 flex-col items-center gap-1">
          <FighterAvatarSkeleton size={40} />
          <span className="bg-surface-2 h-3 w-20 animate-pulse rounded" />
        </div>
      </div>
      <PredictionBarSkeleton variant="inline" />
      <span className="bg-surface-2 h-3 w-24 animate-pulse rounded" />
    </div>
  );
}
