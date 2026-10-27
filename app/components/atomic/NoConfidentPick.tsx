import { cn } from "@/app/lib/utils/cn";

export interface NoConfidentPickProps {
  /** Optional override message, e.g. for "temporarily unavailable" variant (Story 4.10). */
  message?: string;
  /**
   * Optional override sub-line. When `message` is customized and this is omitted, no
   * sub-line renders — the default confidence-threshold sub-line only pairs with the
   * default message (Story 4.10: it would be factually wrong alongside e.g. "temporarily
   * unavailable"). Passing "" renders nothing, same as omitting this prop entirely.
   */
  subMessage?: string;
  className?: string;
}

const DEFAULT_MESSAGE = "BrawlIQ doesn't have a confident pick on this one.";
const SUB_LINE = "Prediction withheld when confidence < 55%.";

export function NoConfidentPick({ message, subMessage, className }: NoConfidentPickProps) {
  const subLine = subMessage !== undefined ? subMessage : message ? undefined : SUB_LINE;

  return (
    <div className={cn("w-full", className)}>
      <p className="font-display text-body text-text-muted italic">{message || DEFAULT_MESSAGE}</p>
      {subLine && <p className="font-mono text-[10px] text-text-muted mt-0.5">{subLine}</p>}
    </div>
  );
}
