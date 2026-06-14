/**
 * FavoredMarker — visually-hidden "(favored)" suffix appended to the favored
 * value in StatRow / StatGrid (Story 1.5).
 *
 * The favored side is shown in brand gold, but color must not be the only signal
 * (NFR-A3 color independence). This marker carries the same meaning to assistive
 * tech. Kept as one shared primitive so the wording and behavior can't drift
 * between the two components that render favored stats.
 */
export function FavoredMarker() {
  return <span className="sr-only"> (favored)</span>;
}
