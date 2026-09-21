import { cn } from "@/app/lib/utils/cn";

export interface ProbabilityBadgeProps {
  /** 0–1 probability. Displayed as an integer percentage. */
  probability: number;
  variant?: "large" | "inline" | "mini";
  className?: string;
}

const variantStyles: Record<NonNullable<ProbabilityBadgeProps["variant"]>, string> = {
  large: "px-3 py-1 text-body-sm",
  inline: "px-2 py-0.5 text-[12px]",
  mini: "px-1.5 py-0.5 text-[10px]",
};

export function ProbabilityBadge({
  probability,
  variant = "inline",
  className,
}: ProbabilityBadgeProps) {
  if (!isFinite(probability)) return null;
  const pct = Math.round(probability * 100);
  return (
    <span
      role="img"
      aria-label={`${pct}% probability`}
      className={cn(
        "bg-surface-2 rounded-full font-mono tabular-nums text-text",
        variantStyles[variant],
        className
      )}
    >
      {pct}%
    </span>
  );
}
