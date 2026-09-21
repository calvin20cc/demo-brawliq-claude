import { cn } from "@/app/lib/utils/cn";

export interface PredictionWhyProps {
  /** Null or undefined renders nothing (Absent state). */
  text?: string | null;
  isLoading?: boolean;
  className?: string;
}

export function PredictionWhy({ text, isLoading, className }: PredictionWhyProps) {
  if (isLoading) {
    return (
      <div
        aria-hidden="true"
        className={cn("bg-surface-2 animate-pulse h-5 w-48 rounded", className)}
      />
    );
  }

  if (!text) return null;

  return (
    <p
      className={cn(
        "font-display italic text-body text-text border-l-2 border-brand-gold pl-3",
        className
      )}
    >
      {text}
    </p>
  );
}
