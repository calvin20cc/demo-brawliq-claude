import { cn } from "@/app/lib/utils/cn";

export interface NoConfidentPickProps {
  /** Optional override message, e.g. for "temporarily unavailable" variant (Story 4.10). */
  message?: string;
  className?: string;
}

const DEFAULT_MESSAGE = "BrawlIQ doesn't have a confident pick on this one.";
const SUB_LINE = "Prediction withheld when confidence < 55%.";

export function NoConfidentPick({ message, className }: NoConfidentPickProps) {
  return (
    <div className={cn("w-full", className)}>
      <p className="font-display text-body text-text-muted italic">{message || DEFAULT_MESSAGE}</p>
      <p className="font-mono text-[10px] text-text-muted mt-0.5">{SUB_LINE}</p>
    </div>
  );
}
