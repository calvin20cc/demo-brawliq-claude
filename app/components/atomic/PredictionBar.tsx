import { cn } from "@/app/lib/utils/cn";

export interface PredictionBarProps {
  /** 0–1 win probability for the favored fighter. Not rendered until Epic 4. */
  probability?: number;
  variant?: "large" | "inline";
  className?: string;
}

export function PredictionBar({ variant = "inline", className }: PredictionBarProps) {
  return (
    <div
      role="img"
      aria-label="Prediction coming with the ML rollout"
      className={cn(
        "bg-surface-2 w-full rounded-full",
        variant === "large" ? "h-3" : "h-1.5",
        className
      )}
    />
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
