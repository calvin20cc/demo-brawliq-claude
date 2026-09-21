import { cn } from "@/app/lib/utils/cn";

import { NoConfidentPick } from "./NoConfidentPick";

export interface PredictionBarProps {
  /** 0–1 win probability for the favored fighter. Omit to render empty placeholder. */
  probability?: number;
  /** Name used in the aria-label. */
  favoredFighterName?: string;
  /** Confidence band lower bound, 0–1 (from predictions.confidence_band JSON). */
  confidenceLow?: number;
  /** Confidence band upper bound, 0–1 (from predictions.confidence_band JSON). */
  confidenceHigh?: number;
  /** From predictions.confident — false renders NoConfidentPick on the large variant. */
  confident?: boolean;
  variant?: "large" | "inline" | "result";
  className?: string;
}

function buildAriaLabel(
  probability: number | undefined,
  favoredFighterName: string | undefined
): string {
  if (probability === undefined || !isFinite(probability))
    return "Prediction coming with the ML rollout.";
  const pct = Math.min(100, Math.max(0, Math.round(probability * 100)));
  const fighter = favoredFighterName ?? "the favored fighter";
  return `BrawlIQ favors ${fighter} with ${pct}% probability.`;
}

export function PredictionBar({
  probability,
  favoredFighterName,
  confidenceLow,
  confidenceHigh,
  confident,
  variant = "inline",
  className,
}: PredictionBarProps) {
  const height = variant === "large" || variant === "result" ? "h-3" : "h-1.5";

  // No-confident-pick: large variant only; inline always shows the bar.
  if (confident === false && variant === "large") {
    return <NoConfidentPick className={className} />;
  }

  const ariaLabel = buildAriaLabel(probability, favoredFighterName);
  const filledPct =
    probability !== undefined ? Math.min(100, Math.max(0, Math.round(probability * 100))) : 0;
  const showFill = probability !== undefined && isFinite(probability);
  const showBand = showFill && confidenceLow !== undefined && confidenceHigh !== undefined;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className={cn("relative bg-prediction-other w-full rounded-full", height, className)}
    >
      {showFill && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-prediction-favored rounded-full"
          style={{ width: `${filledPct}%` }}
        />
      )}
      {showBand && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 bg-prediction-confidence rounded-full"
          style={{
            left: `${Math.max(0, Math.round(confidenceLow! * 100))}%`,
            width: `${Math.max(0, Math.round((confidenceHigh! - confidenceLow!) * 100))}%`,
          }}
        />
      )}
    </div>
  );
}

export function PredictionBarSkeleton({ variant = "inline" }: { variant?: "large" | "inline" }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-surface-2 w-full animate-pulse rounded-full",
        variant === "large" ? "h-3" : "h-1.5"
      )}
    />
  );
}
