export function parseCalibrationBucket(
  bucket: string
): { confidenceLow: number; confidenceHigh: number } | null {
  const parts = bucket.split("-");
  if (parts.length !== 2) return null;
  const lo = Number(parts[0]);
  const hi = Number(parts[1]);
  if (!isFinite(lo) || !isFinite(hi) || lo < 0 || hi > 1 || lo >= hi) return null;
  return { confidenceLow: lo, confidenceHigh: hi };
}
