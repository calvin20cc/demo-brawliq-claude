import { cn } from "@/app/lib/utils/cn";

export interface CalibrationLineProps {
  /** Weight class label, e.g. "featherweight" or "Women's strawweight". */
  subset?: string | null;
  /** Fraction 0–1 (from model_calibration.realized_rate). */
  realizedRate?: number | null;
  /** From model_calibration.sample_size. */
  sampleSize?: number | null;
  className?: string;
}

const LOW_DATA_THRESHOLD = 20;

export function CalibrationLine({
  subset,
  realizedRate,
  sampleSize,
  className,
}: CalibrationLineProps) {
  if (!subset || realizedRate == null || sampleSize == null || sampleSize <= 0) return null;

  const pct = Math.round(Math.min(1, Math.max(0, realizedRate)) * 100);
  const isLowData = sampleSize < LOW_DATA_THRESHOLD;

  return (
    <p
      className={cn("font-mono text-[10px] text-text-muted", isLowData && "opacity-60", className)}
    >
      {`Calibration: ${pct}% on ${subset} · n=${sampleSize}`}
      {isLowData && " (low data)"}
    </p>
  );
}
